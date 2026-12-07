import { guard, json, RATE_LIMIT } from "./_lib/console.mjs";
import agents from "./_lib/agents.generated.json" with { type: "json" };

export default async (req) => {
  const denied = guard(req, { method: "GET" });
  if (denied) return denied;
  return json(200, {
    agents: agents.map(({ name, description, model, modelAlias, personality }) => ({ name, description, model, modelAlias, personality })),
  });
};

export const config = { path: "/api/console/agents", rateLimit: RATE_LIMIT(60) };
