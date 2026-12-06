// Lido Lend's chain reads: the head read of a position or of the market
// (lib/lido-lend/head.ts holds the arithmetic), and the oracle's price at one
// event's block.
//
// A head read is two calls. The first is one Multicall3 batch at the latest
// block: the head block's number and time, the core's market(id), the
// oracle's price(), and for a position the core's position(id, user) and the
// controller's positionOf(user) and collateralActivationConfig(). The second is
// the IRM's borrowRateView over the market slots, at that block. An event's
// price is one call: price() at the end of the block before the event's.
//
// Head answers are kept for HEAD_TTL_MS per (market, user), so a page's
// repeated asks (a remount, a second tab) cost one read; a past block's price
// never changes and is kept for the process's life.
// Outside production, LIDO_LEND_FIXTURES=1 answers from the fixtures and
// reads nothing.
//
// SERVER-ONLY.

import { getAddress, parseAbi } from "viem";
import { chainClient } from "./rpc";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { LIDO_LEND_CONTRACTS, type LidoLendMarket } from "@/lib/lido-lend/deployment";
import {
  lidoLendHead,
  oraclePriceOf,
  type LidoLendAtBlockResponse,
  type LidoLendHeadRaw,
  type LidoLendHeadResponse,
} from "@/lib/lido-lend/head";
import { lidoLendFixtures } from "@/lib/sources/api/lido-lend";
import { fixtureAtBlock, fixtureHeadRaw } from "@/lib/lido-lend/fixtures";

const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;

const CORE_ABI = parseAbi([
  "function market(bytes32 id) view returns (uint128 totalSupplyAssets, uint128 totalSupplyShares, uint128 totalBorrowAssets, uint128 totalBorrowShares, uint128 lastUpdate, uint128 fee)",
  "function position(bytes32 id, address user) view returns (uint256 supplyShares, uint128 borrowShares, uint128 collateral)",
]);
const ORACLE_ABI = parseAbi(["function price() view returns (uint256)"]);
const MULTICALL3_ABI = parseAbi([
  "function getBlockNumber() view returns (uint256)",
  "function getCurrentBlockTimestamp() view returns (uint256)",
]);
// lidofinance/lend-markets ILidoLendMarketController (positionOf) and
// ILidoLendMarketConfigurator (collateralActivationConfig).
const CONTROLLER_ABI = parseAbi([
  "struct BorrowerPosition { uint256 active; uint256 activating; uint256 dust; uint256 unlockTime; uint256 flagCount; bool banned; uint256 debtAssets; uint256 settlementLtv; bool isNextToSettle; uint256 personalSliceAssets; uint256 queueRootSliceAssets; }",
  "struct CollateralActivationConfig { uint40 minActivationDelay; uint40 maxActivationDelay; uint128 maxDelayInflow; uint128 minDepositAmount; uint40 activatingLockDuration; uint128 minActivationAmount; uint40 maxGuardiansQuorumDelay; uint40 delayPerStrike; uint40 delayPerSuspect; }",
  "function positionOf(address borrower) view returns (BorrowerPosition)",
  "function collateralActivationConfig() view returns (CollateralActivationConfig)",
]);
const IRM_ABI = parseAbi([
  "function borrowRateView((address loanToken, address collateralToken, address oracle, address irm, uint256 lltv) marketParams, (uint128 totalSupplyAssets, uint128 totalSupplyShares, uint128 totalBorrowAssets, uint128 totalBorrowShares, uint128 lastUpdate, uint128 fee) market) view returns (uint256)",
]);

/** How long a head answer is kept per (market, user). */
const HEAD_TTL_MS = 15_000;
const heads = new Map<string, { at: number; p: Promise<LidoLendHeadResponse> }>();
const prices = new Map<string, Promise<LidoLendAtBlockResponse>>();
/** The price answers kept: the oldest goes first past this many. */
const PRICES_KEPT = 500;
/** The highest head block this process has seen, and when it last asked. */
const lastHead = { block: 0, asked: 0 };
const noteHead = (n: number) => {
  if (n > lastHead.block) lastHead.block = n;
};

/** RPC calls this process has made for Lido Lend, for the development log. */
let calls = 0;
const counted = <T>(p: Promise<T>): Promise<T> => {
  calls++;
  if (process.env.NODE_ENV !== "production") console.log(`[lido-lend chain] call ${calls}`);
  return p;
};

type Answer =
  | { status: "success"; result: unknown; error?: undefined }
  | { status: "failure"; error: Error; result?: undefined };

async function readHead(m: LidoLendMarket, user: `0x${string}` | null): Promise<LidoLendHeadRaw> {
  const client = chainClient(MAINNET_CHAIN_ID);
  const id = m.id as `0x${string}`;
  const core = LIDO_LEND_CONTRACTS.core as `0x${string}`;
  const controller = m.controller as `0x${string}`;
  const base = [
    { address: MULTICALL3, abi: MULTICALL3_ABI, functionName: "getBlockNumber" },
    { address: MULTICALL3, abi: MULTICALL3_ABI, functionName: "getCurrentBlockTimestamp" },
    { address: core, abi: CORE_ABI, functionName: "market", args: [id] },
    { address: m.oracle.address as `0x${string}`, abi: ORACLE_ABI, functionName: "price" },
  ] as const;
  const extra = user
    ? ([
        { address: core, abi: CORE_ABI, functionName: "position", args: [id, user] },
        { address: controller, abi: CONTROLLER_ABI, functionName: "positionOf", args: [user] },
        { address: controller, abi: CONTROLLER_ABI, functionName: "collateralActivationConfig" },
      ] as const)
    : ([] as const);
  // One batch of differing calls: the results are read by position below.
  const res = (await counted(
    client.multicall({ allowFailure: true, contracts: [...base, ...extra] as never }),
  )) as unknown as Answer[];
  const ok = <T>(i: number): T => {
    const r = res[i];
    if (r.status !== "success") throw r.error;
    return r.result as T;
  };
  const blockNumber = ok<bigint>(0);
  noteHead(Number(blockNumber));
  const timestamp = ok<bigint>(1);
  const mkt = ok<readonly [bigint, bigint, bigint, bigint, bigint, bigint]>(2);
  const price = ok<bigint>(3);
  const [totalSupplyAssets, totalSupplyShares, totalBorrowAssets, totalBorrowShares, lastUpdate, fee] = mkt;
  const rate = await counted(
    client.readContract({
      address: m.irm as `0x${string}`,
      abi: IRM_ABI,
      functionName: "borrowRateView",
      args: [
        {
          loanToken: m.loan.address as `0x${string}`,
          collateralToken: m.collateral.address as `0x${string}`,
          oracle: m.oracle.address as `0x${string}`,
          irm: m.irm as `0x${string}`,
          lltv: BigInt(m.lltvRaw),
        },
        { totalSupplyAssets, totalSupplyShares, totalBorrowAssets, totalBorrowShares, lastUpdate, fee },
      ],
      blockNumber,
    }),
  );
  const raw: LidoLendHeadRaw = {
    blockNumber: Number(blockNumber),
    timestamp: Number(timestamp),
    market: mkt.map(String) as LidoLendHeadRaw["market"],
    price: price.toString(),
    ratePerSecond: rate.toString(),
  };
  if (!user) return raw;
  raw.position = ok<readonly [bigint, bigint, bigint]>(4).map(String) as [string, string, string];
  // The controller's two reads are the split; a market whose controller does
  // not answer them still has the core's figures.
  if (res[5].status === "success" && res[6].status === "success") {
    const b = res[5].result as {
      active: bigint;
      activating: bigint;
      dust: bigint;
      unlockTime: bigint;
      flagCount: bigint;
      banned: boolean;
      debtAssets: bigint;
      settlementLtv: bigint;
      isNextToSettle: boolean;
      personalSliceAssets: bigint;
      queueRootSliceAssets: bigint;
    };
    raw.borrower = {
      active: b.active.toString(),
      activating: b.activating.toString(),
      dust: b.dust.toString(),
      unlockTime: b.unlockTime.toString(),
      flagCount: b.flagCount.toString(),
      banned: b.banned,
      debtAssets: b.debtAssets.toString(),
      settlementLtv: b.settlementLtv.toString(),
      isNextToSettle: b.isNextToSettle,
      personalSliceAssets: b.personalSliceAssets.toString(),
      queueRootSliceAssets: b.queueRootSliceAssets.toString(),
    };
    raw.minActivationAmount = (res[6].result as { minActivationAmount: bigint }).minActivationAmount.toString();
  }
  return raw;
}

/** The market, or one account's position in it, at the head block. Throws
 *  on a failed read; a failed read is not kept. */
export function loadLidoLendHead(m: LidoLendMarket, userRaw?: string | null): Promise<LidoLendHeadResponse> {
  const user = userRaw ? (getAddress(userRaw) as `0x${string}`) : null;
  if (lidoLendFixtures()) return Promise.resolve(lidoLendHead(fixtureHeadRaw(user), m, user ?? undefined, true));
  const key = `${m.id}:${user?.toLowerCase() ?? "market"}`;
  const hit = heads.get(key);
  if (hit && Date.now() - hit.at < HEAD_TTL_MS) return hit.p;
  const p = readHead(m, user).then((raw) => lidoLendHead(raw, m, user ?? undefined));
  heads.set(key, { at: Date.now(), p });
  p.catch(() => heads.delete(key));
  return p;
}

/** The head read in flight, shared by the requests that wait on it. */
let headRead: Promise<number> | null = null;

/** Whether a block has been reached: at or under the last head seen, else
 *  after one head read, made at most once per HEAD_TTL_MS of successful
 *  reads. A failed read throws and is not counted, so it refuses nothing. */
export async function lidoLendBlockReached(block: number): Promise<boolean> {
  if (lidoLendFixtures() || block <= lastHead.block) return true;
  if (Date.now() - lastHead.asked < HEAD_TTL_MS) return false;
  headRead ??= counted(chainClient(MAINNET_CHAIN_ID).getBlockNumber())
    .then((n) => {
      noteHead(Number(n));
      lastHead.asked = Date.now();
      return lastHead.block;
    })
    .finally(() => {
      headRead = null;
    });
  return block <= (await headRead);
}

/** The oracle price an event met: price() at the end of block `block − 1`. */
export function loadLidoLendPriceAtBlock(m: LidoLendMarket, block: number): Promise<LidoLendAtBlockResponse> {
  if (lidoLendFixtures()) return Promise.resolve(fixtureAtBlock(m, block));
  const key = `${m.id}:${block}`;
  const hit = prices.get(key);
  if (hit) return hit;
  const priceBlock = block - 1;
  const p = counted(
    chainClient(MAINNET_CHAIN_ID).readContract({
      address: m.oracle.address as `0x${string}`,
      abi: ORACLE_ABI,
      functionName: "price",
      blockNumber: BigInt(priceBlock),
    }),
  ).then((raw) => ({
    marketId: m.id,
    block,
    priceBlock,
    priceRaw: raw.toString(),
    price: oraclePriceOf(raw.toString(), m),
  }));
  prices.set(key, p);
  if (prices.size > PRICES_KEPT) prices.delete(prices.keys().next().value!);
  p.catch(() => prices.delete(key));
  return p;
}
