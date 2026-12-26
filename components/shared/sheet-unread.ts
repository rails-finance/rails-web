// The event sheet where a token's `decimals` did not load
// (lib/shared/decimals-unread.ts): the amount's scale is a guess, so it reads
// "—" with the reason, and so does every figure worked out from it. A figure
// read whole from the chain, a rate, a date and the protocol's parameters
// stand.

import type { EventCardPrice } from "@/components/shared/event-price-row";
import type { EventSheet, SheetFigure, SheetRow, SheetSide, SheetStat } from "@/components/shared/event-sheet";
import { listWords } from "@/lib/shared/flows-sum";
import type { UnreadToken } from "@/lib/shared/types/event-shape";

type UnreadOf = (address?: string | null, symbol?: string | null) => UnreadToken | undefined;

/** Risk and Limits rows that no amount enters (Morpho's and PWN's rate, Compound
 *  V3's, and PWN's dates, state and extensions). */
const APART = new Set(["rate", "borrow-rate", "due-date", "state", "deadline-struck", "extensions", "extension-limit"]);

/** Why the figure is missing. */
export const decimalsWhy = (tokens: readonly UnreadToken[]): string =>
  `Not stated: the decimals of ${listWords(tokens.map((t) => t.label))} were not read. Reload to try again.`;

export function sheetUnread(sheet: EventSheet, tokens: readonly UnreadToken[], unreadOf: UnreadOf): EventSheet {
  const why = decimalsWhy(tokens);
  const dash = <F extends SheetFigure>(f: F | undefined): F | undefined =>
    f && ({ symbol: f.symbol, ...("address" in f ? { address: f.address } : {}), text: "—" } as F);
  const isUnread = (a: SheetRow["amount"]) => a != null && unreadOf(a.address, a.symbol) != null;
  /** A row that states one asset; its dollars go with its amount. */
  const ofAsset = <R extends SheetRow>(r: R): R =>
    isUnread(r.amount) ? { ...r, amount: dash(r.amount), usd: dash(r.usd), tip: why, move: undefined } : r;
  /** A row that adds the side up. */
  const ofSide = <R extends SheetRow>(r: R): R =>
    r.amount && !isUnread(r.amount) ? r : { ...r, amount: dash(r.amount), usd: dash(r.usd), tip: why };
  const side = (s: SheetSide): SheetSide => {
    const holds =
      [s.totalAmount, s.before?.amount, ...[...s.rows, ...(s.assets ?? []), ...s.carry].map((r) => r.amount)].some(
        isUnread,
      ) ||
      s.carry.some((r) => r.sub?.some((l) => isUnread(l.amount))) ||
      s.icons.some((symbol) => unreadOf(s.iconAddresses?.[symbol], symbol) != null);
    if (!holds) return s;
    return {
      ...s,
      carry: s.carry.map((r) => ({ ...ofSide(r), ...(r.sub ? { sub: r.sub.map(ofAsset) } : {}) })),
      before: s.before && ofSide(s.before),
      rows: s.rows.map(ofAsset),
      assets: s.assets?.map((r) => ({ ...ofAsset(r), ...(r.change ? { change: ofAsset(r.change) } : {}) })),
      total: "none" in s.total && s.total.none === "" ? s.total : { none: "—" },
      totalAmount: isUnread(s.totalAmount) ? dash(s.totalAmount) : s.totalAmount,
      totalTip: why,
      oldPrice: undefined,
    };
  };
  const stat = (r: SheetStat): SheetStat =>
    !("text" in r.value) || APART.has(r.key)
      ? r
      : r.value.info?.kind === "chain"
        ? { ...r, change: null }
        : { ...r, value: { none: "—", why }, change: null, tone: undefined };
  return {
    ...sheet,
    sides: sheet.sides.map(side),
    panels: sheet.panels.map((p) => ({ ...p, rows: p.rows.map(stat), caption: undefined })),
    footnotes: sheet.footnotes?.map((n) =>
      isUnread(n.amount) ? { ...n, amount: dash(n.amount)!, usd: dash(n.usd), tip: why } : n,
    ),
    // Lines of amounts in words.
    breakdownNotes: undefined,
    ...(sheet.topline ? { topline: { figures: sheet.topline.figures.map(stat) } } : {}),
  };
}

/** The price row: its gas and its prices stand; a claim, a profit or a loss is
 *  worked out from the amounts. */
export const priceUnread = <P extends EventCardPrice | undefined>(price: P): P =>
  price?.outcome ? { ...price, outcome: { word: price.outcome.word } } : price;
