import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test("no secret keys in public/", () => {
  for (const file of walk(join(root, "public")).filter((f) => /\.(js|html|json|webmanifest|css)$/.test(f))) {
    const text = readFileSync(file, "utf8");
    assert.ok(!/sb_secret_/.test(text), `${file} contains a Supabase secret key`);
    assert.ok(!/sk-ant-/.test(text), `${file} contains an Anthropic key`);
    assert.ok(!/github_pat_|ghp_/.test(text), `${file} contains a GitHub token`);
    assert.ok(!/service_role/.test(text), `${file} mentions service_role`);
  }
});

test("every Supabase table enables RLS", () => {
  const dir = join(root, "supabase/migrations");
  for (const f of readdirSync(dir)) {
    const sql = readFileSync(join(dir, f), "utf8");
    const tables = [...sql.matchAll(/create table (?:if not exists )?(public\.\w+)/gi)].map((m) => m[1]);
    for (const t of tables) {
      assert.match(sql, new RegExp(`alter table ${t.replace(".", "\\.")} enable row level security`, "i"), `${t} in ${f} needs RLS`);
    }
    assert.ok(!/disable row level security/i.test(sql), `${f} disables RLS`);
  }
});

test("service worker never caches API, console or Supabase calls", () => {
  const sw = readFileSync(join(root, "public/sw.js"), "utf8");
  assert.match(sw, /\/api\//);
  assert.match(sw, /\/console/);
  assert.match(sw, /url\.origin !== location\.origin/);
});
