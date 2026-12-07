// Streams a chat with one agent. The Claude API key stays in this function.
// Agents can read repo files and PROPOSE changes; nothing is committed until the
// owner clicks Approve (see console-approve.mjs).
import Anthropic from "@anthropic-ai/sdk";
import { guard, json, validateProposalInput, signProposal, isReadable, RATE_LIMIT } from "./_lib/console.mjs";
import { readFile, listFiles } from "./_lib/github.mjs";
import agents from "./_lib/agents.generated.json" with { type: "json" };

const HARD_LIMIT_MS = 55_000;  // Netlify synchronous/streaming functions stop at 60 s
const NEW_TURN_CUTOFF_MS = 38_000;
const MAX_ITERATIONS = 8;
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"]);

const TOOLS = [
  {
    name: "list_files",
    description: "List every file path in the CleanConnect repository (main branch). Use it to find files before reading them.",
    strict: true,
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    name: "read_file",
    description: "Read the current contents of one file in the repository. Always read a file before proposing changes to it.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { path: { type: "string", description: "Repository-relative path, e.g. public/index.html" } },
      required: ["path"],
      additionalProperties: false,
    },
  },
  {
    name: "propose_changes",
    description:
      "Propose code or content changes for the owner to review. Nothing is committed until the owner clicks Approve. " +
      "Give the COMPLETE new contents of each file (not a diff). Only these paths may be changed: public/ (except public/console/, " +
      "public/sw.js and public/config.js), docs/, supabase/migrations/, tests/ and README.md. Call this at most once per reply, " +
      "after reading the files you change.",
    strict: true,
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        summary: { type: "string", description: "Plain-language summary of what changes and why (shown to the owner)." },
        commit_message: { type: "string", description: "Short git commit message (max 72 characters on the first line)." },
        files: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: { type: "string" },
              action: { type: "string", enum: ["write", "delete"] },
              content: { type: "string", description: "Full new file contents. Empty string for delete." },
            },
            required: ["path", "action", "content"],
            additionalProperties: false,
          },
        },
      },
      required: ["summary", "commit_message", "files"],
      additionalProperties: false,
    },
  },
];

function systemPrompt(agent) {
  return `${agent.prompt}

---
You are working inside the CleanConnect Agent Console, chatting with the site owner.
- Answer in the language the owner writes in (English or Spanish). Keep answers clear and friendly; the owner is not a professional developer.
- To change the app, first use list_files and read_file, then call propose_changes once with complete file contents. The owner reviews and approves; you cannot commit yourself.
- Never put secrets (API keys, passwords, tokens, the Supabase secret key) in any file. The browser may only use the Supabase project URL and publishable key.
- Keep each proposal small and focused. If tests exist for the code you change, update them.
- You have about 40 seconds per reply. For big tasks, propose the first small step and explain the next steps.`;
}

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 40) return "messages must be a list of 1–40 items";
  let total = 0;
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    const expected = i % 2 === 0 ? "user" : "assistant";
    if (!m || m.role !== expected || typeof m.content !== "string" || !m.content.trim()) return "messages must alternate user/assistant text, starting with user";
    total += m.content.length;
  }
  if (messages.at(-1).role !== "user") return "the last message must be from the user";
  if (total > 200_000) return "conversation too long; start a new chat";
  return null;
}

async function runTool(block, signal) {
  const input = block.input || {};
  if (block.name === "list_files") {
    const files = (await listFiles({ signal })).filter(isReadable);
    return files.join("\n").slice(0, 60_000);
  }
  if (block.name === "read_file") {
    if (!isReadable(input.path)) throw new Error(`Not allowed to read: ${input.path}`);
    const file = await readFile(input.path, { signal });
    return file ? file.content : `File not found: ${input.path}`;
  }
  throw new Error(`Unknown tool: ${block.name}`);
}

export default async (req, context) => {
  const denied = guard(req);
  if (denied) return denied;
  if (!process.env.ANTHROPIC_API_KEY) return json(503, { error: "ANTHROPIC_API_KEY is not set in Netlify." });

  let body;
  try { body = await req.json(); } catch { return json(400, { error: "Invalid JSON" }); }
  const agent = agents.find((a) => a.name === body?.agent);
  if (!agent) return json(404, { error: "Unknown agent" });
  const problem = validateMessages(body.messages);
  if (problem) return json(400, { error: problem });

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1 });
  const started = Date.now();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), HARD_LIMIT_MS);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event, data) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      const messages = body.messages.map((m) => ({ role: m.role, content: m.content }));

      try {
        for (let i = 0; i < MAX_ITERATIONS; i++) {
          if (i > 0 && Date.now() - started > NEW_TURN_CUTOFF_MS) {
            send("text", { text: "\n\n_(I ran out of time for this reply. Say “continue” and I'll pick up where I left off.)_" });
            break;
          }
          const params = {
            model: agent.model,
            max_tokens: 32000,
            system: systemPrompt(agent),
            messages,
            tools: TOOLS,
            output_config: { effort: agent.effort },
          };
          if (FALLBACK_MODELS.has(agent.model)) {
            params.betas = ["server-side-fallback-2026-07-01"];
            params.fallbacks = "default";
          }

          let final;
          try {
            const s = client.beta.messages.stream(params, { signal: abort.signal });
            for await (const ev of s) {
              if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") send("text", { text: ev.delta.text });
              else if (ev.type === "content_block_start" && ev.content_block.type === "tool_use") send("status", { tool: ev.content_block.name });
            }
            final = await s.finalMessage();
          } catch (e) {
            if (e instanceof Anthropic.APIError) throw e;
            if (abort.signal.aborted) throw new Error("Time limit reached (60 s). Try a smaller request, or say “continue”.");
            // Tool input that couldn't be parsed (eager input streaming): ask the user to retry.
            throw new Error(`The agent's reply was cut off or malformed (${e.message}). Please try again.`);
          }

          if (final.stop_reason === "refusal") {
            send("error", { error: "The model declined this request." });
            break;
          }
          const toolUses = final.content.filter((b) => b.type === "tool_use");
          if (final.stop_reason === "max_tokens" && toolUses.length) {
            send("error", { error: "The proposal was too long and got cut off. Ask for a smaller change." });
            break;
          }
          if (!toolUses.length) break; // finished

          // A proposal ends the reply: hand it to the owner for review.
          const propose = toolUses.find((b) => b.name === "propose_changes");
          if (propose) {
            const v = validateProposalInput(propose.input);
            if (!v.ok) {
              // Let the model fix its own mistake once more.
              messages.push({ role: "assistant", content: final.content });
              messages.push({
                role: "user",
                content: toolUses.map((b) => ({
                  type: "tool_result",
                  tool_use_id: b.id,
                  is_error: true,
                  content: b === propose ? `Proposal rejected: ${v.errors.join("; ")}` : "Skipped because the proposal was rejected.",
                })),
              });
              continue;
            }
            // Record which version of each file the agent based its change on (conflict check at approval).
            const files = [];
            for (const f of v.value.files) {
              const current = await readFile(f.path, { signal: abort.signal });
              files.push({ ...f, baseSha: current?.sha || null, previous: current && !current.truncated ? current.content : null });
            }
            const { proposal, signature } = signProposal({
              agent: agent.name,
              summary: v.value.summary,
              commitMessage: v.value.commitMessage,
              files: files.map(({ previous, ...rest }) => rest),
            });
            send("proposal", { proposal, signature, previous: Object.fromEntries(files.map((f) => [f.path, f.previous])) });
            break;
          }

          // Run read-only tools and continue the loop.
          const results = [];
          for (const b of toolUses) {
            try {
              results.push({ type: "tool_result", tool_use_id: b.id, content: await runTool(b, abort.signal) });
            } catch (e) {
              results.push({ type: "tool_result", tool_use_id: b.id, is_error: true, content: e.message });
            }
          }
          messages.push({ role: "assistant", content: final.content });
          messages.push({ role: "user", content: results });
        }
        send("done", {});
      } catch (e) {
        console.error(e);
        const msg = e instanceof Anthropic.APIError ? `Claude API error ${e.status}: ${e.message}` : e.message;
        send("error", { error: msg });
      } finally {
        clearTimeout(timer);
        controller.close();
      }
    },
    cancel() {
      abort.abort();
      clearTimeout(timer);
    },
  });

  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
};

export const config = { path: "/api/console/chat", rateLimit: RATE_LIMIT(20) };
