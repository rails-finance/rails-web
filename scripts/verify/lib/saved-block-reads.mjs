// Reads at a block kept from one view and served to another, so a fixture's
// chain is read once (verify-lifetime-price-chart: the 390 view's press is
// answered from the 1280 view's reads, manager 25 Dec 2026).
//
// A read names its blocks as `blocks=a,b,…` (answered `{ reads: { <block>:
// answer|null } }`, lib/api/grouped-blocks.ts) or one `block=` (answered with
// the answer), with `tx=` where the family reads a transaction. An answer is
// kept under the read's route and sorted query without block, blocks or tx,
// and its block, so a group and a block named alone find each other's answers.

/** Whether a URL is a read at a block. */
export const isBlockRead = (u) => u.searchParams.get("block") != null || u.searchParams.get("blocks") != null;

const readPath = (u) => {
  const q = new URL(u);
  for (const k of ["block", "blocks", "tx"]) q.searchParams.delete(k);
  q.searchParams.sort();
  return q.pathname + q.search;
};

/** `[key, block]` for each block a read names: the block as the page writes it
 *  in a group, or the one `block=` (with `:<tx>` where it names a
 *  transaction). */
export function blocksOf(u) {
  const group = u.searchParams.get("blocks");
  if (group != null) return [...new Set(group.split(",").filter(Boolean))].map((b) => [`${readPath(u)}|${b}`, b]);
  const tx = u.searchParams.get("tx");
  const one = u.searchParams.get("block") + (tx ? `:${tx}` : "");
  return [[`${readPath(u)}|${one}`, u.searchParams.get("block")]];
}

/** Keep each block a response answers in `saved`; a missed block is left out. */
export function keepAnswers(saved, u, body) {
  if (u.searchParams.get("blocks") == null) {
    if (body != null) saved.set(blocksOf(u)[0][0], body);
    return;
  }
  const reads = body && typeof body === "object" ? body.reads : null;
  if (!reads || typeof reads !== "object") return;
  for (const [key, block] of blocksOf(u)) if (reads[block] != null) saved.set(key, reads[block]);
}

/** The body a read is answered with from `saved`, in the route's shape, with
 *  the blocks that had an answer and those that had none. A group's missing
 *  block is null; a block named alone with no answer is a null body. */
export function answerFrom(saved, u) {
  const got = blocksOf(u).map(([key, block]) => ({ key, block, answer: saved.get(key) ?? null }));
  const served = got.filter((g) => g.answer != null).length;
  const missing = got.filter((g) => g.answer == null).map((g) => g.key);
  const body =
    u.searchParams.get("blocks") != null
      ? { reads: Object.fromEntries(got.map((g) => [g.block, g.answer])) }
      : got[0].answer;
  return { body, served, missing };
}
