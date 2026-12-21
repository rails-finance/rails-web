// The first view summary's history (`FirstViewSlots.history`) settled into
// sentences: each sentence takes the facts its entry in the order names
// (`FIRST_VIEW_HISTORY_ORDER`, lib/shared/ui-grammar.ts), in that order; a
// fact with nothing to say is left out, and a sentence left with no fact
// goes. Import-free, so the unit tests load it
// (scripts/test/trove-history.test.mjs).

export function historySentences<F extends { kind: string; present: boolean }>(
  facts: readonly F[],
  order: readonly (readonly string[])[],
): F[][] {
  return order
    .map((kinds) => kinds.flatMap((k) => facts.filter((f) => f.kind === k && f.present)))
    .filter((sentence) => sentence.length > 0);
}
