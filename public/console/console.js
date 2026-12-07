// Agent Console front end. No secrets here: every call goes to /api/console/*,
// which checks the HttpOnly session cookie set at login.
import { lineDiff } from "./diff.js";

const $ = (id) => document.getElementById(id);
let agents = [];
let current = null;      // selected agent
let history = [];        // [{role, content}] text-only
let pending = null;      // { proposal, signature }

async function api(path, opts = {}) {
  const res = await fetch(`/api/console/${path}`, {
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    ...opts,
  });
  return res;
}

function show(view) {
  $("login-view").hidden = view !== "login";
  $("app-view").hidden = view !== "app";
  $("logout").hidden = view !== "app";
}

async function loadAgents() {
  const res = await api("agents");
  if (res.status === 401) return show("login");
  const data = await res.json();
  if (!res.ok) { show("login"); $("login-status").textContent = data.error || "Error"; return; }
  agents = data.agents;
  show("app");
  const list = $("agent-list");
  list.innerHTML = "";
  for (const a of agents) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "agent-btn";
    btn.setAttribute("aria-pressed", "false");
    btn.innerHTML = `<strong></strong><span class="agent-model"></span><span class="agent-personality"></span>`;
    btn.querySelector("strong").textContent = a.name;
    btn.querySelector(".agent-model").textContent = a.model;
    btn.querySelector(".agent-personality").textContent = a.personality;
    btn.addEventListener("click", () => selectAgent(a, btn));
    li.append(btn);
    list.append(li);
  }
}

function selectAgent(a, btn) {
  current = a;
  history = [];
  document.querySelectorAll(".agent-btn").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
  $("chat-title").textContent = `Chat with ${a.name}`;
  $("chat-agent-info").textContent = `${a.description} · Model: ${a.model}`;
  $("chat-log").innerHTML = "";
  $("chat-form").hidden = false;
  hideProposal();
  $("chat-input").focus();
}

function addMessage(role, text) {
  const div = document.createElement("div");
  div.className = `msg msg-${role}`;
  const who = document.createElement("span");
  who.className = "who";
  who.textContent = role === "user" ? "You" : role === "error" ? "Error" : current?.name || "Agent";
  const body = document.createElement("span");
  body.textContent = text;
  div.append(who, body);
  $("chat-log").append(div);
  $("chat-log").scrollTop = $("chat-log").scrollHeight;
  return body;
}

async function send(text) {
  history.push({ role: "user", content: text });
  addMessage("user", text);
  $("send-btn").disabled = true;
  $("chat-working").textContent = `${current.name} is thinking…`;

  // Stream into a hidden buffer; reveal the full message when done so screen readers
  // announce one complete message instead of every token.
  let reply = "";
  let proposalSummary = "";
  let errored = false;
  try {
    const res = await api("chat", { method: "POST", body: JSON.stringify({ agent: current.name, messages: history }) });
    if (res.status === 401) { show("login"); return; }
    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    const live = addMessage("assistant", "");
    live.parentElement.setAttribute("aria-hidden", "true");
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let idx;
      while ((idx = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const event = /^event: (.*)$/m.exec(chunk)?.[1];
        const data = JSON.parse(/^data: (.*)$/m.exec(chunk)?.[1] || "{}");
        if (event === "text") { reply += data.text; live.textContent = reply; $("chat-log").scrollTop = $("chat-log").scrollHeight; }
        else if (event === "status") $("chat-working").textContent = data.tool === "propose_changes" ? `${current.name} is writing a proposal…` : `${current.name} is reading the code…`;
        else if (event === "proposal") { showProposal(data); proposalSummary = data.proposal.summary; }
        else if (event === "error") { errored = true; addMessage("error", data.error); }
      }
    }
    live.parentElement.removeAttribute("aria-hidden");
    if (!reply.trim()) live.parentElement.remove();
  } catch (e) {
    errored = true;
    addMessage("error", e.message);
  } finally {
    $("send-btn").disabled = false;
    $("chat-working").textContent = "";
  }
  const assistantText = [reply.trim(), proposalSummary && `[I proposed a change for review: ${proposalSummary}]`].filter(Boolean).join("\n\n");
  if (assistantText) history.push({ role: "assistant", content: assistantText });
  else history.pop(); // keep user/assistant alternation valid if nothing came back
  if (errored && !assistantText) $("chat-input").value = $("chat-input").value || "";
}

function renderDiff(path, before, after, action) {
  const wrap = document.createElement("div");
  wrap.className = "file-diff";
  const h = document.createElement("h3");
  h.textContent = `${action === "delete" ? "Delete" : before == null ? "New file" : "Edit"}: ${path}`;
  const pre = document.createElement("pre");
  pre.className = "diff";
  pre.tabIndex = 0;
  pre.setAttribute("aria-label", `Changes in ${path}`);
  const ops = action === "delete" ? (before || "").split("\n").map((l) => ({ t: "del", l })) : lineDiff(before || "", after);
  for (const op of ops) {
    const s = document.createElement("span");
    s.className = op.t;
    s.textContent = op.l;
    if (op.t === "add") s.setAttribute("aria-label", `added: ${op.l}`);
    if (op.t === "del") s.setAttribute("aria-label", `removed: ${op.l}`);
    pre.append(s);
  }
  wrap.append(h, pre);
  return wrap;
}

function showProposal({ proposal, signature, previous }) {
  pending = { proposal, signature };
  $("proposal-meta").textContent = `From ${proposal.agent} · ${proposal.files.length} file(s) · commit: “${proposal.commitMessage}”`;
  $("proposal-summary").textContent = proposal.summary;
  const files = $("proposal-files");
  files.innerHTML = "";
  for (const f of proposal.files) files.append(renderDiff(f.path, previous?.[f.path] ?? null, f.content, f.action));
  $("proposal-status").textContent = "";
  $("approve-btn").disabled = false;
  $("proposal").hidden = false;
}

function hideProposal() {
  pending = null;
  $("proposal").hidden = true;
}

$("approve-btn").addEventListener("click", async () => {
  if (!pending) return;
  $("approve-btn").disabled = true;
  $("proposal-status").textContent = "Committing to GitHub…";
  const res = await api("approve", { method: "POST", body: JSON.stringify(pending) });
  const data = await res.json().catch(() => ({}));
  if (res.ok) {
    $("proposal-status").innerHTML = "";
    const a = document.createElement("a");
    a.href = data.url; a.textContent = "View the commit on GitHub"; a.target = "_blank"; a.rel = "noopener";
    $("proposal-status").append(`✓ ${data.note} `, a);
    pending = null;
  } else {
    $("proposal-status").textContent = `Not committed: ${data.error || res.status}`;
    $("approve-btn").disabled = false;
  }
});

$("reject-btn").addEventListener("click", () => {
  hideProposal();
  $("chat-input").focus();
});

$("chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("chat-input").value.trim();
  if (!text || !current) return;
  $("chat-input").value = "";
  send(text);
});
$("chat-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) $("chat-form").requestSubmit();
});
$("new-chat").addEventListener("click", () => {
  history = [];
  $("chat-log").innerHTML = "";
  hideProposal();
});

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("login-status").textContent = "Checking…";
  const res = await api("login", { method: "POST", body: JSON.stringify({ password: $("password").value }) });
  const data = await res.json().catch(() => ({}));
  if (res.ok) { $("password").value = ""; $("login-status").textContent = ""; loadAgents(); }
  else $("login-status").textContent = res.status === 429 ? "Too many attempts. Wait a minute and try again." : data.error || "Login failed";
});

$("logout").addEventListener("click", async () => {
  await api("logout", { method: "POST" });
  show("login");
});

loadAgents().catch(() => show("login"));
