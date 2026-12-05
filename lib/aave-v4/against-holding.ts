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
 *  reserve the events or the head name agrees. False where an event that
 *  moved shares states none, a head row carries no shares (an api from
 *  before the fields), or a symbol the events name cannot be told apart
 *  between two of the head's reserves. */
export function aaveV4SharesMatch(
  events: readonly BaseActivityEvent[],
  head: readonly Pick<AaveV4SpokeChainReserve, "symbol" | "hub" | "suppliedSharesRaw" | "drawnSharesRaw">[],
): boolean {
  const lastSupply = new Map<string, string>();
  const lastDrawn = new Map<string, string>();
  const bySymbol = new Map<string, typeof head>();
  for (const r of head) bySymbol.set(r.symbol, [...(bySymbol.get(r.symbol) ?? []), r]);
  // The head's row for an event's reserve: by symbol, then hub where two
  // reserves share a symbol; "none" where the head holds none of it.
  const keyOf = (symbol: string | undefined, hub: string | undefined): string | null => {
    if (!symbol) return null;
    const rows = bySymbol.get(symbol) ?? [];
    if (rows.length <= 1) return symbol;
    const m = rows.filter((r) => r.hub != null && r.hub === hub);
    return m.length === 1 ? `${symbol}|${hub}` : null;
  };
  for (const e of [...events].sort(compareEventsInOrder)) {
    if (!isAaveV4Event(e)) continue;
    const c = e.context.data;
    if (c.eventType === "collateral_toggle") continue;
    const raw = c.raw;
    const liq = c.eventType === "liquidation";
    const supplyKey = keyOf(liq ? c.collateralSymbol : c.reserveSymbol, liq ? undefined : c.hub);
    const debtKey = keyOf(c.reserveSymbol, c.hub);
    const movesSupply = liq || c.eventType === "supply" || c.eventType === "withdraw";
    const movesDebt = liq || c.eventType === "borrow" || c.eventType === "repay";
    if (movesSupply) {
      if (supplyKey == null || raw?.supplySharesAfter == null) return false;
      lastSupply.set(supplyKey, raw.supplySharesAfter);
    }
    if (movesDebt) {
      if (debtKey == null || raw?.drawnSharesAfter == null) return false;
      lastDrawn.set(debtKey, raw.drawnSharesAfter);
    }
  }
  const headKey = (r: (typeof head)[number]) =>
    (bySymbol.get(r.symbol)?.length ?? 0) > 1 ? `${r.symbol}|${r.hub}` : r.symbol;
  const headSupply = new Map<string, string>();
  const headDrawn = new Map<string, string>();
  for (const r of head) {
    if (r.suppliedSharesRaw == null || r.drawnSharesRaw == null) return false;
    headSupply.set(headKey(r), r.suppliedSharesRaw);
    headDrawn.set(headKey(r), r.drawnSharesRaw);
  }
  // A reserve the head leaves out holds no shares.
  const same = (events: Map<string, string>, chain: Map<string, string>) => {
    for (const k of new Set([...events.keys(), ...chain.keys()]))
      if (BigInt(events.get(k) ?? "0") !== BigInt(chain.get(k) ?? "0")) return false;
    return true;
  };
  return same(lastSupply, headSupply) && same(lastDrawn, headDrawn);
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
