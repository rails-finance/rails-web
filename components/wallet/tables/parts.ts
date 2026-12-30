// What the wallet page's tables share: a listing's parts laid over a wallet
// row, and the columns the wallet read fills. Each protocol's file here names
// its listing's parts and what its read adds (components/wallet/wallet-tables.ts
// lists them).

import type { ReceiptNote } from "@/components/shared/provenance";
import type { HeldAsset, PositionsTableParts, PositionsTableStatus } from "@/components/shared/positions-table";
import { atRisk, stateOf } from "@/components/wallet/wallet-position-card";
import { formatDate } from "@/lib/date";
import { isOff } from "@/lib/shared/feature-off";
import { POSITION_STATUS } from "@/lib/shared/positions-table-words";
import type { WalletCard, WalletPosition } from "@/lib/wallet/types";

export interface WalletTable {
  kind: WalletCard["kind"];
  /** Which fork's deposits, whose rows share a kind. */
  fork?: string;
  heading: string;
  /** What each open position owes, in one unit across the table, where the page
   *  reads no figure to rank its risk by: the largest debt then comes first. */
  owes?: (p: WalletPosition) => number | null | undefined;
  parts: PositionsTableParts<WalletPosition>;
}

type Parts = PositionsTableParts<WalletPosition>;
type Side = Parts["sides"][number];
type Priced = Exclude<Side["value"], { none: string } | { off: string }>;

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const blockText = (n: number) => n.toLocaleString("en-US");

/** The row's status on the wallet page: what the wallet read knows of the
 *  position over what its row says. */
export function walletStatus(p: WalletPosition, row: PositionsTableStatus): PositionsTableStatus {
  if (p.status === "moved") {
    const { movedTo, closedAt } = p.history ?? {};
    return {
      word: "Passed on",
      tone: "muted",
      ended: true,
      peaksLeftOut: "Not shown: the highest amounts include its later holder's.",
      tip: movedTo && closedAt ? `Sent to ${short(movedTo)} on ${formatDate(closedAt)}.` : undefined,
    };
  }
  if (p.notRead) return { ...POSITION_STATUS.unread, tip: "Not loaded." };
  if (p.closedSince)
    return { ...POSITION_STATUS.closed, tip: `It held nothing at block ${blockText(p.closedSince.block)}.` };
  const shut = stateOf(p) != null;
  if (atRisk(p)) return { word: shut ? "Shut down, at risk" : "At risk", tone: "danger", ended: false };
  if (shut) return { word: "Shut down", tone: "caution", ended: false };
  return row;
}

/** A listing's parts over the wallet's rows. What a passed-on position holds,
 *  and how often it was used, are its later holder's too, so they stay out. */
export function overWallet<T>(
  parts: PositionsTableParts<T>,
  rowOf: (p: WalletPosition) => T,
  more: Partial<Parts> = {},
): Parts {
  const moved = (p: WalletPosition) => p.status === "moved";
  const over =
    <R>(f: (row: T) => R) =>
    (p: WalletPosition) =>
      f(rowOf(p));
  const worded = <R>(v: R | ((row: T) => R)) => (typeof v === "function" ? over(v as (row: T) => R) : v);
  const side = (s: PositionsTableParts<T>["sides"][number]): Side => ({
    ...s,
    held: over(s.held),
    leavesOut: s.leavesOut && over(s.leavesOut),
    value: isOff(s.value)
      ? s.value
      : {
          of: over(s.value.of),
          title: worded(s.value.title),
          missing: worded(s.value.missing),
          carried: s.value.carried && over(s.value.carried),
          keptPrice: s.value.keptPrice,
          old: s.value.old && over(s.value.old),
        },
    peak: isOff(s.peak) ? s.peak : { ...s.peak, held: (p) => (moved(p) || isOff(s.peak) ? [] : s.peak.held(rowOf(p))) },
  });
  const { tags, noun, measure, transactions, redemptions, pastLiquidations, lastActivity, changedSince } = parts;
  return {
    caption: parts.caption,
    owner: over(parts.owner),
    tags: isOff(tags) ? tags : over(tags),
    noun,
    sides: [side(parts.sides[0]), side(parts.sides[1])],
    alone: parts.alone && over(parts.alone),
    measure: isOff(measure) ? measure : { ...measure, of: (p) => (moved(p) ? null : measure.of(rowOf(p))) },
    transactions: isOff(transactions)
      ? transactions
      : { ...transactions, of: (p) => (moved(p) ? null : transactions.of(rowOf(p))) },
    redemptions: isOff(redemptions) ? redemptions : (p) => (moved(p) ? null : redemptions(rowOf(p))),
    status: (p) => walletStatus(p, parts.status(rowOf(p))),
    pastLiquidations: isOff(pastLiquidations) ? pastLiquidations : over(pastLiquidations),
    lastActivity: isOff(lastActivity)
      ? lastActivity
      : (p) => (moved(p) ? (p.history?.closedAt ?? null) : lastActivity(rowOf(p))),
    changedSince: isOff(changedSince) ? changedSince : { ...changedSince, block: over(changedSince.block) },
    ...more,
  };
}

/** The parts with each side's dollars replaced; a side left out keeps its listing's. */
export const valued = (parts: Parts, supplied?: Side["value"], debt?: Side["value"]): Parts => ({
  ...parts,
  sides: [
    supplied ? { ...parts.sides[0], value: supplied } : parts.sides[0],
    debt ? { ...parts.sides[1], value: debt } : parts.sides[1],
  ],
});

export const cardOf =
  <K extends WalletCard["kind"]>(kind: K) =>
  (p: WalletPosition) => {
    if (p.card.kind !== kind) throw new Error(`a ${p.card.kind} row in the ${kind} table`);
    return p.card as Extract<WalletCard, { kind: K }>;
  };

/** A table's rows in the order it says: by risk as the section holds them, or
 *  the open ones by what they owe. */
export const inOrder = (rows: WalletPosition[], owes: WalletTable["owes"]): WalletPosition[] => {
  if (!owes) return rows;
  const open = rows.filter((p) => p.status === "open");
  return [...open.sort((a, b) => (owes(b) ?? -1) - (owes(a) ?? -1)), ...rows.filter((p) => p.status !== "open")];
};

/** The figure the rows are sorted by, under the name its card gives it. A row
 *  whose read failed says so in place of the figure. */
export const risk = (label: string): NonNullable<Parts["risk"]> => ({
  label,
  of: (p) => {
    if (p.status !== "open" || p.closedSince) return null;
    if (p.riskFigure) return { text: p.riskFigure.value, title: p.riskFigure.limit };
    return p.headRead === "failed"
      ? { text: "—", title: "The chain read behind this figure failed. Reload the page to try again." }
      : null;
  },
});

/** "At <price>, read for this page.", or "as Rails last read it" on a row the head
 *  read did not reach. */
export const priceTitle = (price: string) => (p: WalletPosition) =>
  `At ${price}, ${p.headRead === "read" ? "read for this page" : "as Rails last read it"}.`;

/** A side's dollars as the wallet read gives them, which the totals above the
 *  table add up. */
export const walletUsd = (
  side: "collateralUsd" | "debtUsd",
  price: string,
  missing = "An asset here has no price.",
): Priced => ({
  of: (p) => p[side] ?? (p.headRead === "failed" ? undefined : null),
  title: priceTitle(price),
  missing,
});

/** What the assets on a side come to, or null where one has no amount or price. */
export const sumUsd = (held: HeldAsset[], prices: Record<string, number>): number | null =>
  held.reduce<number | null>((sum, a) => {
    const price = a.address == null ? undefined : prices[a.address.toLowerCase()];
    return sum == null || a.amount == null || price == null ? null : sum + a.amount * price;
  }, 0);

/** The listing's parts with their headings' words said of the page's reads. */
export const readNow = (
  parts: WalletTable["parts"],
  supplied: ReceiptNote,
  debt: ReceiptNote,
): WalletTable["parts"] => ({
  ...parts,
  sides: [
    { ...parts.sides[0], note: supplied },
    { ...parts.sides[1], note: debt },
  ],
});
