// Small line diff (LCS) for reviewing proposals. Collapses long unchanged runs.
export function lineDiff(a, b, context = 3) {
  const A = a.split("\n"), B = b.split("\n");
  if (A.length * B.length > 4_000_000) return B.map((l) => ({ t: "add", l })); // too big: show new file
  const n = A.length, m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { ops.push({ t: "ctx", l: A[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push({ t: "del", l: A[i++] });
    else ops.push({ t: "add", l: B[j++] });
  }
  while (i < n) ops.push({ t: "del", l: A[i++] });
  while (j < m) ops.push({ t: "add", l: B[j++] });
  // collapse context
  const keep = ops.map(() => false);
  ops.forEach((o, k) => {
    if (o.t !== "ctx") for (let x = Math.max(0, k - context); x <= Math.min(ops.length - 1, k + context); x++) keep[x] = true;
  });
  const out = [];
  let skipped = 0;
  ops.forEach((o, k) => {
    if (keep[k]) {
      if (skipped) out.push({ t: "gap", l: `… ${skipped} unchanged line(s) …` });
      skipped = 0;
      out.push(o);
    } else skipped++;
  });
  if (skipped) out.push({ t: "gap", l: `… ${skipped} unchanged line(s) …` });
  return out;
}
