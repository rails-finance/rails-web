// A market's dollar total that leaves something out for want of an oracle
// price names it: beside the figure, in the receipt and in the export.

const named = (xs: readonly string[]) =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : (xs[0] ?? "");

/** Why a token has no dollar price: its oracle answered 0, or the price was not
 *  read. Absent on a stored answer that does not say. */
export type NoPrice = "zero" | "unread";

/** A price read's reason, from the oracle's raw answer (null where the read
 *  did not answer); nothing where it gave a price. */
export const noPriceOf = (raw: bigint | null | undefined): { noPrice?: NoPrice } =>
  raw == null ? { noPrice: "unread" } : raw > BigInt(0) ? {} : { noPrice: "zero" };

/** A token a total leaves out: `key` tells two of one symbol apart. */
export interface LeftOut {
  key: string;
  symbol: string;
  why?: NoPrice;
}

/** Each once, for the two sides of a market together. */
export const leftOutOnce = (...sides: (readonly LeftOut[])[]): LeftOut[] => [
  ...new Map(sides.flat().map((x) => [x.key, x])).values(),
];

const symbolsOf = (out: readonly LeftOut[]): string[] => [...new Set(out.map((x) => x.symbol))];

const REASONS: readonly [NoPrice | undefined, string][] = [
  ["zero", "whose oracle price is 0"],
  ["unread", "whose oracle price was not read"],
  [undefined, "with no usable oracle price"],
];

/** How many are left out for each reason, each token named: "2 markets whose
 *  oracle price is 0 (A and B) and 1 whose oracle price was not read (C)". */
const countedWords = (out: readonly LeftOut[], noun: string): string =>
  named(
    REASONS.map(([why, words]) => ({ words, of: out.filter((x) => x.why === why) }))
      .filter((r) => r.of.length > 0)
      .map(
        ({ words, of }, i) =>
          `${of.length}${i === 0 ? ` ${noun}${of.length === 1 ? "" : "s"}` : ""} ${words} (${named(symbolsOf(of))})`,
      ),
  );

/** The words beside a total that leaves tokens out: up to three by name. */
export const withoutWords = (symbols: readonly string[]): string =>
  symbols.length > 3
    ? `without ${symbols.slice(0, 2).join(", ")} and ${symbols.length - 2} more`
    : `without ${named(symbols)}`;

/** The same said in full: how many, why, and each token's name. */
export const noPriceWords = (out: readonly LeftOut[], noun: string): string =>
  `The dollar total leaves out ${countedWords(out, noun)}.`;

/** Why utilisation is not stated beside totals that leave something out. */
export const USAGE_UNSTATED = {
  noTotal: "it needs a dollar total on both sides",
  unlike: (noun: string) =>
    `a ${noun} with no usable oracle price is left out of one of the two totals and not the other`,
} as const;

/** One token of a side: `amount` null where its read did not answer, `usd`
 *  null where it has no price or no amount. */
export interface SidePart {
  key: string;
  symbol: string;
  noPrice?: NoPrice;
  amount: number | null;
  priced: boolean;
  usd: number | null;
}

/** A side's dollar total over the priced parts, and what it leaves out: a part
 *  with no price that holds something, or whose amount was not read. Null where
 *  nothing priced holds anything (`noTotal`), and where a priced part's amount
 *  was not read, which names nothing. */
export function sideTotal(parts: readonly SidePart[]): { usd: number | null; out: LeftOut[]; noTotal: boolean } {
  const held = parts.filter((p) => p.amount !== 0);
  const priced = held.filter((p) => p.priced);
  const out = held.filter((p) => !p.priced).map((p) => ({ key: p.key, symbol: p.symbol, why: p.noPrice }));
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
export const usageNote = (t: ReturnType<typeof marketTotals>, noun: string): string =>
  t.unstated
    ? ` Not stated: ${t.unstated}.`
    : t.usage != null && t.supplied.out.length > 0
      ? ` ${noPriceWords(t.supplied.out, noun)}`
      : "";

/** The words under a figure, or null where nothing is left out. */
export const withoutOf = (out: readonly LeftOut[]): string | null =>
  out.length > 0 ? withoutWords(symbolsOf(out)) : null;

/** A side's total in an export, `text` its figure. */
export const sideText = (t: { out: readonly LeftOut[] }, text: string, noun: string): string =>
  t.out.length > 0 ? `${text}, without ${countedWords(t.out, noun)}` : text;

/** Utilisation in an export, `text` its figure. */
export const usageText = (t: ReturnType<typeof marketTotals>, text: string): string =>
  t.unstated
    ? `— (not stated: ${t.unstated})`
    : t.usage != null && t.supplied.out.length > 0
      ? `${text} (${withoutOf(t.supplied.out)})`
      : text;
