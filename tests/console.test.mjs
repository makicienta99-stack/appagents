import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

process.env.CONSOLE_SESSION_SECRET = "test-secret-that-is-at-least-32-characters-long";
process.env.CONSOLE_PASSWORD = "correct horse battery staple";
const c = await import("../netlify/functions/_lib/console.mjs");

test("allow-list: writable paths", () => {
  const cases = [
    ["public/index.html", true], ["public/js/app.js", true], ["docs/x.md", true],
    ["supabase/migrations/0002_x.sql", true], ["tests/a.test.mjs", true], ["README.md", true],
    ["netlify/functions/console-chat.mjs", false], ["netlify.toml", false], ["package.json", false],
    [".claude/agents/qa.md", false], [".github/workflows/ci.yml", false], ["scripts/build.mjs", false],
    ["public/console/console.js", false], ["public/sw.js", false], ["public/config.js", false],
    ["public/.env", false], ["public/_headers", false], ["../etc/passwd", false], ["public/../netlify.toml", false],
    ["/public/a.js", false], ["public//a.js", false], ["public/./a.js", false], ["src/a.js", false], ["public/a b.js", false],
  ];
  for (const [p, ok] of cases) assert.equal(c.isWritable(p), ok, p);
});

test("password check", () => {
  assert.ok(c.checkPassword("correct horse battery staple"));
  assert.ok(!c.checkPassword("wrong"));
  assert.ok(!c.checkPassword(""));
  assert.ok(!c.checkPassword(undefined));
});

test("session tokens verify and expire", () => {
  const now = Date.now();
  const tok = c.createSessionToken(now);
  assert.ok(c.verifySessionToken(tok, now));
  assert.ok(!c.verifySessionToken(tok, now + 9 * 3600_000));
  assert.ok(!c.verifySessionToken(tok.slice(0, -2) + "xx", now));
  assert.ok(!c.verifySessionToken("v1.99999999999.forged", now));
});

test("proposal signatures detect tampering", () => {
  const { proposal, signature } = c.signProposal({ agent: "a", summary: "s", commitMessage: "m", files: [{ path: "docs/a.md", action: "write", content: "x", baseSha: null }] });
  assert.ok(c.verifyProposal(proposal, signature));
  const tampered = structuredClone(proposal);
  tampered.files[0].path = "netlify.toml";
  assert.ok(!c.verifyProposal(tampered, signature));
  assert.ok(!c.verifyProposal(proposal, signature, Date.now() + 25 * 3600_000));
});

test("proposal input validation", () => {
  assert.ok(c.validateProposalInput({ summary: "s", commit_message: "m", files: [{ path: "docs/a.md", action: "write", content: "x" }] }).ok);
  const bad = c.validateProposalInput({ summary: "s", commit_message: "m", files: [{ path: "netlify.toml", action: "write", content: "x" }] });
  assert.ok(!bad.ok);
  assert.ok(!c.validateProposalInput({ summary: "", commit_message: "m", files: [] }).ok);
});

test("every agent file parses with name, model and personality", () => {
  const dir = new URL("../.claude/agents/", import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
    const a = c.parseAgentFile(readFileSync(new URL(f, dir), "utf8"), f);
    assert.equal(a.name, f.replace(/\.md$/, ""), f);
    assert.match(a.model, /^claude-/, f);
    assert.ok(a.personality.length > 10, `${f} needs a personality`);
    assert.ok(a.prompt.length > 50, `${f} needs instructions`);
  }
});

test("model aliases map to current models", () => {
  assert.equal(c.resolveModel("opus"), "claude-opus-5-5");
  assert.equal(c.resolveModel("sonnet"), "claude-sonnet-5-5");
  assert.equal(c.resolveModel("haiku"), "claude-haiku-5-5");
  assert.equal(c.resolveModel("gpt-4"), "claude-opus-5-5");
});
