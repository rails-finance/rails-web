// A CDP's head read, assembled from one multicall's results.
// Pure: scripts/test/polaris-cdp-chain-read.test.mjs loads it.
//
// RULE: a failed call never becomes a zero.
//  - The CDP's own figures are one sum (recorded, each unrecorded leg, the
//    whole), so on an open CDP any of them failing makes the read stale. A
//    closed CDP holds nothing, and its record alone is needed.
//  - The market's rates, mode, ratios and prices stand alone: each is null
//    where its call failed. Without the feed's price there is no `price`.
//  - ownerOf reverts once a CDP is closed or liquidated; it is null then too.
import type { PolarisChainResponse, PolarisPriceRead } from "@/lib/api/fetch-polaris-position";
import type { PolarisMarket } from "@/lib/polaris/asset-catalog";
import { decodeMedianiserState, MEDIANISER_STATE_CALLS } from "@/lib/polaris/medianiser-state";

export type ChainResult = { status: string; result?: unknown };

export const chainOk = <T>(r: ChainResult | undefined): T | null =>
  r?.status === "success" && r.result != null ? (r.result as T) : null;

const E18 = 1e18;
export const n18 = (v: bigint): number => Number(v) / E18;
const n18OrNull = (v: bigint | null): number | null => (v == null ? null : n18(v));

/** getICR answers 0 for a closed CDP and the uint256 maximum when the entire
 *  debt is zero or below; both are "no ratio", never a figure. Any other
 *  answer is the ratio, however large: the page states a ratio over its
 *  ceiling in words (lib/polaris/ratio-format.ts) rather than dropping it. */
function icrOf(v: bigint | null): number | null {
  if (v == null || v === BigInt(0)) return null;
  const f = n18(v);
  return Number.isFinite(f) && f < 1e30 ? f : null;
}

/** The price legs from the market's price calls, in the order `priceCalls`
 *  (lib/sources/chain/polaris-calls.ts) sends them, and each medianiser's
 *  state reads. Null when the feed's price failed. */
export function polarisPriceRead(
  market: PolarisMarket,
  res: (ChainResult | undefined)[],
  ethState: ChainResult[],
  xauState: ChainResult[] | null,
): PolarisPriceRead | null {
  const pethInDebt = chainOk<bigint>(res[0]);
  if (pethInDebt == null) return null;
  const curve = chainOk<bigint>(res[2]);
  const ethUsd = chainOk<bigint>(res[3]);
  return {
    pethInDebt: n18(pethInDebt),
    pethInDebtRaw: pethInDebt.toString(),
    ethInDebt: n18OrNull(chainOk<bigint>(res[1])),
    curve: n18OrNull(curve),
    curveRaw: curve?.toString() ?? null,
    ethUsd: n18OrNull(ethUsd),
    ethUsdRaw: ethUsd?.toString() ?? null,
    xauUsd: market === "goldp" ? n18OrNull(chainOk<bigint>(res[4])) : null,
    ethState: decodeMedianiserState(ethState),
    xauState: market === "goldp" && xauState ? decodeMedianiserState(xauState) : null,
    pethUsd: curve != null && ethUsd != null ? n18(curve) * n18(ethUsd) : null,
  };
}

interface CdpStruct {
  coll: bigint;
  debt: bigint;
  gasCompDeposit: bigint;
  lastTouchTime: number | bigint;
  isOpen: boolean;
}

/** Where each group of calls sits in the multicall (`polarisPositionCalls`). */
export interface PolarisPositionLayout {
  /** The first market getter: the rates, the mode, the ratios, then ownerOf. */
  market: number;
  price: number;
  state: { eth: number; xau: number | null };
}

/** The whole read, or null when it is stale. */
export function polarisCdpRead(
  market: PolarisMarket,
  cdpId: string,
  head: { number: bigint; timestamp: bigint },
  res: ChainResult[],
  layout: PolarisPositionLayout,
): PolarisChainResponse | null {
  const cdp = chainOk<CdpStruct>(res[0]);
  if (cdp == null) return null;
  const own = Array.from({ length: 7 }, (_, i) => chainOk<bigint>(res[1 + i]));
  if (cdp.isOpen && own.some((v) => v == null)) return null;
  const [entireDebt, entireColl, accruedInterest, accruedStables, bcTokenGain, mrColl, mrDebt] = own.map(
    (v) => v ?? BigInt(0),
  );
  const icr = chainOk<bigint>(res[8]);
  const m = layout.market;
  const figure = (i: number) => n18OrNull(chainOk<bigint>(res[m + i]));
  const state = (at: number) => res.slice(at, at + MEDIANISER_STATE_CALLS);
  return {
    market,
    cdpId,
    blockNumber: Number(head.number),
    blockTimestamp: Number(head.timestamp),
    owner: chainOk<string>(res[m + 7])?.toLowerCase() ?? null,
    isOpen: cdp.isOpen,
    recordedColl: n18(cdp.coll),
    recordedCollRaw: cdp.coll.toString(),
    recordedDebt: n18(cdp.debt),
    recordedDebtRaw: cdp.debt.toString(),
    entireColl: n18(entireColl),
    entireCollRaw: entireColl.toString(),
    entireDebt: n18(entireDebt),
    entireDebtRaw: entireDebt.toString(),
    accruedInterest: n18(accruedInterest),
    accruedInterestRaw: accruedInterest.toString(),
    accruedStables: n18(accruedStables),
    accruedStablesRaw: accruedStables.toString(),
    bcTokenGain: n18(bcTokenGain),
    bcTokenGainRaw: bcTokenGain.toString(),
    mintRedeemCollChange: n18(mrColl),
    mintRedeemCollChangeRaw: mrColl.toString(),
    mintRedeemDebtChange: n18(mrDebt),
    mintRedeemDebtChangeRaw: mrDebt.toString(),
    icr: icrOf(icr),
    icrRaw: icr?.toString() ?? null,
    gasCompDeposit: n18(cdp.gasCompDeposit),
    lastTouchTime: Number(cdp.lastTouchTime),
    interestRate: figure(0),
    primaryRate: figure(1),
    secondaryRate: figure(2),
    defensiveMode: chainOk<boolean>(res[m + 3]),
    reserveToDebtRatio: figure(4),
    mcr: figure(5),
    defensiveMcr: figure(6),
    price: polarisPriceRead(
      market,
      res.slice(layout.price, layout.price + 5),
      state(layout.state.eth),
      layout.state.xau != null ? state(layout.state.xau) : null,
    ),
    chainStale: false,
  };
}
