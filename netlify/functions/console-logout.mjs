import { clearCookie, json } from "./_lib/console.mjs";

export default async (req) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  return json(200, { ok: true }, { "set-cookie": clearCookie });
};

export const config = { path: "/api/console/logout" };
