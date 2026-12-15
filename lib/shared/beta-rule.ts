// The beta rule (rails-ops TO-DO-ui-jobs 1036; Miles, 15 Dec 2026): an
// explorer reads beta while any of its depth cells in lib/shared/coverage.ts
// is not yet built (`false`) or built and waiting on a first instance on chain
// (`{ awaiting }`), unless an override says otherwise. No imports, so the unit
// test reaches it without the `@/` alias; coverage.ts applies it to DEPTH.

/** The cell shapes this rule reads; coverage.ts's `DepthCell` matches. */
export type BetaCell = boolean | { except: string } | { awaiting: string } | { why: string };

/** A hand-set exception to the rule: force the badge on with the note to show,
 *  or clear it with the reason (kept for the reader of the source). */
export type BetaOverride = { beta: true; note: string } | { beta: false; why: string };

/** What keeps an explorer in beta, capabilities in the row's order. */
export type BetaGaps = { notYet: string[]; awaiting: string[] };

/** The cells that hold the badge, or null when every cell is settled. A
 *  missing row or cell reads as not yet built, as coverage.ts `cellFor` reads it. */
export function betaGaps(row: Record<string, BetaCell> | undefined, order: readonly string[]): BetaGaps | null {
  const notYet: string[] = [];
  const awaiting: string[] = [];
  for (const key of order) {
    const cell = row?.[key] ?? false;
    if (cell === false) notYet.push(key);
    else if (typeof cell === "object" && "awaiting" in cell) awaiting.push(key);
  }
  return notYet.length || awaiting.length ? { notYet, awaiting } : null;
}

/** Join labels as a reader lists them: "A", "A and B", "A, B and C". */
function list(labels: string[]): string {
  if (labels.length < 2) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/** The badge's hover text, or null when the explorer reads stable, in the
 *  coverage matrix's words for the two cells (components/coverage/depth-matrix.tsx).
 *  `labels` maps a capability key to its full name (CAPABILITIES' `label`). */
export function betaNote(
  row: Record<string, BetaCell> | undefined,
  order: readonly string[],
  labels: Record<string, string>,
  override?: BetaOverride,
): string | null {
  if (override) return override.beta ? override.note : null;
  const gaps = betaGaps(row, order);
  if (!gaps) return null;
  const name = (keys: string[]) => list(keys.map((k) => labels[k] ?? k));
  const parts: string[] = [];
  if (gaps.notYet.length) parts.push(`Not yet built: ${name(gaps.notYet)}.`);
  if (gaps.awaiting.length) parts.push(`Awaiting the first on-chain instance: ${name(gaps.awaiting)}.`);
  return parts.join(" ");
}
