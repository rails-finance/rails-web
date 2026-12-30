// A side's totals around an event's transaction where the page replays the
// account's rows (Compound V2, Moonwell, Dolomite): the event's Figures and the
// Chart tab after it state the same cells.

import { SIDE_WORTH_WHEN, sideWorthNote } from "@/lib/shared/event-notes";
import type { AssetBalance } from "@/lib/shared/flow-focus";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import { balanceAt } from "@/lib/shared/market-balances";
import { grownNote, sideTotals } from "@/lib/shared/sheet-usd-rows";
import { actedOn, movedBalances, type TxMoves } from "@/lib/shared/tx-lines";

export const REPLAY_VIA = "the page's replay of the account's rows · each market's amount × its price at its block";

/** The account around an event's transaction, by side. */
export interface ReplayState {
  balances: Record<FlowSide, AssetBalance[]>;
  moved: Record<FlowSide, boolean>;
}

/** What a total's receipt says of its amounts and where they come from. */
export const replayNotes = (side: FlowSide) => (at: string) => ({
  amountNote: `the market's ${side === "collateral" ? "supply" : "debt"} ${at}`,
  grownNote: grownNote(side),
  words: sideWorthNote(side === "collateral" ? "supply" : "debt", SIDE_WORTH_WHEN[at], "transaction"),
  via: REPLAY_VIA,
});

/** `acted`: the assets the side draws rows for. */
export function replayTotals(side: FlowSide, state: ReplayState, moves: ReadonlyMap<string, TxMoves>) {
  const balances = state.balances[side];
  const acted = actedOn(balances, movedBalances(state, side), moves);
  const at = (pick: (b: { amount: number; before: number }) => number) => balances.map((b) => balanceAt(b, pick));
  return {
    acted,
    ...sideTotals(
      side,
      { before: at((b) => b.before), after: at((b) => b.amount) },
      acted.map((b) => b.symbol),
      replayNotes(side),
    ),
  };
}
