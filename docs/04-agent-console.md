# 04 · Agent Console: chat with the agent team and approve code changes from inside the app

> Sources: Claude API docs and the Anthropic SDK reference ([Messages API](https://platform.claude.com/docs/en/api/messages), [models](https://platform.claude.com/docs/en/about-claude/models/overview), [tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview), [streaming](https://platform.claude.com/docs/en/build-with-claude/streaming)); GitHub REST docs ([repository contents](https://docs.github.com/en/rest/repos/contents), [Git database: blobs/trees/commits/refs](https://docs.github.com/en/rest/git), [fine-grained PATs](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens), [permissions for fine-grained PATs](https://docs.github.com/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens)); Netlify docs (see `03-architecture.md`). Read December 2026.

## 1. What the console does

A password-protected page at `/console` inside the deployed CleanConnect app that:

1. **Lists every agent** defined in `.claude/agents/*.md` with its **name, model and personality**.
2. Lets the owner **chat with any agent**, with replies streaming in. The Claude API is called **only from a Netlify Function**; the key lives in an env var.
3. Lets an agent **propose code changes** (files to create, update or delete). The owner sees a **diff** and clicks **Approve** or **Reject**.
4. On **Approve**, a function **commits the change to GitHub**. The push to `main` triggers a **Netlify redeploy**, and the console shows the deploy status.

Nothing reaches GitHub without a human click. The agent itself never holds the GitHub token.

## 2. Agent definition format (`.claude/agents/*.md`)

Use the Claude Code subagent format (YAML frontmatter + Markdown body) so the **same files** work in Claude Code and in the console:

```markdown
---
name: ux-designer
description: Mobile-first UX and accessibility expert for CleanConnect booking flows.
model: sonnet            # Claude Code alias (opus | sonnet | haiku | inherit) or a full model ID
personality: Warm, practical, bilingual (EN/ES); explains trade-offs in plain language.
tools: Read, Edit, Grep, Glob
---
You are the UX designer for CleanConnect, a South Florida cleaning marketplace…
(the rest of the body is the agent's system prompt)
```

- `personality` is our own field. If it's missing, the console shows `description`. Check that Claude Code tolerates the extra key; if not, move personality into the body under a `## Personality` heading and have the console parse that. **[verify]**
- The console reads these files **at runtime from the function bundle** (`included_files = [".claude/agents/*.md"]` in `netlify.toml`). Agents redeploy with the site, so they always match the deployed code.
- **Model mapping** (Claude Code aliases → Claude API IDs), kept server-side in one place:

| Frontmatter `model` | API model ID | Notes |
|---|---|---|
| `opus` / `inherit` / missing | `claude-opus-5-5` | Current Opus, default. $4 / $20 per million input/output tokens |
| `sonnet` | `claude-sonnet-5-5` | Current Sonnet. $2 / $10 |
| `haiku` | `claude-haiku-5-5` | Current Haiku, cheapest. $0.10 / $0.50 (up to 100K-token prompts) |
| full ID (e.g. `claude-opus-5-5`) | used as-is, **if it's on the allow-list** | Reject unknown IDs |

Prices are from the Claude API model table as of Nov 2026. Re-check `GET /v1/models` or the pricing page before budgeting.

## 3. Endpoints (Netlify Functions)

| Path | Mode | Purpose |
|---|---|---|
| `POST /api/console/login` | sync | Check the password, set a session cookie |
| `POST /api/console/logout` | sync | Clear the cookie |
| `GET /api/console/agents` | sync | Parse `.claude/agents/*.md` and return `[{name, model, personality, description}]` (never the raw files' tool settings) |
| `POST /api/console/chat` | **streaming** (≤60 s, ≤20 MB) | One chat turn with one agent; text streams back as Server-Sent Events |
| `POST /api/console/jobs` | sync | Create a "propose changes" job: save the conversation to Blobs, return `jobId`, then call the background function |
| `POST /api/console/jobs-run` | **background** (≤15 min, 202) | Runs the agent tool loop (read files, think, `propose_changes`) and writes progress and the final proposal to Blobs |
| `GET /api/console/jobs/:id` | sync | Polled by the UI every 2–3 s: status, progress messages, proposal, diff |
| `POST /api/console/proposals/:id/approve` | sync | Re-validate and commit to GitHub; record the commit SHA |
| `POST /api/console/proposals/:id/reject` | sync | Mark rejected |
| `deploySucceeded` / `deployFailed` handlers | platform event | Mark the proposal "deployed" or "deploy failed" in Blobs so the UI can show it |

Every console function first runs `requireConsoleSession(req)` (section 6.1) and its own `config.rateLimit`.

## 4. Calling Claude from a Netlify Function

Use the official TypeScript/JavaScript SDK `@anthropic-ai/sdk`, not hand-written `fetch`. Current-API details that matter here (Claude Opus 5.5 is the default model):

- **Thinking is always adaptive** on Opus 5.5. `thinking: {type: "disabled"}` and `budget_tokens` return **400**. Control depth with `output_config: { effort: "low" | "medium" | "high" | "xhigh" | "max" }`. The **default effort is `medium`**, so set it explicitly. Suggested: chat `low`–`medium`, code proposals `high`.
- **Forced tool choice (`tool_choice: {type: "any" | "tool"}`) returns 400** on Opus 5.5 and Sonnet 5.5. Use `tool_choice: {type: "auto"}`, tell the agent in the system prompt to finish by calling `propose_changes`, and set `strict: true` on the tool so its input always matches the schema.
- **Refusals**: always check `stop_reason` before reading content. With `stop_reason === "refusal"`, show a friendly message. Enable server-side fallbacks (beta `server-side-fallback-2026-07-01`, `fallbacks: "default"`) so a refused request is retried on a suitable fallback model automatically.
- **Streaming** for anything long. For streaming requests with client tools, set `eager_input_streaming: true` on each tool **and validate the parsed tool input yourself** before acting on it, because a truncated input can parse silently.
- **No assistant prefill** (400). Use the system prompt or structured outputs instead.
- **Prompt caching**: put the stable part (agent system prompt + tool definitions + project summary) first and add `cache_control`, so repeated turns are cheaper. Never put timestamps in the system prompt.
- Pass `response.content` back into the conversation unchanged, thinking blocks included, on each turn.

### 4.1 Chat (streaming) sketch: `netlify/functions/console-chat.mjs`

```js
import Anthropic from "@anthropic-ai/sdk";
import { requireConsoleSession, loadAgent, resolveModel } from "./_lib/console.mjs";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from process.env

export default async (req, context) => {
  const session = await requireConsoleSession(req);           // 401 if missing/invalid
  if (session instanceof Response) return session;
  const { agent: agentName, messages } = await req.json();      // messages: [{role, content}], validated + size-capped
  const agent = await loadAgent(agentName);                     // from bundled .claude/agents/*.md
  if (!agent) return new Response("Unknown agent", { status: 404 });

  const stream = client.beta.messages.stream({
    model: resolveModel(agent.model),                           // allow-listed mapping
    max_tokens: 8000,                                           // keep turns inside the 60 s streaming limit
    output_config: { effort: "low" },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [{ type: "text", text: agent.systemPrompt, cache_control: { type: "ephemeral" } }],
    messages,
  });

  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const timer = setTimeout(() => stream.abort(), 55_000);  // finish before Netlify's 60 s cap
      try {
        for await (const ev of stream) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
            controller.enqueue(enc.encode(`data: ${JSON.stringify({ text: ev.delta.text })}\n\n`));
          }
        }
        const final = await stream.finalMessage();
        controller.enqueue(enc.encode(`data: ${JSON.stringify({ done: true, stop_reason: final.stop_reason })}\n\n`));
      } catch (err) {
        controller.enqueue(enc.encode(`data: ${JSON.stringify({ error: "Agent unavailable, try again." })}\n\n`));
      } finally {
        clearTimeout(timer);
        controller.close();
      }
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
};

export const config = {
  path: "/api/console/chat",
  method: "POST",
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"], action: "rate_limit" },
};
```

The beta `fallbacks` parameter and the `client.beta.messages.stream` shape follow the Claude API reference as of Nov 2026. Pin the SDK version, and check the request shape against the SDK's README when implementing. **[verify at build time]**

### 4.2 Tools the agent gets in a proposal job

| Tool | Executed by | Purpose | Guardrails |
|---|---|---|---|
| `list_files(dir)` | our function | List repo paths (GitHub contents/tree API, read-only) | Only inside readable paths; hides `.env*` and secrets |
| `read_file(path)` | our function | Fetch one file's text at the job's base commit | Readable allow-list, 200 KB cap, text only |
| `propose_changes({summary, files[]})` | **not executed**: stored as a proposal | Final answer: `files: [{path, action: "create"\|"update"\|"delete", content}]` | `strict: true` schema; write allow-list; size caps; max 20 files |

There's no tool that writes to GitHub, runs shell commands or touches the database. The *only* side effect an agent can cause is a proposal waiting in Blobs.

```js
const proposeChanges = {
  name: "propose_changes",
  description: "Submit your final code change for human review. Call this exactly once when done. Only paths under src/, assets/, *.html, docs/, tests/, supabase/migrations/ are allowed.",
  strict: true,
  eager_input_streaming: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["summary", "files"],
    properties: {
      summary: { type: "string", description: "What changed and why, for the reviewer." },
      files: {
        type: "array",
        items: {
          type: "object", additionalProperties: false,
          required: ["path", "action", "content"],
          properties: {
            path: { type: "string" },
            action: { type: "string", enum: ["create", "update", "delete"] },
            content: { type: "string", description: "Full new file content (empty string for delete)." }
          }
        }
      }
    }
  }
};
```

## 5. Long agent jobs within Netlify's time limits

| Limit | Value | Consequence |
|---|---|---|
| Sync function | 60 s | Fine for login, listing agents, polling, approve |
| Streaming function | 60 s, 20 MB | Fine for **one chat turn**; not for a multi-step tool loop |
| Background function | **15 min**, 202 response, **256 KB request payload**, retried after 1 and 2 min on error | Fine for a **proposal job** (several tool calls + a large final answer) |
| Scheduled function | 30 s | Only for small cleanups (expire old jobs/proposals) |

Opus-class models can spend minutes on a hard task, so a code proposal must not run in a sync or streaming function. The design:

1. **`POST /api/console/jobs`** (sync): validate the session, write `jobs/{jobId}` to a **strong-consistency** Blobs store with `{status: "queued", agent, messages, baseCommitSha}`, then call `/api/console/jobs-run` with **only `{jobId}`**. That keeps us far below the 256 KB background payload limit. Return `{jobId}` right away.
2. **`jobs-run`** (background): load the job and record the **base commit SHA** of `main` (`GET /repos/{owner}/{repo}/git/ref/heads/main`). Run a **manual tool loop**, which gives us per-step control and logging:
   - call Claude with streaming (`.finalMessage()`), `effort: "high"`, and a `max_tokens` large enough for whole files (e.g. 64000);
   - after each step, append a short progress line to the job record (`"Reading src/book.js…"`);
   - on `tool_use` for `read_file` / `list_files`, run the call and send back a `tool_result` (`is_error: true` on failure, never drop it);
   - on `propose_changes`, validate (section 6.4), compute diffs against the base commit, save `proposals/{id}`, and set the job to `status: "awaiting_approval"`;
   - stop conditions: max 25 tool iterations, a wall-clock guard at about 13 minutes, `stop_reason` of `refusal` or `max_tokens` → job `failed` with a readable reason.
3. **Idempotency (because Netlify retries failed background runs):** at start, read the job; if it isn't `queued`/`retrying`, exit. Write status changes with `onlyIfMatch` (ETag) so two runs can't both proceed. Never call GitHub's write APIs from this function.
4. **The UI polls** `GET /api/console/jobs/:id` every 2–3 s and shows the progress lines, then the diff. (Supabase Realtime could replace polling later.)
5. **Jobs longer than 15 minutes** are rare for single-feature proposals. If they happen:
   - split the work: ask the agent for a plan first (chat), then run one job per step;
   - or **checkpoint and chain**: save the conversation to Blobs and have the background function invoke itself again with the same `jobId`;
   - or move heavy jobs off Netlify: **Claude Managed Agents** (beta; Anthropic hosts the agent loop and a sandbox, billed per session runtime plus tokens), or a GitHub Actions workflow running Claude Code that opens a PR. Both keep the same "human approves" rule.

## 6. Security design

### 6.1 Password gate for `/console`

The console can change production code, so treat it like an admin panel.

- **Option A (simplest, Netlify Pro):** Netlify's [site-wide basic password protection](https://docs.netlify.com/manage/security/secure-access-to-sites/password-protection/) is a Pro plan feature and protects the *whole* site, which a public marketplace can't use. [Basic auth via custom headers](https://docs.netlify.com/manage/security/secure-access-to-sites/basic-authentication-with-custom-http-headers/) can protect just `/console/*` (`Basic-Auth: user:password` in `_headers`). It's a good outer layer, but it **doesn't protect `/api/console/*` functions by itself**, so keep Option B.
- **Option B (required, works on any plan): an app-level gate in the functions.**
  - Store **`CONSOLE_PASSWORD_HASH`** (scrypt or argon2 hash, never the password) and **`CONSOLE_SESSION_SECRET`** (32+ random bytes) as Functions-scoped env vars.
  - `login`: constant-time hash compare; on success set a cookie `cc_console=<payload>.<HMAC-SHA256>` with `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800` (8 h). The payload holds the expiry and a random session ID.
  - Every console function verifies the HMAC and expiry **server-side**. A hidden page isn't security.
  - Brute-force protection: `rateLimit` on `login` (e.g. 5/minute per IP) **plus** a lockout counter in Blobs (e.g. 10 failures in 15 min → 30 min lockout).
  - CSRF: `SameSite=Strict` plus checking that the `Origin` header equals `process.env.URL` on every POST.
- **Option C (later):** use Supabase Auth and allow only users with `role = 'admin'` **and** a second factor. The function verifies the Supabase JWT.

### 6.2 GitHub token: fine-grained, this repository only

Create a **fine-grained personal access token** (GitHub → Settings → Developer settings → Fine-grained tokens):

| Setting | Value |
|---|---|
| Resource owner | the account that owns this repo |
| Repository access | **Only select repositories** → **this repository only** |
| Repository permissions | **Contents: Read and write** (needed for `PUT /repos/{owner}/{repo}/contents/{path}` and the Git database endpoints). **Metadata: Read** is added automatically. **Nothing else.** |
| Workflows permission | **Not granted.** Without it, the token can't modify `.github/workflows/*`, a strong extra guard |
| Expiration | 30–90 days; put the rotation date on the calendar |

Store it as `GITHUB_TOKEN` (Functions scope only). Only `proposals/:id/approve` and the read tools use it. It's never sent to the browser and never placed in a prompt. A **GitHub App** with an installation token is a stronger alternative later (short-lived tokens, bot identity in commits).

Optional hardening: add a **branch protection / ruleset** on `main` that requires the console's commits to come from the token's account, and add **required status checks** if commits go through PRs (6.6).

### 6.3 No secrets in the browser

- `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `SUPABASE_SECRET_KEY`, the Stripe keys and the console secrets exist **only** as Netlify env vars with the Functions scope. Netlify doesn't expose `netlify.toml` variables to functions anyway, so never put secrets there.
- The front end only ever calls `/api/console/*`. Responses never echo env values or raw upstream errors (log them server-side, return a generic message).
- Build-time check: fail the build if `dist/` contains `sk-ant-`, `github_pat_`, `ghp_`, `sb_secret_` or `sk_live_`.
- Set a **monthly spend limit** in the Claude Console for the API key's workspace.

### 6.4 Allow-list of paths agents may change

Enforced in **two places**: when the proposal is saved, and again at approve time, right before committing.

```js
const WRITE_ALLOW = [/^src\//, /^assets\//, /^[a-z0-9-]+\.html$/, /^pro\//, /^host\//, /^docs\//, /^tests\//, /^supabase\/migrations\/\d{14}_[a-z0-9_]+\.sql$/];
const WRITE_DENY  = [/^netlify\//, /^netlify\.toml$/, /^\.claude\//, /^\.github\//, /^package(-lock)?\.json$/,
                     /(^|\/)\.env/, /^console\//, /^sw\.js$/, /_headers$|_redirects$/];
function isWritable(p) {
  if (typeof p !== "string" || p.length > 200) return false;
  if (p.startsWith("/") || p.includes("\\") || p.split("/").some(s => s === ".." || s === "." || s === "")) return false;
  if (!/^[A-Za-z0-9._\/-]+$/.test(p)) return false;
  return WRITE_ALLOW.some(r => r.test(p)) && !WRITE_DENY.some(r => r.test(p));
}
```

Why these denials matter: if an agent could edit `netlify/functions/**`, `netlify.toml`, `_headers`, the console page or `.claude/agents/**`, a single approved change could **remove the guards themselves** (the password check, the allow-list or the CSP), or rewrite another agent's instructions. Changes to those paths are made by a human in a normal PR. Also enforce: max 20 files per proposal, max 200 KB per file, UTF-8 text only, no binary or symlinks, and `delete` only for allow-listed paths.

### 6.5 Rate limits and cost limits

| Control | Where | Suggested start |
|---|---|---|
| Netlify `config.rateLimit` per function (all plans, code-only) | `login` | 5 / 60 s per IP |
| | `chat` | 20 / 60 s |
| | `jobs` | 5 / 10 min |
| | `approve` | 10 / 10 min |
| Daily budget counter in Blobs (strong consistency) | chat + jobs | e.g. 200 chat turns/day, 30 jobs/day; return 429 when exceeded |
| Request size caps | chat | ≤ 50 messages, ≤ 100 KB total input from the browser |
| Claude Console workspace spend limit | Anthropic | hard monthly cap |
| `max_tokens`, effort, iteration caps | each call | as in sections 4–5 |

### 6.6 Approve → commit → redeploy

`POST /api/console/proposals/:id/approve`:

1. Verify the session and `Origin`; load the proposal; require `status === "awaiting_approval"`.
2. **Re-validate** every path with `isWritable`, plus sizes and file count.
3. Get the current head of `main`. **If it isn't the proposal's base commit**, check whether any proposed file changed since the base. If any did, return `409 Conflict` ("main moved, re-run the job"). If none did, continue on the new head.
4. Make **one atomic commit for all files** with the Git database API (the Contents API is one file per commit and its PUT/DELETE calls must run one at a time):
   1. `POST /repos/{o}/{r}/git/blobs` for each created/updated file (base64 content)
   2. `POST /repos/{o}/{r}/git/trees` with `base_tree` = head tree; entries use `sha: null` for deletions
   3. `POST /repos/{o}/{r}/git/commits` with `message: "[agent:ux-designer] <summary> (proposal <id>)"`, `tree`, `parents: [head]`
   4. `PATCH /repos/{o}/{r}/git/refs/heads/main` with `{ sha, force: false }`. A non-fast-forward returns an error, which we report as a conflict.
   - Headers: `Authorization: Bearer $GITHUB_TOKEN`, `Accept: application/vnd.github+json`, and `X-GitHub-Api-Version` (the docs currently show `2026-03-10`; pin the version you test against).
   - Single-file fallback: `PUT /repos/{o}/{r}/contents/{path}` with `message`, base64 `content`, and `sha` (required when updating; `409` on conflict). Fine-grained tokens need **Contents: write** for this.
5. Save `{status: "committed", commitSha, approvedAt}` and an **audit log entry** (who, when, agent, files, commit SHA, IP) to Blobs.
6. Netlify sees the push to `main` → builds → deploys. A `deploySucceeded` / `deployFailed` handler in a function updates the proposal to `deployed` / `deploy_failed`, and the console shows it. Rollback is one click in Netlify's Deploys page, or "revert" via a new proposal.

**Safer variant (recommended once real customers use the site):** commit to a branch `agent/<proposal-id>` and open a pull request (the token then also needs *Pull requests: write*). Netlify builds a **Deploy Preview**, the owner checks it on a phone, and a second click merges. Same token rules, one more safety net.

### 6.7 Threat model summary

| Threat | Mitigation |
|---|---|
| Someone finds `/console` | Server-verified session, hashed password, rate limit + lockout, optional basic-auth outer layer |
| Stolen session cookie | HttpOnly + Secure + SameSite=Strict, 8 h expiry, rotate `CONSOLE_SESSION_SECRET` to log everyone out |
| **Prompt injection** (repo files, user content or a pasted issue tells the agent to "add a backdoor") | Agents have no write tools; the human sees the full diff; the path allow-list blocks functions/config; CSP limits damage; review diffs for new external URLs and scripts |
| Agent edits its own guardrails | Denied paths: `netlify/**`, `netlify.toml`, `.claude/**`, `.github/**`, `console/**`, `_headers` |
| Leaked GitHub token | Fine-grained, one repo, Contents only, no Workflows, short expiry, revocable; never in the browser or prompts |
| Runaway cost | Rate limits, daily counters, `max_tokens`, iteration caps, Claude Console spend limit |
| Concurrent edits / stale proposal | Base-commit check, `force: false` ref update, 409 → re-run |
| Background retry double-runs | Status check + ETag `onlyIfMatch` writes; commits only happen on Approve |
| Secrets in commits | Proposal validator rejects content matching key patterns (`sk-ant-`, `github_pat_`, `sb_secret_`, `-----BEGIN`) |

## 7. Console UI (mobile-first)

- **Agents tab:** cards with name, model badge (Opus / Sonnet / Haiku), personality line, and a "Chat" button.
- **Chat view:** streaming messages, a "Ask for a code change" button (starts a job), a stop button, and a per-day usage meter.
- **Proposals tab:** list with status chips (queued → running → awaiting approval → committed → deployed / failed / rejected). The detail view shows the summary, a per-file unified diff (add/remove colors **plus** +/− symbols so the diff doesn't rely on color alone), and **Approve** / **Reject** buttons. Approve requires a confirm step showing "This will commit N files to `main` and redeploy production."
- **Audit tab:** read-only log of approvals and commits.
- The console is **excluded from the service worker cache** and sends `Cache-Control: no-store`.
