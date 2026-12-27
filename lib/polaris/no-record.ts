// What a CDP page says where the index answered that it holds no such CDP: the
// server's 404 test asks the same chain question (position-page-data.ts), and
// a page opens on this only where that read failed or the CDP is too new for
// the index. Pure, and imports nothing through `@/`.

/** The head state that says no CDP stands under the number. A burned CDP reads
 *  the same, so it counts only beside an index with no record. */
export function holdsNothing(c: {
  isOpen: boolean;
  entireColl: number;
  entireDebt: number;
  owner: string | null;
}): boolean {
  return !c.isOpen && c.entireColl === 0 && c.entireDebt === 0 && c.owner == null;
}

export const NEVER_MINTED = "No position with this number has been minted on this Polaris market.";

/** The line in the history's place, and whether reading again can change it. */
export function noRecordWords(o: { shown: boolean; chainRead: boolean }): { words: string; retry: boolean } {
  if (o.shown) return { words: "The index has no history for this CDP yet.", retry: true };
  if (o.chainRead) return { words: NEVER_MINTED, retry: false };
  return { words: "The index has no record of this CDP, and the live read did not answer.", retry: true };
}
