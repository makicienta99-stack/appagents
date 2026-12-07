// Shared helpers for the Agent Console functions. Server-side only.
import { createHmac, createHash, timingSafeEqual, randomUUID } from "node:crypto";

export const SESSION_COOKIE = "cc_console";
export const SESSION_HOURS = 8;
export const PROPOSAL_TTL_HOURS = 24;

// ---------- agents ----------
export const MODEL_MAP = {
  opus: "claude-opus-5-5",
  inherit: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5",
};
const ALLOWED_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"]);

export function resolveModel(m) {
  const id = MODEL_MAP[(m || "inherit").trim().toLowerCase()] || (m || "").trim();
  return ALLOWED_MODELS.has(id) ? id : MODEL_MAP.opus;
}

/** Minimal frontmatter parser for .claude/agents/*.md (key: value lines). */
export function parseAgentFile(text, fileName = "") {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  const meta = {};
  let body = text;
  if (m) {
    body = m[2];
    for (const line of m[1].split(/\r?\n/)) {
      const kv = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
      if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, "");
    }
  }
  const name = meta.name || fileName.replace(/\.md$/, "");
  return {
    name,
    description: meta.description || "",
    modelAlias: meta.model || "inherit",
    model: resolveModel(meta.model),
    personality: meta.personality || "",
    effort: ["low", "medium", "high", "xhigh", "max"].includes(meta.effort) ? meta.effort : "high",
    prompt: body.trim(),
  };
}

// ---------- path allow-list ----------
const ALLOW = [/^public\//, /^docs\//, /^supabase\/migrations\//, /^tests\//, /^README\.md$/];
const DENY = [
  /^netlify\//, /^netlify\.toml$/, /^\.claude\//, /^\.github\//, /^scripts\//,
  /^package(-lock)?\.json$/, /(^|\/)\.env/, /^public\/console\//, /^public\/sw\.js$/,
  /^public\/config\.js$/, /(^|\/)_headers$/, /(^|\/)_redirects$/, /^node_modules\//, /(^|\/)\.git(\/|$)/,
];

export function isSafePath(p) {
  return typeof p === "string" && p.length > 0 && p.length <= 200 &&
    /^[A-Za-z0-9._\-/]+$/.test(p) && !p.startsWith("/") && !p.endsWith("/") &&
    !p.includes("//") && !p.split("/").some((s) => s === ".." || s === ".");
}

export function isWritable(p) {
  return isSafePath(p) && ALLOW.some((r) => r.test(p)) && !DENY.some((r) => r.test(p));
}

/** Agents may read anything in the repo except secrets-like files. */
export function isReadable(p) {
  return isSafePath(p) && !/(^|\/)\.env/.test(p) && !/^node_modules\//.test(p) && !/(^|\/)\.git(\/|$)/.test(p);
}

// ---------- HMAC helpers ----------
function secret() {
  const s = process.env.CONSOLE_SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("CONSOLE_SESSION_SECRET must be set (32+ characters)");
  return s;
}
const hmac = (data) => createHmac("sha256", secret()).update(data).digest("base64url");

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

// ---------- password + session ----------
export function checkPassword(input) {
  if (typeof input !== "string" || !input) return false;
  const inputHash = createHash("sha256").update(input).digest("hex");
  const expectedHash = process.env.CONSOLE_PASSWORD_HASH
    ? process.env.CONSOLE_PASSWORD_HASH.trim().toLowerCase()
    : process.env.CONSOLE_PASSWORD
      ? createHash("sha256").update(process.env.CONSOLE_PASSWORD).digest("hex")
      : null;
  if (!expectedHash) return false; // console disabled until a password is configured
  return safeEqual(inputHash, expectedHash);
}

export function createSessionToken(now = Date.now()) {
  const exp = Math.floor(now / 1000) + SESSION_HOURS * 3600;
  const payload = `v1.${exp}`;
  return `${payload}.${hmac(payload)}`;
}

export function verifySessionToken(token, now = Date.now()) {
  if (typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp * 1000 < now) return false;
  return safeEqual(parts[2], hmac(`${parts[0]}.${parts[1]}`));
}

export function sessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; Path=/api/console; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}`;
}
export const clearCookie = `${SESSION_COOKIE}=; Path=/api/console; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

export function readCookie(req, name) {
  const header = req.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

/** Same-origin check for state-changing requests (defense in depth with SameSite=Strict). */
export function sameOrigin(req) {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  return origin === new URL(req.url).origin;
}

/** Returns a Response to send if the request is not allowed, or null if OK. */
export function guard(req, { method = "POST" } = {}) {
  if (req.method !== method) return json(405, { error: "Method not allowed" });
  if (method !== "GET" && !sameOrigin(req)) return json(403, { error: "Bad origin" });
  try {
    if (!verifySessionToken(readCookie(req, SESSION_COOKIE))) return json(401, { error: "Please log in" });
  } catch (e) {
    return json(500, { error: e.message });
  }
  return null;
}

// ---------- proposals ----------
export const MAX_FILES = 20;
export const MAX_TOTAL_BYTES = 400_000;

/** Validates propose_changes tool input. Returns { ok, errors, value }. */
export function validateProposalInput(input) {
  const errors = [];
  if (!input || typeof input !== "object") return { ok: false, errors: ["input must be an object"] };
  const { summary, commit_message, files } = input;
  if (typeof summary !== "string" || !summary.trim() || summary.length > 2000) errors.push("summary is required (max 2000 chars)");
  if (typeof commit_message !== "string" || !commit_message.trim() || commit_message.length > 200) errors.push("commit_message is required (max 200 chars)");
  if (!Array.isArray(files) || files.length === 0) errors.push("files must be a non-empty array");
  else {
    if (files.length > MAX_FILES) errors.push(`at most ${MAX_FILES} files`);
    const seen = new Set();
    let total = 0;
    for (const f of files) {
      if (!f || typeof f !== "object") { errors.push("each file must be an object"); continue; }
      if (!isWritable(f.path)) errors.push(`path not allowed: ${String(f.path)}`);
      if (seen.has(f.path)) errors.push(`duplicate path: ${f.path}`);
      seen.add(f.path);
      if (f.action !== "write" && f.action !== "delete") errors.push(`action must be write or delete: ${f.path}`);
      if (typeof f.content !== "string") errors.push(`content must be a string: ${f.path}`);
      else total += Buffer.byteLength(f.content);
    }
    if (total > MAX_TOTAL_BYTES) errors.push(`total content too large (${total} bytes)`);
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    value: {
      summary: summary.trim(),
      commitMessage: commit_message.trim(),
      files: files.map((f) => ({ path: f.path, action: f.action, content: f.action === "delete" ? "" : f.content })),
    },
  };
}

export function signProposal(p, now = Date.now()) {
  const proposal = {
    id: randomUUID(),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + PROPOSAL_TTL_HOURS * 3600_000).toISOString(),
    ...p,
  };
  const digest = createHash("sha256").update(JSON.stringify(proposal)).digest("base64url");
  return { proposal, signature: hmac(`proposal.${digest}`) };
}

export function verifyProposal(proposal, signature, now = Date.now()) {
  if (!proposal || typeof proposal !== "object" || typeof signature !== "string") return false;
  const digest = createHash("sha256").update(JSON.stringify(proposal)).digest("base64url");
  if (!safeEqual(signature, hmac(`proposal.${digest}`))) return false;
  return Date.parse(proposal.expiresAt) > now;
}

// ---------- responses ----------
export function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });
}

export const RATE_LIMIT = (windowLimit) => ({ windowLimit, windowSize: 60, aggregateBy: ["ip", "domain"] });

