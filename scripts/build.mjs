// Build step (runs on Netlify before deploy):
// 1. Writes public/config.js with the PUBLIC Supabase settings from environment variables.
// 2. Bundles .claude/agents/*.md into netlify/functions/_lib/agents.generated.json for the Agent Console.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseAgentFile } from "../netlify/functions/_lib/console.mjs";

const root = new URL("..", import.meta.url).pathname;

const url = process.env.SUPABASE_URL || null;
const key = process.env.SUPABASE_PUBLISHABLE_KEY || null;
if (key && !key.startsWith("sb_publishable_")) {
  console.error("SUPABASE_PUBLISHABLE_KEY must be the publishable key (sb_publishable_...). Never use the secret key here.");
  process.exit(1);
}
if (url && !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) {
  console.error("SUPABASE_URL should look like https://<project-ref>.supabase.co");
  process.exit(1);
}
writeFileSync(join(root, "public/config.js"),
`// Generated at build time by scripts/build.mjs from Netlify environment variables.
// Only PUBLIC values belong here: the Supabase project URL and the PUBLISHABLE key
// (safe in the browser because Row Level Security is on for every table).
window.CLEANCONNECT_CONFIG = ${JSON.stringify({ supabaseUrl: url, supabasePublishableKey: key })};
`);
console.log(url && key ? "config.js: Supabase connected" : "config.js: demo mode (no Supabase settings)");

export function loadAgents(dir = join(root, ".claude/agents")) {
  return readdirSync(dir).filter((f) => f.endsWith(".md")).sort()
    .map((f) => parseAgentFile(readFileSync(join(dir, f), "utf8"), f));
}
const agents = loadAgents();
writeFileSync(join(root, "netlify/functions/_lib/agents.generated.json"), JSON.stringify(agents, null, 2) + "\n");
console.log(`agents: ${agents.map((a) => `${a.name} (${a.model})`).join(", ")}`);
