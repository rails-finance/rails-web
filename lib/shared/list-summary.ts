// A long list of places (CDPs, deposits, loans) stands closed under a
// one-line summary until opened: the protocol map's boxes and the pETH
// page's places panel. Imports nothing through `@/` (unit-tested).

/** A list shows whole up to this many lines; past it, it is closed under its
 *  summary until opened. */
export const LIST_OPEN_MAX = 3;

/** The summary: the count in the list's word, then, where the list spans
 *  more than one group (a market), each group's count, largest first
 *  ("19 CDPs · 13 USDp, 6 GOLDp"). */
export function listSummary(n: number, one: string, many: string, groups: string[]): string {
  const head = `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
  const by = new Map<string, number>();
  for (const g of groups) by.set(g, (by.get(g) ?? 0) + 1);
  if (by.size < 2) return head;
  const parts = [...by.entries()].sort((a, b) => b[1] - a[1]).map(([g, k]) => `${k.toLocaleString("en-US")} ${g}`);
  return `${head} · ${parts.join(", ")}`;
}
