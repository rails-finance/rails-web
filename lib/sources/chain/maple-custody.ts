// Maple escrow custody chain read — server-only.
// ----------------------------------------------------------------------------
// What a known-infrastructure contract (a Chainlink CCIP lock-release escrow;
// lib/shared/known-infrastructure.ts) holds in each syrup pool, read directly
// at head: pool.balanceOf(holder) beside the aggregates the exit derivation
// needs (totalAssets / unrealizedLosses / totalSupply) plus the display exit
// rate. Migration 154 keeps escrow rows out of the indexed MVs by design, so
// no event replay stands behind these figures — the slot read IS the claim.
// One multicall, one block, so every figure on the custody card shares a
// coordinate.
//
// The redeemable value is computed the way the pool computes it
// (lib/maple/exit-value.ts) — BigInt over the raw aggregates, never the
// quantized one-share rate re-multiplied.
//
// A pool whose balance did not answer is named in `unread`, every pool when RPC
// is unset or down, and the page says so.
//
// Reads through rails-server's head routes first (headReadsClient), the chain
// only where they cannot answer.
//
// SERVER-ONLY — imported from /api/* route handlers only.

import { parseAbi } from "viem";
import { alchemyClient } from "./rpc";
import { headReadsClient } from "@/lib/sources/api/head-reads-client";
import { serverHeadStampAt } from "@/lib/sources/api/server-head-stamps";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { PositionHeadStamp } from "@/lib/api/fetch-aave-v3-position";
import { MAPLE_POOLS } from "@/lib/maple/asset-catalog";
import { mapleExitAssetsExact } from "@/lib/maple/exit-value";

const POOL_ABI = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function totalAssets() view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function unrealizedLosses() view returns (uint256)",
  "function convertToExitAssets(uint256 shares) view returns (uint256)",
]);

const UNIT = BigInt(1_000_000); // 1.0 share at 6 dp (no BigInt literals — ES2017 target)
const CALLS_PER_POOL = 5;

export interface MapleCustodyHolding {
  /** Pool key ('syrupusdc' | 'syrupusdt'). */
  pool: string;
  /** Pool share token display symbol. */
  symbol: string;
  /** Funds asset display symbol. */
  assetSymbol: string;
  /** Block the reads landed at (head, for the receipts' coordinates). */
  blockNumber: number;
  /** rails-server's read of `blockNumber`, when it answered every read. */
  head?: PositionHeadStamp;
  /** Shares the holder's balance slot carries (whole units). */
  shares: number;
  sharesRaw: string;
  /** What those shares redeem for at the pool's exit price (whole asset
   *  units), BigInt-exact — null when one of the pool's totals was not read. */
  exitValue: number | null;
  /** Display exit rate — convertToExitAssets(1e6), quantized; null when not read. */
  exitRate: number | null;
  /** Fraction of the pool's whole share supply sitting with the holder
   *  (0..1) — null when totalSupply was not read. */
  supplyShare: number | null;
  /** Raw twins for receipts. */
  raw: {
    shares: string;
    totalAssets: string | null;
    totalSupply: string | null;
    unrealizedLosses: string | null;
    exitRate: string | null;
  };
}

const toNum = (v: bigint, decimals: number): number => Number(v) / 10 ** decimals;

/** What an escrow holds: the pools it has shares in, and the share tokens
 *  whose balance was not read. */
export interface MapleCustody {
  holdings: MapleCustodyHolding[];
  unread: string[];
}

/** The holder's custody per pool; a pool read at zero is in neither list. */
export async function resolveMapleCustodyHoldings(holder: string): Promise<MapleCustody> {
  const out: MapleCustodyHolding[] = [];
  const unread: string[] = [];
  const allUnread = (): MapleCustody => ({ holdings: [], unread: MAPLE_POOLS.map((p) => p.symbol) });
  let client: ReturnType<typeof alchemyClient>;
  try {
    client = headReadsClient("maple-custody");
  } catch {
    return allUnread(); // ALCHEMY_URL unset.
  }

  try {
    const blockNumber = Number(await client.getBlockNumber());
    const calls = MAPLE_POOLS.flatMap(
      (p) =>
        [
          {
            address: p.pool as `0x${string}`,
            abi: POOL_ABI,
            functionName: "balanceOf",
            args: [holder as `0x${string}`],
          },
          { address: p.pool as `0x${string}`, abi: POOL_ABI, functionName: "totalAssets" },
          { address: p.pool as `0x${string}`, abi: POOL_ABI, functionName: "totalSupply" },
          { address: p.pool as `0x${string}`, abi: POOL_ABI, functionName: "unrealizedLosses" },
          { address: p.pool as `0x${string}`, abi: POOL_ABI, functionName: "convertToExitAssets", args: [UNIT] },
        ] as const,
    );
    const res = (await client.multicall({ allowFailure: true, contracts: calls })) as {
      status: string;
      result?: unknown;
    }[];

    const val = (r: { status: string; result?: unknown } | undefined): bigint | null =>
      r?.status === "success" && r.result != null ? (r.result as bigint) : null;

    MAPLE_POOLS.forEach((p, i) => {
      const [balance, totalAssets, totalSupply, unrealizedLosses, exit] = res
        .slice(i * CALLS_PER_POOL, (i + 1) * CALLS_PER_POOL)
        .map(val);
      if (balance == null) unread.push(p.symbol);
      if (balance == null || balance <= BigInt(0)) return;
      out.push({
        pool: p.key,
        symbol: p.symbol,
        assetSymbol: p.assetSymbol,
        blockNumber,
        head: serverHeadStampAt(MAINNET_CHAIN_ID, blockNumber),
        shares: toNum(balance, p.decimals),
        sharesRaw: balance.toString(),
        exitValue:
          totalAssets == null || totalSupply == null || unrealizedLosses == null
            ? null
            : mapleExitAssetsExact(balance, { totalAssets, totalSupply, unrealizedLosses }, p.decimals),
        exitRate: exit == null ? null : toNum(exit, p.decimals),
        supplyShare: totalSupply != null && totalSupply > BigInt(0) ? Number(balance) / Number(totalSupply) : null,
        raw: {
          shares: balance.toString(),
          totalAssets: totalAssets?.toString() ?? null,
          totalSupply: totalSupply?.toString() ?? null,
          unrealizedLosses: unrealizedLosses?.toString() ?? null,
          exitRate: exit?.toString() ?? null,
        },
      });
    });
  } catch {
    return allUnread();
  }

  return { holdings: out, unread };
}
