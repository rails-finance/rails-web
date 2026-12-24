// Compound V2's own oracle price for a market at a past block — what the flows
// panel values each row at, so a 2020 deposit reads at 2020's price.
// ----------------------------------------------------------------------------
// For each block: the Comptroller's `oracle()` at that block, then that
// oracle's `getUnderlyingPrice(cToken)` for each market asked. The answer is
// scaled 1e(36 − underlying decimals). Before block 10,678,764 (the oracle
// migration of August 2020) Compound's oracle priced in ETH, not dollars; there
// the market's ETH price is divided by the same oracle's USDC price at the same
// block (ETH per USDC), which is how many dollars one ETH was worth to
// Compound. The liquidation rows' own at-block prices use the same boundary
// (lib/compound-v2/liquidation-values.ts).
//
// Archive `eth_call`s, batched. Multicall3 did not exist before 2022, so each
// read is its own call. A past block's answer never changes, so answers are
// kept in memory for the life of the process.
//
// SERVER-ONLY.

import {
  BaseError,
  ContractFunctionRevertedError,
  ContractFunctionZeroDataError,
  parseAbi,
  type PublicClient,
} from "viem";
import { chainBatchClient, chainBatchOnceClient } from "./rpc";
import { COMPOUND_V2_ADDRESSES, COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import {
  COMPOUND_V2_USD_ORACLE_BLOCK,
  compoundV2UsdAtBlock,
  ETH_FACTOR,
  USDC_ETH,
} from "@/lib/compound-v2/at-block-prices";

export { COMPOUND_V2_USD_ORACLE_BLOCK };

const COMPTROLLER_ABI = parseAbi(["function oracle() view returns (address)"]);
const ORACLE_ABI = parseAbi(["function getUnderlyingPrice(address cToken) view returns (uint256)"]);

/** A pair's answer, and in the ETH years its two factors (`${market}#eth`,
 *  `#usdc-eth`), kept beside it so a cached answer still carries them. */
const cache = new Map<string, { usd: number | null; eth?: number; usdcEth?: number }>();
const MAX_CACHE = 20_000;

/** The contract answered, and gave no price: it reverted, or holds no code. */
const answeredNone = (err: unknown): boolean =>
  err instanceof BaseError &&
  err.walk((e) => e instanceof ContractFunctionRevertedError || e instanceof ContractFunctionZeroDataError) != null;

/** `pairs` are `${block}:${marketKey}`. `prices`: USD per underlying token for
 *  each pair with one. `none`: the pairs the oracle was asked for and gave no
 *  price. A pair in neither was not read, and is asked for again next time. */
export async function compoundV2PricesAt(
  pairs: string[],
  /** A refused call is not made again. */
  once = false,
): Promise<{ prices: Record<string, number>; none: string[] }> {
  const out: Record<string, number> = {};
  const none: string[] = [];
  const byBlock = new Map<number, Set<string>>();
  for (const p of pairs) {
    const [b, market] = p.split(":");
    const block = Number(b);
    if (!Number.isInteger(block) || block <= 0 || !COMPOUND_V2_MARKET_BY_KEY[market]) continue;
    const hit = cache.get(p);
    if (hit !== undefined) {
      if (hit.usd != null) out[p] = hit.usd;
      else none.push(p);
      if (hit.eth != null) out[`${block}:${market}${ETH_FACTOR}`] = hit.eth;
      if (hit.usdcEth != null) out[`${block}:${USDC_ETH}`] = hit.usdcEth;
      continue;
    }
    const set = byBlock.get(block) ?? new Set<string>();
    set.add(market);
    byBlock.set(block, set);
  }
  if (byBlock.size === 0) return { prices: out, none };

  const client = (once ? chainBatchOnceClient() : chainBatchClient()) as PublicClient;
  await Promise.all(
    [...byBlock.entries()].map(async ([block, markets]) => {
      const blockNumber = BigInt(block);
      let oracle: `0x${string}`;
      try {
        oracle = (await client.readContract({
          address: COMPOUND_V2_ADDRESSES.COMPTROLLER as `0x${string}`,
          abi: COMPTROLLER_ABI,
          functionName: "oracle",
          blockNumber,
        })) as `0x${string}`;
      } catch {
        return;
      }
      const inEth = block < COMPOUND_V2_USD_ORACLE_BLOCK;
      const wanted = [...markets];
      if (inEth && !markets.has("usdc")) wanted.push("usdc");
      const unread = new Set<string>();
      const raws = await Promise.all(
        wanted.map((m) =>
          client
            .readContract({
              address: oracle,
              abi: ORACLE_ABI,
              functionName: "getUnderlyingPrice",
              args: [COMPOUND_V2_MARKET_BY_KEY[m].ctoken as `0x${string}`],
              blockNumber,
            })
            .then((r) => r as bigint)
            .catch((err) => {
              if (!answeredNone(err)) unread.add(m);
              return null;
            }),
        ),
      );
      // The conversion the stored prices take too (lib/compound-v2/at-block-prices.ts).
      const usdByMarket = compoundV2UsdAtBlock(block, markets, new Map(wanted.map((m, i) => [m, raws[i]])));
      const usdcEth = usdByMarket.get(USDC_ETH);
      for (const m of markets) {
        const key = `${block}:${m}`;
        const usd = usdByMarket.get(m) ?? null;
        const eth = usdByMarket.get(`${m}${ETH_FACTOR}`);
        // An ETH-year price rests on USDC's too.
        if (usd == null && (unread.has(m) || (inEth && unread.has("usdc")))) continue;
        if (cache.size > MAX_CACHE) cache.clear();
        cache.set(key, { usd, ...(eth != null ? { eth } : {}), ...(usdcEth != null ? { usdcEth } : {}) });
        if (usd != null) out[key] = usd;
        else none.push(key);
      }
      // An ETH-year price's two factors ride beside it (ui-jobs 743).
      for (const [k, v] of usdByMarket) if (k.includes("#")) out[`${block}:${k}`] = v;
    }),
  );
  return { prices: out, none };
}
