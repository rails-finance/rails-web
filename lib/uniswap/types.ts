// The three rails-server routes behind Uniswap on Rails (rails-ops ui-jobs 556):
// a position, a pair's hookless pools and a wallet's positions, each read at
// named blocks. Raw chain values; bigints as decimal strings. The web does the
// math (lib/uniswap/position.ts, lib/uniswap/pairs.ts).
//
// Pure, with type imports only: the unit tests read the modules that use it.

import type { UniChainId } from "./deployments";

export type UniswapVersion = "v3" | "v4";

export interface UniToken {
  /** Checksummed; the zero address for the chain's native coin. */
  address: string;
  symbol: string;
  decimals: number;
}

export interface BlockRef {
  block: number;
  /** Unix seconds. */
  time: number;
}

/** A pool and the position's fee bookkeeping at one block. */
export interface UniPoolRead {
  sqrtPriceX96: string;
  tick: number;
  /** V3 `pool.liquidity()`; V4 `StateView.getLiquidity`. */
  activeLiquidity: string;
  feeGrowthGlobal0X128: string;
  feeGrowthGlobal1X128: string;
  feeGrowthInside0X128: string;
  feeGrowthInside1X128: string;
  positionFeeGrowthInside0LastX128: string;
  positionFeeGrowthInside1LastX128: string;
  /** V3 from the position manager; V4 "0". */
  tokensOwed0: string;
  tokensOwed1: string;
  /** V3 `balanceOf(pool)`; null on V4, whose PoolManager holds every pool. */
  balance0: string | null;
  balance1: string | null;
  /** V3 `slot0().feeProtocol` (two 4-bit denominators); V4 `getSlot0().protocolFee` (two 12-bit pips). */
  protocolFee: number;
  lpFee: number;
}

/** An event's place in the position's history: absent from an answer made
 *  before rails-server gave it, and never null. */
export interface UniEventPlace {
  /** Unix seconds. */
  time?: number;
  /** Its transaction; a V4 entry's is on its receipt. */
  txHash?: string;
  /** Its number in the whole history, from 0. V4's two entries of one event share it. */
  order?: number;
  /** Its number among the position's events in its transaction, from 0. */
  orderInTx?: number;
}

export interface UniLogAmount extends UniEventPlace {
  block: number;
  amount0: string;
  amount1: string;
}

/** How a V4 event's fees were placed (rails-ops reference/uniswap-v4-token-amounts-proposal.md §3):
 *  "event", the event's fees; "block", the block's total on the position's last event there, the
 *  earlier ones 0; "unknown", one reading at the block cannot split them, so they are null. */
export type V4FeesSplit = "event" | "block" | "unknown";

/** A V4 event's receipt (rails-server `uniswap-v4-amounts.ts` `receiptOf`). Amounts are raw. */
export interface V4Receipt {
  txHash: string;
  /** Null for a log read from the chain above the index's checkpoint. */
  txIndex: number | null;
  logIndex: number;
  /** The pool's price before the event: a Swap or Initialize log earlier in the event's block (its tx
   *  and log index), or getSlot0 at the block before (`block` is then N − 1). */
  price: {
    sqrtPriceX96: string;
    tick: number;
    source: "swap" | "initialize" | "slot0";
    block: number;
    txHash?: string;
    logIndex?: number;
  };
  /** Null where `feesSplit` is "unknown". */
  fees0: string | null;
  fees1: string | null;
  /** What the caller moved, principal plus fees, positive where the pool paid out; null where the fees
   *  are unknown. */
  callerDelta0: string | null;
  callerDelta1: string | null;
  feesSplit: V4FeesSplit;
  /** The pool's hook can return a delta on deposits or withdrawals. */
  hookDelta: boolean;
}

/** A deposit or withdrawal: V3's IncreaseLiquidity or DecreaseLiquidity, V4's ModifyLiquidity. */
export type UniHistoryFlow = UniLogAmount & { liquidity: string; v4?: V4Receipt };
/** What an event paid out: V3's Collect; V4's decrease principal plus fees, or the fees alone. */
export type UniHistoryCollect = UniLogAmount & { v4?: V4Receipt };

/** The grid every past read stands on: a fixed count of blocks a day on Ethereum (12-second
 *  slots). Base has none: two-second blocks until Denim (block 53,556,127, 5 Nov 2026), five a
 *  second since, so its reads stand on UTC midnights. Arbitrum's blocks have no fixed time, so its
 *  reads stand on the first multiple of 1,000 blocks at or after each UTC midnight. */
export type { UniChainId } from "./deployments";
export const DAY_BLOCKS_BY_CHAIN: Readonly<Partial<Record<UniChainId, number>>> = { 1: 7_200 };

/** How a receipt names the daily grid: "one each 7,200 blocks", or "one at each UTC midnight". */
export function dayGridPhrase(chainId: UniChainId): string {
  const n = DAY_BLOCKS_BY_CHAIN[chainId];
  if (n) return `one each ${n.toLocaleString("en-US")} blocks`;
  if (chainId === 42161) return "one at the first multiple of 1,000 blocks at or after each UTC midnight";
  return "one at each UTC midnight";
}

/** The block Rails's index was read through, and its age when the answer was made. */
export interface UniCheckpoint {
  block: number;
  updatedAt: string;
  ageSeconds: number;
}

/** GET /api/at-block/<uniswap|pancakeswap>/position?chain=&version=&id= */
export interface UniPositionRead {
  chainId: UniChainId;
  version: UniswapVersion;
  id: string;
  head: BlockRef;
  /** About 30 days back, on the chain's day grid the store keeps (216,000 blocks on Ethereum). */
  then: BlockRef;
  provider: string;
  owner: string;
  /** V3 the pool's address; V4 the pool id. */
  pool: string;
  token0: UniToken;
  token1: UniToken;
  fee: number;
  tickSpacing: number | null;
  hooks: string | null;
  hasSubscriber: boolean;
  tickLower: number;
  tickUpper: number;
  liquidity: string;
  now: UniPoolRead;
  /** Null where the pool did not exist at `then`; where the position did not, its fields are "0" and
   *  `positionLiquidity` is null. */
  past: (UniPoolRead & { positionLiquidity: string | null }) | null;
  opened: BlockRef | null;
  /** Present where the NFT has been burned (on Ethereum, ui-jobs 1230 and 1321): the block that burned it. `liquidity` is
   *  then "0", `owner` the wallet that held it last, and the ticks and the pool's key are read at the block before. */
  burned?: BlockRef;
  /** Up to 30 reads from `opened` on: the head first, then the multiples of the chain's blocks a day below it. */
  daily: { block: number; time: number; tick: number }[];
  /** The position's deposits, withdrawals and collections. V3: the position manager's events for this
   *  token id. V4, where rails-server's UNISWAP_V4_AMOUNTS is on: each ModifyLiquidity's amounts worked
   *  out from its liquidity change and the pool's price before it, every entry carrying its receipt
   *  (`v4`). Null on V4 without amounts, while `historyPending` or `historyFailed` is set, and on Base
   *  when Rails's index of Base did not answer (behind, slow, or without the position) and the read
   *  went to the chain alone. */
  history: null | {
    increase: UniHistoryFlow[];
    decrease: UniHistoryFlow[];
    collect: UniHistoryCollect[];
  };
  /** V4: events whose amounts are still being read; `history` is null until every event has them. */
  historyPending?: number;
  /** V4: events whose fees one reading cannot split (receipt `feesSplit` "unknown"). Their `collect`
   *  entry is the principal alone, short by those fees. */
  historyFeesUnknown?: number;
  /** V4: the position's amounts could not be derived. */
  historyFailed?: { attempts: number; error: string | null };
  /** Present where `opened` and `history` (V3) or `liquidityHistory` (V4) came from Rails's index
   *  of the chain (Sieve), with the block the index was read through. */
  source?: "sieve";
  checkpoint?: UniCheckpoint;
  /** Present where the chain's logs above `checkpoint` were not read. `history` is then null and
   *  `archivedHistory` holds the events through the checkpoint, in `history`'s shape; null on V4 where an
   *  event's amounts are not stored. */
  tail?: { from: number; to: number; unread: "slow" | "failed" };
  archivedHistory?: UniPositionRead["history"];
  /** V4 from Rails's index: the position's liquidity changes by salt (ModifyLiquidity), through
   *  `checkpoint`. Absent or null where the read went to the chain alone. */
  liquidityHistory?: null | {
    increase: { block: number; liquidity: string }[];
    decrease: { block: number; liquidity: string }[];
  };
  /** PancakeSwap only: the stake where MasterChefV3 holds the NFT, else null. */
  staked?: UniStake | null;
}

/** A PancakeSwap position staked in MasterChefV3. `owner` is then the farm; `user` is the staker. */
export interface UniStake {
  masterChef: string;
  user: string;
  pid: string;
  /** CAKE not yet harvested, raw. */
  pendingCake: string;
  cake: UniToken;
}

/** One pool of a pair at one read block. */
export interface UniPairPoolAt {
  sqrtPriceX96: string;
  tick: number;
  liquidity: string;
  feeGrowthGlobal0X128: string;
  feeGrowthGlobal1X128: string;
  balance0: string | null;
  balance1: string | null;
  protocolFee: number;
}

/** GET /api/at-block/<uniswap|pancakeswap>/pair?chain=&a=&b= */
export interface UniPairRead {
  chainId: UniChainId;
  /** Head, then about 30, 60 and 90 days back. */
  reads: BlockRef[];
  /** The tokens named; the wrapped token appended where the native coin is named. */
  tokens: UniToken[];
  pools: {
    version: UniswapVersion;
    fee: number;
    tickSpacing: number | null;
    key: string;
    token0: string;
    token1: string;
    /** One per `reads` entry; null where the pool did not exist. */
    at: (UniPairPoolAt | null)[];
  }[];
}

/** GET /api/at-block/<uniswap|pancakeswap>/positions?chain=&owner=&versions= */
export interface UniPositionsRead {
  chainId: UniChainId;
  head: BlockRef;
  positions: {
    version: UniswapVersion;
    id: string;
    token0: UniToken;
    token1: UniToken;
    fee: number;
    liquidity: string;
    /** PancakeSwap only: held by MasterChefV3 for this owner. */
    staked?: boolean;
    // The head-only fields the wallet page's listing card draws (rails-ops decisions/0071), read at `head`.
    /** V3 the pool's address; V4 the pool id. */
    pool: string;
    /** The NFT's holder on record: the owner, or MasterChefV3 where the position is staked. */
    owner: string;
    tickLower: number;
    tickUpper: number;
    /** V4's PoolKey; null on V3. */
    tickSpacing: number | null;
    hooks: string | null;
    hasSubscriber: boolean;
    /** The pool and the position's fee bookkeeping at the head; null past the first 25 rows, or
     *  where the pool answered no state. */
    now: UniPoolRead | null;
    /** PancakeSwap only: the stake where MasterChefV3 holds the NFT; null where unstaked, or past
     *  the first 25 rows. */
    stake?: UniStake | null;
  }[];
  /** How many rows carry the head-only fields (25): a row at or past it has `now` null by design. */
  headRows?: number;
  /** More than 200 ids in a version; V4 newest first, then V3. */
  truncated: boolean;
  /** Base (ui-jobs 1011): V4 is in scope and was not read for this answer, which holds V3 alone. */
  v4Unread?: boolean;
  /** Base: present where the wallet's V4 ids came from Rails's index of Base. */
  checkpoint?: UniCheckpoint;
}
