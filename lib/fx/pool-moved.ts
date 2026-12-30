// What an f(x) pool moved on a position with no transaction of its owner's:
// funding, rebalances, redemptions and pool-wide liquidations take collateral;
// the last three clear debt, and other positions' bad debt adds some. The
// position's liquidations are not counted here. The figures are the Lifetime
// flows replay's (lib/fx/flows.ts), which reads the pool before and after each
// event, and what has moved between the last event and the settled read.
//
// Client-safe.

import type { Provenance } from "@/components/shared/provenance";
import { sumRowsOf } from "@/lib/shared/sum-receipt";
import { formatExact } from "@/lib/utils/format";
import { FXF, type FxReplayed } from "@/lib/fx/flows";
import { FX_POSITION_NOTES } from "@/lib/fx/receipt-notes";

export interface FxPoolMoved {
  /** Collateral taken, in the normalized unit. */
  collateral: number;
  /** fxUSD of debt cleared by rebalances, redemptions and pool-wide
   *  liquidations. */
  cleared: number;
  /** fxUSD of other positions' bad debt added. */
  added: number;
  /** What each figure adds, for its receipt. */
  terms: Record<FxPoolMovedSide, FxMovedTerm[]>;
}

export type FxPoolMovedSide = "collateral" | "cleared" | "added";

export interface FxMovedTerm {
  label: string;
  amount: number;
  /** When its events ran, in unix seconds; null for what moved after the last. */
  times: number[] | null;
}

const REBALANCES = "rebalances";
const REDEMPTIONS = "redemptions";
const POOL_WIDE = "pool-wide liquidations";
const BAD_DEBT = "Σ (rawDebts before one event − rawDebts after the event before)";
const SINCE = "since the last event";

/** The Lifetime flows' legs each figure adds. */
const TERMS: Record<string, { side: FxPoolMovedSide; label: string }> = {
  [FXF.funding]: { side: "collateral", label: "funding" },
  [FXF.collRebalanced]: { side: "collateral", label: REBALANCES },
  [FXF.collRedeemed]: { side: "collateral", label: REDEMPTIONS },
  [FXF.collPoolLiq]: { side: "collateral", label: POOL_WIDE },
  [FXF.debtRebalanced]: { side: "cleared", label: REBALANCES },
  [FXF.debtRedeemed]: { side: "cleared", label: REDEMPTIONS },
  [FXF.debtPoolLiq]: { side: "cleared", label: POOL_WIDE },
  [FXF.badDebt]: { side: "added", label: BAD_DEBT },
};

/** Over the rows from `from` (unix seconds; absent, the whole history).
 *  `settled` is what an open position holds now, null on an ended one. Null
 *  where a side of it is not read: what moved since the last event is then not
 *  known. */
export function fxPoolMoved(
  replayed: readonly FxReplayed[],
  settled: { colls: number | null; debts: number | null } | null,
  from?: number,
): FxPoolMoved | null {
  if (settled && (settled.colls == null || settled.debts == null)) return null;
  const out: FxPoolMoved = { collateral: 0, cleared: 0, added: 0, terms: { collateral: [], cleared: [], added: [] } };
  const byBucket = new Map<string, FxMovedTerm & { times: number[] }>();
  for (const [bucket, { side, label }] of Object.entries(TERMS)) {
    const term = { label, amount: 0, times: [] };
    byBucket.set(bucket, term);
    out.terms[side].push(term);
  }
  const since = (side: FxPoolMovedSide, amount: number) => {
    out[side] += amount;
    // Under this it is the reads' rounding.
    if (Math.abs(amount) > 1e-9) out.terms[side].push({ label: SINCE, amount, times: null });
  };
  for (const r of replayed) {
    if (from != null && r.row.ts < from) continue;
    for (const l of r.legs) {
      const term = byBucket.get(l.bucket);
      if (!term) continue;
      out[TERMS[l.bucket].side] += l.amount;
      term.amount += l.amount;
      if (term.times.at(-1) !== r.row.ts) term.times.push(r.row.ts);
    }
  }
  const last = replayed.at(-1);
  if (last && settled?.colls != null) since("collateral", last.coll - settled.colls);
  if (last && settled?.debts != null) {
    const grown = settled.debts - last.debt;
    if (grown > 0) since("added", grown);
    else since("cleared", -grown);
  }
  return out;
}

const SUMMARY: Record<FxPoolMovedSide, string> = {
  collateral:
    "Collateral the pool took with no transaction of the owner's: funding between the position's events and inside its transactions, and what rebalances, redemptions and pool-wide liquidations took.",
  cleared:
    "Debt the pool cleared with no transaction of the owner's: what rebalances, redemptions and pool-wide liquidations removed.",
  added: "Other positions' bad debt the pool added to this one through its debt index.",
};

const WORDS = {
  collateral: FX_POSITION_NOTES.poolTook,
  cleared: FX_POSITION_NOTES.poolCleared,
  added: FX_POSITION_NOTES.poolAdded,
};

/** A figure's receipt: its terms with their amounts, the bad debt's rises by
 *  their count and dates. */
export function fxPoolMovedProv(side: FxPoolMovedSide, moved: FxPoolMoved, sym: string): Provenance {
  const terms = moved.terms[side];
  return {
    kind: "derived",
    via: "from the pool's getPosition before and after each event of the position, and at the settled block",
    words: WORDS[side],
    summary: SUMMARY[side],
    formula: terms.map((t) => t.label).join(" + "),
    inputs: terms.flatMap((t) =>
      t.label === BAD_DEBT
        ? sumRowsOf(t.times ?? [])
        : [
            {
              label: t.label,
              value: `${formatExact(t.amount)} ${sym}`,
              kind: "derived" as const,
              step: true,
              ...(t.times ? { note: `events: ${t.times.length.toLocaleString("en-US")}` } : {}),
            },
          ],
    ),
  };
}
