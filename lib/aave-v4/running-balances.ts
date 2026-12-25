// Each reserve's balance as a position's events move it, a token on two hubs
// kept as two. Where the event states its balances with the interest in them
// (`balanceBasis: "chain"`: the shares its events moved, added up, at the hub's
// state at the block) the balance is the stated one.
// Without them it is the sum of the amounts moved, which leaves the interest
// out: exact on a draw from nothing, and otherwise unsettled until an event
// states the balance again. No sum goes below zero.

import { TRACE } from "@/lib/aave-v4/hub-rows";
import type { AaveV4SnapshotItem } from "@/lib/shared/types/event-shape";
import type { AaveV4Context } from "@/lib/shared/types/protocols/aave-v4";

export type BalanceSide = "supply" | "debt";

export interface RunningReserve {
  symbol: string;
  hub?: string;
  id?: number;
  amount: number;
  /** False where the interest since the last known balance was not stated. */
  settled: boolean;
}

interface Move {
  side: BalanceSide;
  symbol: string;
  hub?: string;
  id?: number;
  /** The amount in, or out where negative. */
  delta: number;
  before?: string;
  after?: string;
}

function movesOf(ctx: AaveV4Context): Move[] {
  const num = (s: string | undefined) => parseFloat(s ?? "0") || 0;
  const own = { symbol: ctx.reserveSymbol ?? "?", hub: ctx.hub, id: ctx.reserveId };
  const supply = { ...own, side: "supply" as const, before: ctx.supplyBefore, after: ctx.supplyAfter };
  const debt = { ...own, side: "debt" as const, before: ctx.debtBefore, after: ctx.debtAfter };
  switch (ctx.eventType) {
    case "supply":
      return [{ ...supply, delta: num(ctx.amount) }];
    case "withdraw":
      return [{ ...supply, delta: -num(ctx.amount) }];
    case "borrow":
      return [{ ...debt, delta: num(ctx.amount) }];
    case "repay":
      return [{ ...debt, delta: -num(ctx.amount) }];
    case "liquidation": {
      const seized = num(ctx.liquidatedCollateralAmount);
      return [
        { ...debt, delta: -num(ctx.debtToCover) },
        // Its hub is the debt's; the collateral's reserve goes by its id.
        ...(seized > 0
          ? [
              {
                ...supply,
                symbol: ctx.collateralSymbol ?? own.symbol,
                hub: undefined,
                id: ctx.collateralReserveId,
                delta: -seized,
              },
            ]
          : []),
      ];
    }
    default:
      return [];
  }
}

export class RunningBalances {
  readonly supply: RunningReserve[] = [];
  readonly debt: RunningReserve[] = [];

  /** The reserve a move is on, new where none is. One that names neither its
   *  id nor its hub, with the token on two, leaves both unsettled. */
  private reserveOf(m: Pick<Move, "side" | "symbol" | "hub" | "id">): RunningReserve {
    const like = this[m.side].filter(
      (r) =>
        r.symbol === m.symbol &&
        (r.id != null && m.id != null ? r.id === m.id : r.hub == null || m.hub == null || r.hub === m.hub),
    );
    if (like.length > 1) for (const r of like) r.settled = false;
    const [found] = like;
    if (found) {
      found.id ??= m.id;
      found.hub ??= m.hub;
      return found;
    }
    const made = { symbol: m.symbol, hub: m.hub, id: m.id, amount: 0, settled: true };
    this[m.side].push(made);
    return made;
  }

  /** The balances held through the event's block, from its snapshot: the
   *  reserves it did not move, with the interest to that block. */
  private grow(side: BalanceSide, rows: readonly AaveV4SnapshotItem[] | undefined, moved: ReadonlySet<RunningReserve>) {
    for (const r of this[side]) {
      if (moved.has(r)) continue;
      const alone = this[side].filter((x) => x.symbol === r.symbol).length === 1;
      const like = (rows ?? []).filter((x) => x.symbol === r.symbol);
      const row = like.find((x) => x.hub != null && x.hub === r.hub) ?? (alone && like.length === 1 ? like[0] : null);
      if (!row || (row.hub != null && r.hub != null && row.hub !== r.hub)) continue;
      r.amount = Number(row.amount);
      r.settled = true;
    }
  }

  /** Move the balances by one event. `at` is called at each instant the
   *  balances can be read: just before the event where it states them (`before`),
   *  and once it has run. `alone`: no other event stands in its block, so its
   *  snapshot holds the other reserves as they stood through it. */
  apply(ctx: AaveV4Context, alone: boolean, at: (before?: true) => void): void {
    const moves = movesOf(ctx).map((m) => ({ m, r: this.reserveOf(m) }));
    if (moves.length === 0) return at();
    const known = (x: string | undefined) => Number.isFinite(parseFloat(x ?? ""));
    if (ctx.balanceBasis === "chain" && moves.every(({ m }) => known(m.after))) {
      if (alone) {
        const moved = new Set(moves.map((x) => x.r));
        this.grow("supply", ctx.allSupplies, moved);
        this.grow("debt", ctx.allDebts, moved);
      }
      if (moves.every(({ m }) => known(m.before))) {
        for (const { m, r } of moves) Object.assign(r, { amount: Number(m.before), settled: true });
        at(true);
      }
      for (const { m, r } of moves) Object.assign(r, { amount: Number(m.after), settled: true });
      return at();
    }
    for (const { m, r } of moves) {
      if (m.delta === 0) continue;
      r.settled = r.settled && r.amount <= TRACE && m.delta > 0;
      r.amount = Math.max(0, r.amount + m.delta);
    }
    at();
  }
}
