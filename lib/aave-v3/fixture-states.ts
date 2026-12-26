// The position state around each event of a page fixture, worked from the
// fixture's events and its days' prices, in the shape the read answers
// (position-state.ts). Pure.

import type { AaveV3FlowSeries } from "@/lib/api/fetch-aave-v3-flow-series";
import type { AaveV3PositionChainResponse } from "@/lib/api/fetch-aave-v3-position";
import type { AaveV3AccountSide, AaveV3PositionState } from "@/lib/aave-v3/position-state";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

type When = "before" | "after";
const RAY = `1${"0".repeat(27)}`;

type Held = Record<"supply" | "debt", ReadonlyMap<string, bigint>>;
/** The reserves the account has held, with their settings. */
type Reserves = readonly Pick<
  AaveV3PositionChainResponse["reserves"][number],
  "address" | "symbol" | "decimals" | "isCollateral" | "lt"
>[];
type Market = Pick<AaveV3PositionState, "wallet" | "market" | "marketKey">;

/** By transaction, less those in `unread`, whose reads fail. */
export function fixtureStates(
  events: readonly BaseActivityEvent[],
  chain: AaveV3PositionChainResponse,
  flows: AaveV3FlowSeries,
  unread: readonly string[],
): Record<string, AaveV3PositionState> {
  const out: Record<string, AaveV3PositionState> = {};
  const market = { wallet: chain.wallet, market: "Prime", marketKey: "prime" };
  const held = { supply: new Map<string, bigint>(), debt: new Map<string, bigint>() };
  for (const e of [...events].sort((a, b) => a.blockNumber - b.blockNumber)) {
    const d = (e.context as { data: { eventType: string; reserve?: string; raw?: { amount?: string } } }).data;
    const side = d.eventType === "supply" || d.eventType === "withdraw" ? "supply" : "debt";
    const reserve = (d.reserve ?? "").toLowerCase();
    const moved = BigInt(d.raw?.amount ?? "0");
    const was = held[side].get(reserve) ?? BigInt(0);
    const now = d.eventType === "supply" || d.eventType === "borrow" ? was + moved : was - moved;
    const before = { ...held, [side]: new Map(held[side]) };
    held[side].set(reserve, now);
    if (!unread.includes(e.txHash)) out[e.txHash] = stateAround(e, before, held, chain.reserves, flows, market);
  }
  return out;
}

/** The state around one event, from what the account held either side of it. */
export function stateAround(
  e: BaseActivityEvent,
  was: Held,
  now: Held,
  held: Reserves,
  flows: Pick<AaveV3FlowSeries, "prices">,
  market: Market,
): AaveV3PositionState {
  const day = Math.floor(e.timestamp / 86_400);
  const leg = (of: "supply" | "debt", address: string) => {
    const after = (now[of].get(address) ?? BigInt(0)).toString();
    const before = (was[of].get(address) ?? BigInt(0)).toString();
    const read = { rduBlock: e.blockNumber - 1, rduTxHash: e.txHash, rduTimestamp: e.timestamp - 12, rate: "0" };
    return { before, after, scaledBefore: before, scaledAfter: after, index: RAY, ...read };
  };
  const reserves = held
    .map((r) => {
      const address = r.address.toLowerCase();
      const price = flows.prices[address]?.obs.findLast(([at]) => at <= day)?.[1] ?? 0;
      return {
        reserve: address,
        symbol: r.symbol,
        decimals: r.decimals,
        supply: leg("supply", address),
        debt: leg("debt", address),
        collateral: { before: r.isCollateral, after: r.isCollateral },
        priceBase: String(Math.round(price * 1e8)),
        ltvBps: Math.round((r.lt ?? 0) * 10_000) - 300,
        liquidationThresholdBps: Math.round((r.lt ?? 0) * 10_000),
        inEmode: false,
      };
    })
    .filter((r) => [r.supply, r.debt].some((l) => l.before !== "0" || l.after !== "0"));
  const account = (when: When): AaveV3AccountSide => {
    let [coll, debt, ltv, lt] = [BigInt(0), BigInt(0), BigInt(0), BigInt(0)];
    for (const r of reserves) {
      const base = (raw: string) => (BigInt(raw) * BigInt(r.priceBase)) / BigInt(10) ** BigInt(r.decimals);
      const c = base(r.supply[when]);
      coll += c;
      ltv += c * BigInt(r.ltvBps);
      lt += c * BigInt(r.liquidationThresholdBps);
      debt += base(r.debt[when]);
    }
    const over = (sum: bigint) => (coll > BigInt(0) ? Number(sum / coll) : 0);
    return {
      totalCollateralBase: coll.toString(),
      totalDebtBase: debt.toString(),
      ltvBps: over(ltv),
      liquidationThresholdBps: over(lt),
      healthFactor: debt > BigInt(0) ? ((lt * BigInt(10) ** BigInt(14)) / debt).toString() : null,
    };
  };
  return {
    ...market,
    block: e.blockNumber,
    txHash: e.txHash,
    txIndex: 1,
    blockTimestamp: e.timestamp,
    complete: true,
    reserves,
    emode: { before: 0, after: 0, categories: {} },
    account: { before: account("before"), after: account("after") },
    sources: {
      balances: "scaled-deltas",
      settings: "pool-events",
      market: "chain-read-at-block",
      marketReadBlock: e.blockNumber,
      poolRevision: null,
    },
    notes: [],
  };
}
