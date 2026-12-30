// The rows of an Aave V3-family event's balance receipts. A balance is the
// scaled balance × the reserve's index; a row stores the scaled balance once it
// had run, so the one before it is the previous row's on the same reserve and
// side (`laneBefore`). Where the page does not hold that row, the balance
// states its change instead.

import type { Provenance, ProvInput } from "@/components/shared/provenance";
import { decimalSub, formatExactDecimal, formatUnitsExact } from "../utils/format";

export type LaneSide = "supply" | "debt";

/** What the stored rows of Aave V3 and SparkLend share. */
export interface LaneRow {
  eventType: string;
  reserveSymbol?: string;
  collateralSymbol?: string;
  supplyBefore?: string;
  supplyAfter?: string;
  raw?: {
    amount?: string;
    supplyBefore?: string;
    supplyAfter?: string;
    supplyScaledAfter?: string;
    supplyIndex?: string;
    debtBefore?: string;
    debtScaledAfter?: string;
    debtIndex?: string;
  };
}

/** The scaled balance an event started from, and the index it last moved at. */
export interface LaneBefore {
  scaled: string;
  index?: string;
}

const RAY = BigInt(10) ** BigInt(27);
const near = (a: bigint, b: bigint) => {
  const d = a - b;
  return d >= BigInt(-2) && d <= BigInt(2);
};
const big = (s: string | null | undefined) => (s != null && /^-?\d+$/.test(s) ? BigInt(s) : null);

/** The row's symbol on a side: a liquidation's supply side is its collateral. */
export const laneSymbol = (row: LaneRow, side: LaneSide): string | undefined =>
  row.eventType === "liquidation" && side === "supply" ? row.collateralSymbol : row.reserveSymbol;

/** A row whose balance before is exactly zero opens the lane: "before" reads 0.
 *  After − change can come to a unit or two of the token's rounding there. */
export const opensLane = (before: string | null | undefined): boolean =>
  before != null && before !== "" && Number(before) === 0;

/** A token's decimals, from balances of it that the row states both in tokens
 *  and as the chain's integer; null where every one is zero or none says. */
export function placesOf(...stated: [amount: string | null | undefined, raw: string | null | undefined][]) {
  for (const [amount, raw] of stated) {
    const n = big(raw);
    if (!amount || n == null || n === BigInt(0)) continue;
    for (let places = amount.split(".")[1]?.length ?? 0; places <= 36; places++)
      if (formatUnitsExact(raw!, places) === amount) return places;
  }
  return null;
}

/** One line for a receipt where the balance before and the change come to a
 *  unit or two of the token's last decimal (`places`) off the balance after; ""
 *  where they meet, or stand further apart than rounding does. */
export function roundingLine(o: {
  before?: string | null;
  after?: string | null;
  change?: string | null;
  places?: number | null;
}): string {
  if (o.before == null || o.after == null || o.change == null || o.places == null) return "";
  const off = decimalSub(decimalSub(o.after, o.change) ?? "", o.before);
  const [whole, part = ""] = (off ?? "").split(".");
  const units = part.length > o.places ? null : big(whole + part.padEnd(o.places, "0"));
  if (units == null || units === BigInt(0) || !near(units, BigInt(0))) return "";
  return " The balance before plus the change misses the balance after by a unit or two of the token's last decimal, which its rounding leaves.";
}

/** The previous row's scaled balance, where it comes to this row's stored
 *  balance before at this row's index (a wei or two of rounding apart). A row
 *  between the two that stores no scaled balance fails that test. */
export function laneBefore(
  previous: LaneRow | undefined,
  side: LaneSide,
  here: { rawBefore?: string; index?: string },
): LaneBefore | undefined {
  const before = big(here.rawBefore);
  if (before === BigInt(0)) return { scaled: "0" };
  const raw = previous?.raw;
  const scaled = side === "supply" ? raw?.supplyScaledAfter : raw?.debtScaledAfter;
  const s = big(scaled);
  const index = big(here.index);
  if (s == null || index == null || before == null || !near((s * index) / RAY, before)) return undefined;
  return { scaled: scaled!, index: side === "supply" ? raw?.supplyIndex : raw?.debtIndex };
}

type Working = Required<Pick<Provenance, "formula" | "inputs">>;

/** Whether two balances stand the change apart; a fee taken in the same
 *  transaction can sit between them. */
const bridges = (a: string, b: string, change: string) =>
  Math.abs(Math.abs(Number(a) - Number(b)) - Math.abs(Number(change))) <= 1e-9 * Math.max(1, Number(a), Number(b));

/** The balance before as a row draws it: the one it states, or after − change
 *  where that is its receipt's working (`laneBalanceRows`). */
export const drawnBefore = (o: {
  scaled?: string | null;
  stated?: string | null;
  after?: string | null;
  change?: string | null;
}): string | null | undefined =>
  !o.scaled && o.stated != null && o.after != null && o.change != null && bridges(o.stated, o.after, o.change)
    ? (decimalSub(o.after, o.change) ?? o.stated)
    : o.stated;

/** A balance either side of the event. */
export function laneBalanceRows(o: {
  when: "before" | "after";
  /** "liquidity index" or "variable borrow index". */
  indexWord: string;
  scaled?: string | null;
  index?: string | null;
  /** The balance on the event's other side and the event's signed change, in
   *  tokens: the working where the scaled balance is not held. */
  other?: string | null;
  change?: string | null;
  /** The balance as the row states it, which the change has to come to. */
  stated?: string | null;
}): Working {
  if (!o.scaled && o.other != null && o.change != null && o.stated != null && bridges(o.stated, o.other, o.change)) {
    const from = o.when === "before" ? "after" : "before";
    return {
      formula: o.when === "before" ? "after − change" : "before + change",
      inputs: [
        {
          label: from,
          value: formatExactDecimal(o.other),
          kind: "chain-derived",
          pclass: "indexed",
          note: `the balance just ${from} this event`,
        },
        {
          label: "change",
          value: formatExactDecimal(o.change).replace(/^-/, "−"),
          kind: "chain",
          pclass: "emitted",
          note: "what this event moved",
        },
      ],
    };
  }
  return {
    formula: "scaled balance × index ÷ 1e27",
    inputs: [
      {
        label: "scaled balance",
        kind: "chain",
        pclass: "indexed",
        value: o.scaled ?? undefined,
        note: "Σ the scaled amounts of the position's logs on this reserve",
      },
      {
        label: o.indexWord,
        kind: "chain",
        pclass: "emitted",
        value: o.index ?? undefined,
        note: "ReserveDataUpdated at or before this transaction, accrued to its block",
      },
    ],
  };
}

/** The interest between the row that last moved a balance and this one. */
export function laneInterestRows(o: { before?: LaneBefore; index?: string | null }): ProvInput[] {
  return [
    {
      label: "scaled balance",
      value: o.before?.scaled,
      kind: "chain",
      pclass: "indexed",
      note: "held between the two transactions",
    },
    { label: "index now", value: o.index ?? undefined, kind: "chain", pclass: "emitted", note: "at this transaction" },
    {
      label: "index then",
      value: o.before?.index,
      kind: "chain",
      pclass: "emitted",
      note: "at the last transaction that moved the balance",
    },
  ];
}

/** A transfer's working from the two balances its row stores, where they stand
 *  the transferred amount apart. */
export function transferRows(row: LaneRow, dir: "in" | "out"): Working | undefined {
  const [before, after, amount] = [big(row.raw?.supplyBefore), big(row.raw?.supplyAfter), big(row.raw?.amount)];
  if (row.supplyBefore == null || row.supplyAfter == null || before == null || after == null || amount == null)
    return undefined;
  const moved = dir === "in" ? after - before : before - after;
  if (!near(moved, amount < BigInt(0) ? -amount : amount)) return undefined;
  const input = (label: string, value: string, note: string): ProvInput => ({
    label,
    value: formatExactDecimal(value),
    kind: "chain-derived",
    pclass: "indexed",
    note,
  });
  return {
    formula: dir === "in" ? "balance after − balance before" : "balance before − balance after",
    inputs: [
      input("balance before", row.supplyBefore, "supplied just before this transfer"),
      input("balance after", row.supplyAfter, "supplied once this transfer had run"),
    ],
  };
}
