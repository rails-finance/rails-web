// A transaction that moves one asset both ways on a side (a supply and a
// withdrawal, a borrow and a repayment): the flow lines it moved, each with
// its word and its signed amount. A sheet draws one row per line there, since
// the transaction's net carries no single event's name. Used by the sheets
// that read the cToken replay (Compound V2, Moonwell, Dolomite).

import type { AssetBalance, FocusEvent } from "@/lib/shared/flow-focus";
import type { FlowBucket, FlowSide } from "@/lib/shared/flows-timeline";

/** Below this a leg is float noise, not a move. */
const DUST = 1e-9;

export interface TxLine {
  /** The line's bucket key. */
  bucket: string;
  /** The line's word ("Withdraw"). */
  word: string;
  /** Token units: above zero what came in, below zero what went out. */
  amount: number;
  /** The transaction's events that moved it. */
  ids: string[];
}

/** An asset the transaction moved both ways on a side. */
export interface TxTwoWay {
  /** In the order the transaction moved them. */
  lines: TxLine[];
  /** The asset with nothing held, at its events' price: what a side that held
   *  none before and none after states it by. */
  empty: AssetBalance;
}

/** The assets `events` (one transaction's) moved both ways on `side`, by symbol. */
export function txTwoWays(
  buckets: readonly FlowBucket[],
  events: readonly FocusEvent[],
  side: FlowSide,
): Map<string, TxTwoWay> {
  const bucketOf = new Map(buckets.map((b) => [b.key, b]));
  const out = new Map<string, TxTwoWay>();
  for (const e of events)
    for (const l of e.legs) {
      const b = bucketOf.get(l.bucket);
      if (!b || b.side !== side || l.accrual || !l.symbol || l.amount == null || !(Math.abs(l.amount) > DUST)) continue;
      const at = out.get(l.symbol) ?? {
        lines: [],
        empty: { symbol: l.symbol, amount: 0, before: 0, price: null },
      };
      out.set(l.symbol, at);
      if (at.empty.price == null && l.price != null)
        at.empty = { ...at.empty, price: l.price, block: l.block, priceNote: l.priceNote };
      const amount = b.dir === "out" ? -l.amount : l.amount;
      const line = at.lines.find((x) => x.bucket === l.bucket);
      if (line) {
        line.amount += amount;
        if (!line.ids.includes(e.id)) line.ids.push(e.id);
      } else at.lines.push({ bucket: l.bucket, word: b.event ?? b.label, amount, ids: [e.id] });
    }
  for (const [symbol, { lines }] of out)
    if (!lines.some((l) => l.amount > 0) || !lines.some((l) => l.amount < 0)) out.delete(symbol);
  return out;
}

/** The assets a side draws rows for: those whose balance the transaction
 *  changed, and those it moved both ways, whatever the net. */
export const actedOn = (
  balances: readonly AssetBalance[],
  moved: readonly AssetBalance[],
  both: ReadonlyMap<string, TxTwoWay>,
): AssetBalance[] => [
  ...balances.filter((b) => moved.includes(b) || both.has(b.symbol)),
  ...[...both].filter(([s]) => !balances.some((b) => b.symbol === s)).map(([, t]) => t.empty),
];
