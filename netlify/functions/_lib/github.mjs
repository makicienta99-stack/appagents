// Minimal GitHub REST client using a fine-grained token limited to this one repository
// (Contents: read and write; no Workflows permission). Server-side only.
const API = "https://api.github.com";

export function repoConfig() {
  const { GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO } = process.env;
  if (!GITHUB_TOKEN || !GITHUB_OWNER || !GITHUB_REPO) throw new Error("GITHUB_TOKEN, GITHUB_OWNER and GITHUB_REPO must be set");
  return { token: GITHUB_TOKEN, owner: GITHUB_OWNER, repo: GITHUB_REPO, branch: process.env.GITHUB_BRANCH || "main" };
}

export async function gh(path, { method = "GET", body, signal } = {}) {
  const { token, owner, repo } = repoConfig();
  const res = await fetch(`${API}/repos/${owner}/${repo}${path}`, {
    method,
    signal,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "cleanconnect-agent-console",
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text();
    const err = new Error(`GitHub ${method} ${path} → ${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? {} : res.json();
}

const enc = (p) => p.split("/").map(encodeURIComponent).join("/");

/** Returns { content, sha } or null if the file doesn't exist. */
export async function readFile(path, { signal } = {}) {
  const { branch } = repoConfig();
  const data = await gh(`/contents/${enc(path)}?ref=${encodeURIComponent(branch)}`, { signal });
  if (!data || Array.isArray(data) || data.type !== "file") return null;
  if (data.size > 300_000) return { content: `[file too large to show: ${data.size} bytes]`, sha: data.sha, truncated: true };
  return { content: Buffer.from(data.content, "base64").toString("utf8"), sha: data.sha };
}

export async function listFiles({ signal } = {}) {
  const { branch } = repoConfig();
  const data = await gh(`/git/trees/${encodeURIComponent(branch)}?recursive=1`, { signal });
  return (data?.tree || []).filter((e) => e.type === "blob").map((e) => e.path);
}

/** Atomic multi-file commit with the Git Data API. Fails (409) if a file changed since it was read. */
export async function commitFiles({ files, message }) {
  const { branch } = repoConfig();
  const ref = await gh(`/git/ref/heads/${encodeURIComponent(branch)}`);
  if (!ref) throw new Error(`Branch ${branch} not found`);
  const headSha = ref.object.sha;

  // Conflict check: each file must still match the version the agent saw.
  for (const f of files) {
    const current = await gh(`/contents/${enc(f.path)}?ref=${headSha}`);
    const currentSha = current && !Array.isArray(current) ? current.sha : null;
    if ((currentSha || null) !== (f.baseSha || null)) {
      const err = new Error(`${f.path} changed since this proposal was made. Ask the agent to propose again.`);
      err.status = 409;
      throw err;
    }
  }

  const headCommit = await gh(`/git/commits/${headSha}`);
  const tree = await gh(`/git/trees`, {
    method: "POST",
    body: {
      base_tree: headCommit.tree.sha,
      tree: files.map((f) =>
        f.action === "delete"
          ? { path: f.path, mode: "100644", type: "blob", sha: null }
          : { path: f.path, mode: "100644", type: "blob", content: f.content }),
    },
  });
  const commit = await gh(`/git/commits`, {
    method: "POST",
    body: { message, tree: tree.sha, parents: [headSha] },
  });
  await gh(`/git/refs/heads/${encodeURIComponent(branch)}`, {
    method: "PATCH",
    body: { sha: commit.sha, force: false },
  });
  return { sha: commit.sha, url: commit.html_url };
}
