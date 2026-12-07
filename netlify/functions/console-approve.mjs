import { guard, json, verifyProposal, isWritable, RATE_LIMIT } from "./_lib/console.mjs";
import { commitFiles } from "./_lib/github.mjs";

export default async (req) => {
  const denied = guard(req);
  if (denied) return denied;
  let body;
  try { body = await req.json(); } catch { return json(400, { error: "Invalid JSON" }); }
  const { proposal, signature } = body || {};

  // The proposal must be exactly what the server created (signed) and not expired.
  if (!verifyProposal(proposal, signature)) return json(400, { error: "This proposal is invalid or expired. Ask the agent to propose again." });
  // Re-check the allow-list at approval time, in case the rules changed.
  const bad = proposal.files.filter((f) => !isWritable(f.path));
  if (bad.length) return json(400, { error: `Not allowed: ${bad.map((f) => f.path).join(", ")}` });

  try {
    const message = `${proposal.commitMessage}\n\nProposed by agent "${proposal.agent}" in the CleanConnect Agent Console.\nApproved by the site owner. Proposal ${proposal.id}.`;
    const result = await commitFiles({ files: proposal.files, message });
    return json(200, { ok: true, commit: result.sha, url: result.url, note: "Committed. Netlify will redeploy the site in a minute or two." });
  } catch (e) {
    console.error(e);
    return json(e.status === 409 ? 409 : 502, { error: e.message });
  }
};

export const config = { path: "/api/console/approve", rateLimit: RATE_LIMIT(10) };
