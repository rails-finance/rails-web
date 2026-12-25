// A market's dollar total that leaves something out for want of an oracle
// price names it: beside the figure, in the receipt and in the export.

const named = (xs: readonly string[]) =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : (xs[0] ?? "");

/** The words beside a total that leaves tokens out: up to three by name. */
export const withoutWords = (symbols: readonly string[]): string =>
  symbols.length > 3
    ? `without ${symbols.slice(0, 2).join(", ")} and ${symbols.length - 2} more`
    : `without ${named(symbols)}`;

/** The same said in full, each token named. */
export const noPriceWords = (symbols: readonly string[]): string =>
  `No usable oracle price for ${named(symbols)}, so the dollar total leaves ${symbols.length > 1 ? "them" : "it"} out.`;

/** Why utilisation is not stated beside totals that leave something out. */
export const USAGE_UNSTATED = {
  noTotal: "it needs a dollar total on both sides",
  unlike: (noun: string) =>
    `a ${noun} with no usable oracle price is left out of one of the two totals and not the other`,
} as const;

/** One token of a side: `amount` null where its read did not answer, `usd`
 *  null where it has no price or no amount. */
export interface SidePart {
  symbol: string;
  amount: number | null;
  priced: boolean;
  usd: number | null;
}

/** A side's dollar total over the priced parts, and the symbols it leaves out,
 *  each once: a part with no price that holds something, or whose amount was
 *  not read. Null where nothing priced holds anything (`noTotal`), and where a
 *  priced part's amount was not read, which names nothing. */
export function sideTotal(parts: readonly SidePart[]): { usd: number | null; out: string[]; noTotal: boolean } {
  const held = parts.filter((p) => p.amount !== 0);
  const priced = held.filter((p) => p.priced);
  const out = [...new Set(held.filter((p) => !p.priced).map((p) => p.symbol))];
  if (out.length > 0 && priced.length === 0) return { usd: null, out, noTotal: true };
  if (priced.some((p) => p.usd == null)) return { usd: null, out: [], noTotal: false };
  return { usd: priced.reduce((s, p) => s + p.usd!, 0), out, noTotal: false };
}

/** Both sides of a market, and borrowed over supplied: `unstated` says why it
 *  is not stated where the two totals leave out different things. */
export function marketTotals(
  rows: readonly { supplied: SidePart; borrowed: SidePart }[],
  noun: string,
): {
  supplied: ReturnType<typeof sideTotal>;
  borrowed: ReturnType<typeof sideTotal>;
  usage: number | null;
  unstated: string | null;
} {
  const supplied = sideTotal(rows.map((r) => r.supplied));
  const borrowed = sideTotal(rows.map((r) => r.borrowed));
  const alike = rows.every((r) => r.supplied.priced || (r.supplied.amount !== 0) === (r.borrowed.amount !== 0));
  const read = [supplied, borrowed].every((s) => s.usd != null || s.noTotal);
  const unstated = !read
    ? null
    : supplied.noTotal || borrowed.noTotal
      ? USAGE_UNSTATED.noTotal
      : alike
        ? null
        : USAGE_UNSTATED.unlike(noun);
  const usage =
    unstated === null && supplied.usd != null && borrowed.usd != null && supplied.usd > 0
      ? borrowed.usd / supplied.usd
      : null;
  return { supplied, borrowed, usage, unstated };
}

/** What utilisation's tip adds: why it is not stated, or what it leaves out. */
export const usageNote = (t: ReturnType<typeof marketTotals>): string =>
  t.unstated
    ? ` Not stated: ${t.unstated}.`
    : t.usage != null && t.supplied.out.length > 0
      ? ` ${noPriceWords(t.supplied.out)}`
      : "";

/** The words under a figure, or null where nothing is left out. */
export const withoutOf = (out: readonly string[]): string | null => (out.length > 0 ? withoutWords(out) : null);

/** A side's total in an export, `text` its figure. */
export const sideText = (t: { out: readonly string[] }, text: string): string =>
  t.out.length > 0 ? `${text} (${withoutWords(t.out)}: no usable oracle price)` : text;

/** Utilisation in an export, `text` its figure. */
export const usageText = (t: ReturnType<typeof marketTotals>, text: string): string =>
  t.unstated
    ? `— (not stated: ${t.unstated})`
    : t.usage != null && t.supplied.out.length > 0
      ? `${text} (${withoutWords(t.supplied.out)})`
      : text;
