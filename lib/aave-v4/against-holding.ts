// Aave V4 → the "Against holding" line (lib/shared/against-holding.ts): a
// spoke position's flows from its reserves' lifetime sums, its balances now
// from the chain read, each token at the oracle's price now.
//
// The balances are the chain's at its head and the flows the index's, so a
// move the index has not caught up with would count as a gain or a loss. The
// spoke keeps each position's shares per reserve, and every event that moves
// them states them after it (the raw supplySharesAfter and drawnSharesAfter).
// Interest grows a balance through the hub's index and leaves the shares as
// they are, so the head's shares equal the last event's exactly while the
// index holds every event. The figure stands only where they do, for every
// reserve. Drawn shares are compared: the premium sits outside them.
//
// Supplied and repaid are the owner's tokens in; withdrawn and borrowed the
// owner's tokens out. A liquidation is the liquidator's act: the collateral
// it seized and the debt it repaid are another party's flows, and reach the
// result only through what the position holds and owes now.

import type { ReserveStats } from "@/lib/aave-v4/spoke-cards";
import { aaveV4PriceNote, type AaveV4PriceSource } from "@/lib/aave-v4/price-notes";
import type { AaveV4SpokeChainReserve } from "@/lib/api/fetch-aave-v4-spoke-position";
import { isAaveV4Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { compareEventsInOrder } from "@/lib/shared/event-order";
import {
  againstHolding,
  type AgainstHolding,
  type HoldingFlow,
  type HoldingNow,
  type HoldingPrice,
  type PricedAt,
} from "@/lib/shared/against-holding";

/** A balance under this is a rounding leftover: nothing to read. */
const DUST = 1e-9;

/** The head's shares per reserve against the last event's: true where every
 *  reserve the events or the head name agrees. Reserves are keyed by the
 *  spoke's reserve id, so one asset on two hubs is two reserves. False where
 *  an event that moved shares states none or names no reserve id, a head row
 *  carries no shares or no id (an api from before the fields), or the inputs
 *  do not parse. */
export function aaveV4SharesMatch(
  events: readonly BaseActivityEvent[],
  head: readonly Pick<AaveV4SpokeChainReserve, "reserveId" | "suppliedSharesRaw" | "drawnSharesRaw">[],
): boolean {
  try {
    const lastSupply = new Map<number, string>();
    const lastDrawn = new Map<number, string>();
    const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
    for (const e of [...events].sort(compareEventsInOrder)) {
      if (!isAaveV4Event(e)) continue;
      const c = e.context.data;
      if (c.eventType === "collateral_toggle") continue;
      const raw = c.raw;
      const liq = c.eventType === "liquidation";
      const movesSupply = liq || c.eventType === "supply" || c.eventType === "withdraw";
      const movesDebt = liq || c.eventType === "borrow" || c.eventType === "repay";
      if (movesSupply) {
        const id = liq ? c.collateralReserveId : c.reserveId;
        if (!isId(id) || raw?.supplySharesAfter == null) return false;
        lastSupply.set(id, raw.supplySharesAfter);
      }
      if (movesDebt) {
        if (!isId(c.reserveId) || raw?.drawnSharesAfter == null) return false;
        lastDrawn.set(c.reserveId, raw.drawnSharesAfter);
      }
    }
    const headSupply = new Map<number, string>();
    const headDrawn = new Map<number, string>();
    for (const r of head) {
      if (!isId(r.reserveId) || r.suppliedSharesRaw == null || r.drawnSharesRaw == null) return false;
      headSupply.set(r.reserveId, r.suppliedSharesRaw);
      headDrawn.set(r.reserveId, r.drawnSharesRaw);
    }
    // A reserve the head leaves out holds no shares.
    const same = (fromEvents: Map<number, string>, fromHead: Map<number, string>) => {
      for (const k of new Set([...fromEvents.keys(), ...fromHead.keys()]))
        if (BigInt(fromEvents.get(k) ?? "0") !== BigInt(fromHead.get(k) ?? "0")) return false;
      return true;
    };
    return same(lastSupply, headSupply) && same(lastDrawn, headDrawn);
  } catch {
    // A share figure that is not an integer: no line.
    return false;
  }
}

export function aaveV4AgainstHolding(o: {
  reserves: readonly ReserveStats[];
  /** USD per token now, by symbol; null where none. */
  priceOf: (symbol: string) => number | null;
  /** The read behind each price, by symbol. */
  sourceOf: (symbol: string) => AaveV4PriceSource | null;
  priceBlock: number | null;
  /** When the oracle read was taken (lib/shared/against-holding.ts). */
  pricedAt: PricedAt;
  /** The page holds the spoke's whole history. */
  historyComplete: boolean;
  /** The chain overlay answered (not stale) and its shares equal the last
   *  events' (`aaveV4SharesMatch`). */
  sharesMatch: boolean;
}): AgainstHolding | null {
  if (!o.historyComplete || !o.sharesMatch) return null;
  const flows: HoldingFlow[] = [];
  const now: HoldingNow[] = [];
  const prices: Record<string, HoldingPrice | null> = {};
  for (const r of o.reserves) {
    const add = (amount: number, dir: HoldingFlow["dir"], by: HoldingFlow["by"]) => {
      if (amount > 0) flows.push({ symbol: r.symbol, amount, dir, by });
    };
    add(r.supplied, "in", "owner");
    add(r.repaid, "in", "owner");
    add(r.withdrawn, "out", "owner");
    add(r.borrowed, "out", "owner");
    add(r.liquidatedCollateral, "out", "other");
    add(r.liquidatedDebt, "in", "other");
    // The balances now carry the interest: every reserve needs its chain read.
    if (r.currentSupplied == null || r.currentBorrowed == null) return null;
    if (r.currentSupplied > DUST) now.push({ symbol: r.symbol, amount: r.currentSupplied, side: "held" });
    if (r.currentBorrowed > DUST) now.push({ symbol: r.symbol, amount: r.currentBorrowed, side: "owed" });
    const p = o.priceOf(r.symbol);
    prices[r.symbol] =
      p == null ? null : { usd: p, note: aaveV4PriceNote(o.sourceOf(r.symbol), r.symbol, o.priceBlock) };
  }
  return againstHolding({ flows, now, prices, pricedAt: o.pricedAt, block: o.priceBlock, ownerChanged: false });
}
