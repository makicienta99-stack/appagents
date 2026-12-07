import { checkPassword, createSessionToken, sessionCookie, sameOrigin, json, RATE_LIMIT } from "./_lib/console.mjs";

export default async (req) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  if (!sameOrigin(req)) return json(403, { error: "Bad origin" });
  let body;
  try { body = await req.json(); } catch { return json(400, { error: "Invalid JSON" }); }
  if (!process.env.CONSOLE_PASSWORD && !process.env.CONSOLE_PASSWORD_HASH) {
    return json(503, { error: "The console is turned off. Set CONSOLE_PASSWORD (or CONSOLE_PASSWORD_HASH) in Netlify." });
  }
  // Small fixed delay slows down guessing (the rate limit below is the main protection).
  await new Promise((r) => setTimeout(r, 400));
  if (!checkPassword(body?.password)) return json(401, { error: "Wrong password" });
  try {
    return json(200, { ok: true }, { "set-cookie": sessionCookie(createSessionToken()) });
  } catch (e) {
    return json(500, { error: e.message });
  }
};

export const config = { path: "/api/console/login", rateLimit: RATE_LIMIT(5) };
