// Live Polaris reads — the chain detail reader for one CDP and the market
// board for both markets. SERVER-ONLY: imported by the two
// /api/chain/polaris/* route handlers, the markets page, the CDP and wallet
// share-image routes — never by anything a client component reaches.
//
// The ABI slice below is taken from the scoping fixture; every getter was
// probed against the live Sepolia contracts on 2026-09-05 before this file
// was written (block 11,638,962):
//
//   • cdpManager: getCDP, getCDPEntireDebt/Coll, the five pending-leg
//     getters, getICR, getInterestRate + primaryRate + secondaryRate,
//     isDefensiveMode, getReserveToDebtRatio, MCR, DEFENSIVE_MODE_MCR,
//     getTotalColl, getTotalDebt, stabilityPool, priceFeed.
//   • cdpNft.ownerOf — reverts (0x7e273289, ERC721NonexistentToken) once the
//     NFT is burned, which is what a closed or liquidated CDP looks like at
//     head; read with allowFailure and answered as null.
//   • priceFeed.previewPrice() — pETH in the debt unit, the VIEW twin of the
//     nonpayable getPrice(); previewReservePriceInDebt() — ETH in the debt
//     unit. ⚠️ The plan's `getPrice(uint256)` is the BONDING CURVE's function
//     (price at a supply), not the feed's, and `medianiser()` exists on the
//     USDp feed only — the GOLDp feed is a different contract that answers the
//     two preview getters but names neither medianiser. So the medianisers are
//     read at their catalog addresses directly.
//   • medianiser.previewExternalPrice() — the VIEW twin of getExternalPrice();
//     ETH/USD on one, XAU/USD on the other, 1e18. On each also askOracle()
//     and oracles(0..2) (probed 2026-11-30: XAU/USD has no live slot, so it
//     answers lastGoodPrice, which has no getter; ETH/USD has one).
//   • bondingCurve.currentPrice() — pETH in ETH, 1e18.
//   • stabilityPool.P() and getTotalStableTokenDeposits().
//
// Identity, checked by the probe: previewPrice = currentPrice × reserve price
// in debt (USDp 2.0825 × 2453.17 = 5108.77 ✓; GOLDp 2.0825 × 0.5495 = 1.1444 ✓,
// where 0.5495 = ETH/USD ÷ XAU/USD).

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { chainClient } from "./rpc";
import { POLARIS_CHAIN_ID, POLARIS_MARKETS, type PolarisMarket } from "@/lib/polaris/asset-catalog";
import type { PolarisChainResponse, PolarisPriceLegs } from "@/lib/api/fetch-polaris-position";
import { chainOk, n18, polarisCdpRead, polarisPriceRead, type ChainResult } from "@/lib/polaris/cdp-chain-read";
import { MEDIANISER_STATE_CALLS } from "@/lib/polaris/medianiser-state";
import { BOARD_FNS, polarisBoardCalls, polarisPositionCalls } from "./polaris-calls";

const raw = (v: bigint): string => v.toString();

function stub(market: PolarisMarket, cdpId: string): PolarisChainResponse {
  return {
    market,
    cdpId,
    blockNumber: 0,
    blockTimestamp: 0,
    owner: null,
    isOpen: false,
    recordedColl: 0,
    recordedCollRaw: "0",
    recordedDebt: 0,
    recordedDebtRaw: "0",
    entireColl: 0,
    entireCollRaw: "0",
    entireDebt: 0,
    entireDebtRaw: "0",
    accruedInterest: 0,
    accruedInterestRaw: "0",
    accruedStables: 0,
    accruedStablesRaw: "0",
    bcTokenGain: 0,
    bcTokenGainRaw: "0",
    mintRedeemCollChange: 0,
    mintRedeemCollChangeRaw: "0",
    mintRedeemDebtChange: 0,
    mintRedeemDebtChangeRaw: "0",
    icr: null,
    icrRaw: null,
    gasCompDeposit: 0,
    lastTouchTime: 0,
    interestRate: null,
    primaryRate: null,
    secondaryRate: null,
    defensiveMode: null,
    reserveToDebtRatio: null,
    mcr: null,
    defensiveMcr: null,
    price: null,
    chainStale: true,
  };
}

const slice4 = (res: ChainResult[], at: number) => res.slice(at, at + MEDIANISER_STATE_CALLS);

/**
 * Read one CDP live at head. Returns a `chainStale` stub on RPC failure so the
 * page states that rather than rendering an empty position.
 */
export async function loadPolarisPositionFromChain(
  d: PolarisDeployment,
  market: PolarisMarket,
  cdpId: string,
): Promise<PolarisChainResponse> {
  const id = BigInt(cdpId);
  try {
    const client = chainClient(POLARIS_CHAIN_ID);
    // The head block itself, not just its number: its timestamp is what a live
    // market note states its elapsed time from. Every getter is then read AT
    // that block, so the debt, its pending legs, the ratio and the price the
    // page states are one block's figures and add up (the pending legs move
    // every block; two blocks' reads do not).
    const head = await client.getBlock();
    const calls = polarisPositionCalls(d, market, id);
    const res = (await client.multicall({
      allowFailure: true,
      blockNumber: head.number,
      contracts: calls.contracts,
    })) as ChainResult[];

    return polarisCdpRead(market, cdpId, head, res, calls) ?? stub(market, cdpId);
  } catch {
    return stub(market, cdpId);
  }
}

// ── The market board ─────────────────────────────────────────────────────────

export interface PolarisMarketChainState {
  market: PolarisMarket;
  totalColl: number;
  totalCollRaw: string;
  totalDebt: number;
  totalDebtRaw: string;
  interestRate: number;
  primaryRate: number;
  secondaryRate: number;
  defensiveMode: boolean;
  reserveToDebtRatio: number;
  mcr: number;
  defensiveMcr: number;
  /** stabilityPool.getTotalStableTokenDeposits() */
  spDeposits: number;
  spDepositsRaw: string;
  /** stabilityPool.P() — the pool's running product, 1e36 at deploy. */
  spP: string;
  price: PolarisPriceLegs;
}

export interface PolarisMarketsChainResponse {
  blockNumber: number;
  markets: PolarisMarketChainState[];
  chainStale: boolean;
}

// ── The board memo ───────────────────────────────────────────────────────────
// The board read takes no argument — it is the same read for every caller —
// and five callers make it: the markets page, /api/chain/polaris/markets, the
// CDP share-image route, the wallet share-image route, and the listing's board
// side-fetch through that JSON route. The share routes render on demand from a
// free parameter, so before this memo a burst of N distinct share URLs on one
// instance cost N Sepolia multicalls with nothing in front of them (Alchemy
// carries no per-caller limit of its own). One minute is the TTL: the card and
// the listing already sit behind a 5-minute edge cache and carry an "as of"
// line, and the markets page names the block it read at, so a read up to a
// minute old stays legible. `blockNumber` in the response is the block the
// memoised read happened at — it is not re-stamped on a memo hit.
//
// What is memoised is the PROMISE, not the settled value, so N concurrent
// misses on a cold instance share one in-flight read rather than only N
// sequential ones. The slot is dropped when the read settles to the
// `chainStale` stub or rejects: a failure must not outlive the failure (the
// rule lib/api/proxy-cache.ts states for CHAIN_MARKET_CACHE_CONTROL).
const BOARD_TTL_MS = 60_000;

const boardSlots = new Map<string, { at: number; promise: Promise<PolarisMarketsChainResponse> }>();

/** Both markets' own state at one head block, one multicall, memoised for
 *  BOARD_TTL_MS (see above). `now` is injectable so a probe can drive the
 *  clock; callers leave it alone. A `chainStale` stub on failure — the page
 *  says so rather than showing an empty board — and a stub is never memoised. */
export function loadPolarisMarketsFromChain(
  d: PolarisDeployment,
  now: number = Date.now(),
): Promise<PolarisMarketsChainResponse> {
  const held = boardSlots.get(d.apiId);
  if (held && now - held.at < BOARD_TTL_MS) return held.promise;
  const slot = { at: now, promise: readPolarisBoard(d) };
  boardSlots.set(d.apiId, slot);
  const drop = () => {
    if (boardSlots.get(d.apiId) === slot) boardSlots.delete(d.apiId);
  };
  slot.promise.then((res) => {
    if (res.chainStale) drop();
  }, drop);
  return slot.promise;
}

const staleBoard = (): PolarisMarketsChainResponse => ({ blockNumber: 0, markets: [], chainStale: true });

async function readPolarisBoard(d: PolarisDeployment): Promise<PolarisMarketsChainResponse> {
  try {
    const client = chainClient(POLARIS_CHAIN_ID);
    const { contracts, layout } = polarisBoardCalls(d);
    const [blockNumber, res] = await Promise.all([
      client.getBlockNumber().then(Number),
      client.multicall({ allowFailure: true, contracts }) as Promise<ChainResult[]>,
    ]);
    // Each figure the board shows comes from one of a market's first calls: its
    // getters, its pool's two reads and its price calls (XAU/USD on GOLDp only).
    // Any of them failing, for no code at the address or another reason, makes
    // the whole board stale: the simpler and safer rule than a per-figure gap.
    // The medianiser state reads are left out; a failure there decodes to an
    // unknown state.
    const shown = (market: PolarisMarket) => BOARD_FNS.length + 2 + (market === "goldp" ? 5 : 4);
    if (
      POLARIS_MARKETS.some((market, i) =>
        res.slice(layout.starts[i], layout.starts[i] + shown(market)).some((r) => chainOk(r) == null),
      )
    )
      return staleBoard();
    const markets = POLARIS_MARKETS.map((market, i) => {
      const at = (j: number) => res[layout.starts[i] + j];
      // Every call read here answered: the check above.
      const figure = (r: ChainResult) => r.result as bigint;
      const b = BOARD_FNS.length;
      const totalColl = figure(at(b - 2));
      const totalDebt = figure(at(b - 1));
      const spDeposits = figure(at(b));
      const spP = figure(at(b + 1));
      const p = b + 2;
      return {
        market,
        totalColl: n18(totalColl),
        totalCollRaw: raw(totalColl),
        totalDebt: n18(totalDebt),
        totalDebtRaw: raw(totalDebt),
        interestRate: n18(figure(at(0))),
        primaryRate: n18(figure(at(1))),
        secondaryRate: n18(figure(at(2))),
        defensiveMode: at(3).result as boolean,
        reserveToDebtRatio: n18(figure(at(4))),
        mcr: n18(figure(at(5))),
        defensiveMcr: n18(figure(at(6))),
        spDeposits: n18(spDeposits),
        spDepositsRaw: raw(spDeposits),
        spP: raw(spP),
        price: polarisPriceRead(
          market,
          [0, 1, 2, 3, 4].map((i) => at(p + i)),
          slice4(res, layout.eth),
          slice4(res, layout.xau),
        ) as PolarisPriceLegs,
      };
    });
    return { blockNumber, markets, chainStale: false };
  } catch {
    return staleBoard();
  }
}
