// What a transaction moved on a side, by asset: the flow lines, each with its
// word and its signed amount. Where one asset went both ways (a supply and a
// withdrawal, a borrow and a repayment) a sheet draws a row per line, since the
// net carries no single event's name. Used by the sheets that state a
// transaction whole (Compound V2, Moonwell, Dolomite).

import type { SheetRow } from "@/components/shared/event-sheet";
import type { AssetBalance, FocusEvent } from "@/lib/shared/flow-focus";
import type { FlowBucket, FlowLeg, FlowSide } from "@/lib/shared/flows-timeline";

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
  /** Each event's part, signed, at its price. */
  legs: FlowLeg[];
}

/** An asset the transaction moved on a side. */
export interface TxMoves {
  /** In the order the transaction moved them. */
  lines: TxLine[];
  /** The asset with nothing held, at its events' price: what a side that held
   *  none before and none after states it by. */
  empty: AssetBalance;
  /** Whether it went both in and out. */
  both: boolean;
}

/** The assets `events` (one transaction's) moved on `side`, by the token's
 *  contract where the legs name it, else by symbol. */
export function txMoves(
  buckets: readonly FlowBucket[],
  events: readonly FocusEvent[],
  side: FlowSide,
): Map<string, TxMoves> {
  const bucketOf = new Map(buckets.map((b) => [b.key, b]));
  const out = new Map<string, TxMoves>();
  for (const e of events)
    for (const l of e.legs) {
      const b = bucketOf.get(l.bucket);
      if (!b || b.side !== side || l.accrual || !l.symbol || l.amount == null || !(Math.abs(l.amount) > DUST)) continue;
      const key = l.address ?? l.symbol;
      const at = out.get(key) ?? {
        lines: [],
        empty: { symbol: l.symbol, amount: 0, before: 0, price: null },
        both: false,
      };
      out.set(key, at);
      if (at.empty.price == null && l.price != null)
        at.empty = { ...at.empty, price: l.price, block: l.block, priceNote: l.priceNote };
      const amount = b.dir === "out" ? -l.amount : l.amount;
      const line = at.lines.find((x) => x.bucket === l.bucket);
      if (line) {
        line.amount += amount;
        line.legs.push({ ...l, amount });
        if (!line.ids.includes(e.id)) line.ids.push(e.id);
      } else
        at.lines.push({
          bucket: l.bucket,
          word: b.event ?? b.label,
          amount,
          ids: [e.id],
          legs: [{ ...l, amount }],
        });
    }
  for (const m of out.values()) m.both = m.lines.some((l) => l.amount > 0) && m.lines.some((l) => l.amount < 0);
  return out;
}

/** The row's `move` where the asset has one row: its line's word where one line
 *  moved it, else the row's. */
export const moveOf = (m: TxMoves | undefined, eventId: string, word: string, amount: number): SheetRow["move"] => ({
  word: m?.lines.length === 1 ? m.lines[0].word : word,
  amount,
  own: m?.lines.some((l) => l.ids.includes(eventId)) ?? false,
});

/** The balances the transaction changed on a side. */
export const movedBalances = (
  state: { balances: Record<FlowSide, AssetBalance[]>; moved: Record<FlowSide, boolean> },
  side: FlowSide,
): AssetBalance[] =>
  state.moved[side]
    ? state.balances[side].filter((b) => Math.abs(b.amount - b.before) > Math.max(DUST, Math.abs(b.before) * 1e-12))
    : [];

/** The assets a side draws rows for: those whose balance the transaction
 *  changed, and those it moved both ways, whatever the net. */
export const actedOn = (
  balances: readonly AssetBalance[],
  moved: readonly AssetBalance[],
  moves: ReadonlyMap<string, TxMoves>,
): AssetBalance[] => [
  ...balances.filter((b) => moved.includes(b) || moves.get(b.symbol)?.both),
  ...[...moves].filter(([s, m]) => m.both && !balances.some((b) => b.symbol === s)).map(([, t]) => t.empty),
];
