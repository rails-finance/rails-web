// Compound V3 (Comet) on-chain oracle prices — server-only.
// ----------------------------------------------------------------------------
// Comet prices every asset it lists through its OWN price feeds (the same
// Chainlink feeds its liquidation engine reads): `getPrice(priceFeed)` returns
// an 8-decimal price in the MARKET'S OWN QUOTE UNIT — USD for cUSDCv3/cUSDTv3,
// but ETH for cWETHv3 (its base feed is a constant 1e8; verified on-chain by
// scripts/verify-compound-v3-chain.mjs). The feed for the base token is
// `baseTokenPriceFeed()`; for a collateral asset it is
// `getAssetInfoByAddress(asset).priceFeed`.
//
// This resolver returns USD for EVERY market: the cWETHv3 market's ETH-quoted
// prices are converted with Comet's own WETH/USD feed (the cUSDCv3 market
// lists WETH as collateral) — both legs are the protocol's own oracle, so the
// product stays CHAIN-DERIVED and survives the chain-state gate, unlike a
// DefiLlama price. If the WETH/USD leg can't be read, the cWETHv3 prices are
// dropped entirely (callers degrade to token-only) rather than shipped in the
// wrong unit. This is the read that lets Compound's USD layer light up
// (lib/compound/economics.ts VALUED_USD).
//
// On Ethereum and Base the prices are read through rails-server's head routes
// (surface `compound-v3:<chain>:prices`, lib/sources/api/head-snapshot.ts):
// every Comet's roster, feeds and prices at one block, whatever was asked, so
// that the stored snapshot answers any page's request when the live read
// fails. The map then names its block and who answered (`read`). Arbitrum
// reads the chain as before.
//
// SERVER-ONLY — imported from /api/* route handlers only (it calls Alchemy via
// lib/sources/chain/rpc). Mirrors the batched-multicall shape of erc20-meta.ts.

import { shownComposedPrice, shownPrice } from "@/lib/shared/shown-usd";
import type { CometPriceFactor } from "@/lib/compound/comet-usd";
import { parseAbi, type PublicClient } from "viem";
import { chainClient } from "./rpc";
import { cometSurface } from "./compound-markets";
import { withHeadSnapshot } from "@/lib/sources/api/head-snapshot";
import { serverHeadStampAt } from "@/lib/sources/api/server-head-stamps";
import type { PositionHeadStamp } from "@/lib/api/fetch-aave-v3-position";
import type { StoredHeadRead } from "@/lib/shared/server-head-read";
import { COMPOUND_DEPLOYMENT, type CometDeployment, type CometMarket } from "@/lib/compound/asset-catalog";
import { cometEthFactorOf, cometUsdOf, type CometFactor } from "@/lib/compound/at-block-prices";
import { rethrowAtBuild } from "@/lib/sources/api/route-gate";

const COMET_ABI = parseAbi([
  "function baseTokenPriceFeed() view returns (address)",
  "function getAssetInfoByAddress(address asset) view returns ((uint8 offset, address asset, address priceFeed, uint64 scale, uint64 borrowCollateralFactor, uint64 liquidateCollateralFactor, uint64 liquidationFactor, uint128 supplyCap))",
  "function getPrice(address priceFeed) view returns (uint256)",
  "function numAssets() view returns (uint8)",
  "function getAssetInfo(uint8 i) view returns ((uint8 offset, address asset, address priceFeed, uint64 scale, uint64 borrowCollateralFactor, uint64 liquidateCollateralFactor, uint64 liquidationFactor, uint128 supplyCap))",
]);

/** Comet `getPrice` returns the market's quote unit with 8 decimals (PRICE_SCALE). */
const PRICE_SCALE = 1e8;
const ZERO_ADDR = "0x0000000000000000000000000000000000000000";

// The ETH-quoted market and the USD reference for its conversion: Comet's own
// WETH/USD feed, read from the deployment's first USD-quoted market (cUSDCv3
// on both Ethereum and Base, and both list WETH as collateral). Resolved per
// deployment rather than pinned to Ethereum's roster since the Base explorer
// (2026-08-25) reads its own Comets through this same resolver.
function ethConversion(deployment: CometDeployment): { wethComet: string; usdComet: string; wethToken: string } | null {
  const eth = deployment.markets.find((m) => m.quoteUnit === "ETH");
  const usd = deployment.markets.find((m) => m.quoteUnit === "USD");
  if (!eth || !usd) return null;
  return {
    wethComet: eth.comet.toLowerCase(),
    usdComet: usd.comet.toLowerCase(),
    wethToken: eth.baseToken.toLowerCase(),
  };
}

export interface CometPriceRequest {
  /** The Comet proxy — every price cites its own market's oracle. */
  comet: string;
  baseToken: string;
  collateral: string[];
  /** Price every asset the Comet lists as well: a wallet's page, whose
   *  lifetime flows can name collateral it no longer holds. */
  wholeRoster?: boolean;
}

// Each Comet's collateral roster (numAssets / getAssetInfo), cached for an
// hour: governance adds an asset rarely, and a stale roster only leaves the
// new asset unpriced until the next read.
const ROSTER_TTL_MS = 60 * 60 * 1000;
const rosterCache = new Map<string, { at: number; assets: string[] }>();

/** The roster last read for a Comet (lowercased token addresses), if any. */
export function cometRosterOf(comet: string): string[] {
  return rosterCache.get(comet.toLowerCase())?.assets ?? [];
}

async function readRosters(client: ReturnType<typeof chainClient>, comets: string[]): Promise<void> {
  const stale = comets.filter((c) => {
    const hit = rosterCache.get(c);
    return !hit || Date.now() - hit.at > ROSTER_TTL_MS;
  });
  if (stale.length === 0) return;
  try {
    const counts = (await client.multicall({
      allowFailure: true,
      contracts: stale.map(
        (c) => ({ address: c as `0x${string}`, abi: COMET_ABI, functionName: "numAssets" }) as const,
      ),
    })) as { status: string; result?: unknown }[];
    const calls: { comet: string; i: number }[] = [];
    stale.forEach((c, k) => {
      const n = counts[k]?.status === "success" ? Number(counts[k].result) : 0;
      for (let i = 0; i < n; i++) calls.push({ comet: c, i });
    });
    const infos = (await client.multicall({
      allowFailure: true,
      contracts: calls.map(
        (x) =>
          ({ address: x.comet as `0x${string}`, abi: COMET_ABI, functionName: "getAssetInfo", args: [x.i] }) as const,
      ),
    })) as { status: string; result?: { asset?: string; priceFeed?: string } }[];
    const byComet = new Map<string, string[]>();
    calls.forEach((x, k) => {
      const r = infos[k];
      if (r?.status !== "success" || !r.result?.asset) return;
      const token = r.result.asset.toLowerCase();
      (byComet.get(x.comet) ?? byComet.set(x.comet, []).get(x.comet)!).push(token);
      const feed = r.result.priceFeed?.toLowerCase();
      if (feed && feed !== ZERO_ADDR) feedCache.set(priceKey(x.comet, token), feed);
    });
    // A roster with an asset that did not answer is not kept: the next read asks again.
    stale.forEach((c, k) => {
      if (counts[k]?.status !== "success") return;
      if ((byComet.get(c)?.length ?? 0) === Number(counts[k].result))
        rosterCache.set(c, { at: Date.now(), assets: byComet.get(c) ?? [] });
    });
  } catch (err) {
    rethrowAtBuild(err);
    // No roster: only the assets asked for are priced.
  }
}

/** The block a price map was read at and who answered: rails-server live
 *  (`head`), its stored snapshot (`stored`), or neither (the chain). */
export interface CometPriceRead {
  blockNumber: number;
  head?: PositionHeadStamp;
  stored?: StoredHeadRead;
}

/** Keyed by `${comet}:${token}` (both lowercased) → USD price per whole token.
 *  Keyed per-market because each Comet reads its own feeds. `read` is set on
 *  the Ethereum and Base maps. */
export type CometPriceMap = Map<string, number> & { read?: CometPriceRead };

const priceKey = (comet: string, token: string) => `${comet.toLowerCase()}:${token.toLowerCase()}`;

/** The key suffix holding an ETH-quoted Comet's getPrice in ETH, beside its
 *  composed dollar price. */
const ETH_FACTOR = "#eth";

/** Look up a resolved price for one (market, token): dollars per token as
 *  shown (six decimals, six significant figures under $1). */
export function cometPriceOf(map: CometPriceMap, comet: string, token: string): number | undefined {
  const v = map.get(priceKey(comet, token));
  return v != null ? shownPrice(v) : undefined;
}

/** The factors behind an ETH-quoted Comet's composed price: its getPrice in
 *  ETH and WETH in dollars (the USD Comet's WETH feed); undefined for a
 *  USD-quoted one. */
export function cometFactorOf(
  map: CometPriceMap,
  comet: string,
  token: string,
  deployment: CometDeployment = COMPOUND_DEPLOYMENT,
): CometPriceFactor | undefined {
  const raw = map.get(priceKey(comet, token) + ETH_FACTOR);
  const conv = ethConversion(deployment);
  const ethUsd = conv ? map.get(priceKey(conv.usdComet, conv.wethToken)) : undefined;
  return raw != null && ethUsd != null ? { eth: { price: raw, ethUsd } } : undefined;
}

// Price feeds are immutable per (comet, token), so resolve each at most once and
// cache for the process lifetime. Prices themselves are read live every call.
const feedCache = new Map<string, string>(); // priceKey → feed address (lowercased)

interface Pair {
  comet: string;
  token: string;
  isBase: boolean;
}

/** Resolve on-chain oracle USD prices for every (market, token) across the page,
 *  batched into at most two multicalls (feed resolution, then getPrice). A missing
 *  RPC config or a failed read simply omits that token — callers must treat an
 *  absent price as "unpriced" and degrade (never assert a partial total). */
export async function resolveCometPrices(
  reqs: CometPriceRequest[],
  deployment: CometDeployment = COMPOUND_DEPLOYMENT,
): Promise<CometPriceMap> {
  if (reqs.length === 0) return new Map();
  const surface = cometSurface(deployment, "prices");
  if (!surface) return resolveFromChain(reqs, deployment);
  try {
    const { value, stored } = await withHeadSnapshot(
      { surface, chainId: deployment.chainId, reader: "compound-v3-prices" },
      (client) => readDeploymentPrices(client, deployment),
      (map) => map.size > 0,
    );
    const block = value.read?.blockNumber;
    if (block != null) {
      const head = stored ? undefined : serverHeadStampAt(deployment.chainId, block);
      value.read = {
        blockNumber: stored?.blockNumber ?? block,
        ...(head ? { head } : {}),
        ...(stored ? { stored } : {}),
      };
    }
    return value;
  } catch (err) {
    rethrowAtBuild(err);
    return new Map(); // No read and no snapshot: callers stay token-only.
  }
}

/** Every Comet's base and collateral price in the deployment, at one block:
 *  the roster (numAssets, baseTokenPriceFeed), each asset's feed
 *  (getAssetInfo), then getPrice on every feed. Fills the roster and feed
 *  caches. Throws where the block or a round cannot be read. */
async function readDeploymentPrices(client: PublicClient, deployment: CometDeployment): Promise<CometPriceMap> {
  const blockNumber = await client.getBlockNumber();
  const at = { blockNumber };
  const comets = deployment.markets.map((m) => m.comet.toLowerCase());
  const baseOf = new Map(deployment.markets.map((m) => [m.comet.toLowerCase(), m.baseToken.toLowerCase()]));
  type Res = { status: string; result?: unknown };

  const r1 = (await client.multicall({
    allowFailure: true,
    ...at,
    contracts: comets.flatMap((c) => [
      { address: c as `0x${string}`, abi: COMET_ABI, functionName: "numAssets" } as const,
      { address: c as `0x${string}`, abi: COMET_ABI, functionName: "baseTokenPriceFeed" } as const,
    ]),
  })) as Res[];
  const calls: { comet: string; i: number }[] = [];
  const pairs: { comet: string; token: string; feed: string }[] = [];
  comets.forEach((c, k) => {
    const n = r1[k * 2]?.status === "success" ? Number(r1[k * 2].result) : 0;
    for (let i = 0; i < n; i++) calls.push({ comet: c, i });
    const feed = r1[k * 2 + 1]?.status === "success" ? String(r1[k * 2 + 1].result).toLowerCase() : null;
    if (feed && feed !== ZERO_ADDR) pairs.push({ comet: c, token: baseOf.get(c)!, feed });
  });

  const r2 = (await client.multicall({
    allowFailure: true,
    ...at,
    contracts: calls.map(
      (x) =>
        ({ address: x.comet as `0x${string}`, abi: COMET_ABI, functionName: "getAssetInfo", args: [x.i] }) as const,
    ),
  })) as { status: string; result?: { asset?: string; priceFeed?: string } }[];
  const byComet = new Map<string, string[]>(comets.map((c) => [c, []]));
  calls.forEach((x, k) => {
    const r = r2[k];
    if (r?.status !== "success" || !r.result?.asset) return;
    const token = r.result.asset.toLowerCase();
    byComet.get(x.comet)!.push(token);
    const feed = r.result.priceFeed?.toLowerCase();
    if (feed && feed !== ZERO_ADDR) pairs.push({ comet: x.comet, token, feed });
  });
  comets.forEach((c, k) => {
    if (r1[k * 2]?.status !== "success") return;
    if (byComet.get(c)!.length === Number(r1[k * 2].result))
      rosterCache.set(c, { at: Date.now(), assets: byComet.get(c) ?? [] });
  });
  for (const p of pairs) feedCache.set(priceKey(p.comet, p.token), p.feed);

  const out: CometPriceMap = new Map();
  out.read = { blockNumber: Number(blockNumber) };
  if (pairs.length === 0) return out;
  const r3 = (await client.multicall({
    allowFailure: true,
    ...at,
    contracts: pairs.map(
      (p) =>
        ({
          address: p.comet as `0x${string}`,
          abi: COMET_ABI,
          functionName: "getPrice",
          args: [p.feed as `0x${string}`],
        }) as const,
    ),
  })) as Res[];
  pairs.forEach((p, k) => {
    const r = r3[k];
    if (r?.status !== "success" || r.result == null) return;
    const usd = Number(r.result as bigint) / PRICE_SCALE;
    if (usd > 0) out.set(priceKey(p.comet, p.token), usd);
  });

  // The ETH-quoted market in dollars at Comet's own WETH/USD price, or dropped.
  const conv = ethConversion(deployment);
  if (conv) {
    const ethUsd = out.get(priceKey(conv.usdComet, conv.wethToken));
    for (const [k, v] of [...out.entries()]) {
      if (!k.startsWith(`${conv.wethComet}:`) || k.endsWith(ETH_FACTOR)) continue;
      // One composed row, each factor as shown (ui-jobs 743); the ETH factor
      // kept beside it for the receipt.
      if (ethUsd != null && ethUsd > 0) {
        out.set(k + ETH_FACTOR, v);
        out.set(k, shownComposedPrice(v, ethUsd));
      } else out.delete(k);
    }
  }
  return out;
}

/** The chain read for a deployment rails-server does not answer (Arbitrum). */
async function resolveFromChain(reqs: CometPriceRequest[], deployment: CometDeployment): Promise<CometPriceMap> {
  let client: ReturnType<typeof chainClient>;
  try {
    client = chainClient(deployment.chainId);
  } catch {
    return new Map(); // The chain's RPC var is unset — no on-chain USD; callers stay token-only.
  }
  return readChainPrices(client, reqs, deployment);
}

/** The chain lane's prices, pinned to one block read first, which the map
 *  names (ui-jobs 743). Exported so a stubbed client can test it. */
export async function readChainPrices(
  client: Pick<ReturnType<typeof chainClient>, "getBlockNumber" | "multicall">,
  reqs: CometPriceRequest[],
  deployment: CometDeployment,
): Promise<CometPriceMap> {
  const out: CometPriceMap = new Map();
  let blockNumber: bigint;
  try {
    blockNumber = await client.getBlockNumber();
  } catch (err) {
    rethrowAtBuild(err);
    return out;
  }
  out.read = { blockNumber: Number(blockNumber) };
  const conv = ethConversion(deployment);
  await readRosters(client as ReturnType<typeof chainClient>, [
    ...new Set(reqs.filter((r) => r.wholeRoster).map((r) => r.comet.toLowerCase())),
  ]);

  // The distinct (market, token) pairs we need a price for, tagged base vs collateral.
  const pairs: Pair[] = [];
  const seen = new Set<string>();
  for (const r of reqs) {
    const comet = r.comet.toLowerCase();
    const add = (token: string, isBase: boolean) => {
      if (!token) return;
      const t = token.toLowerCase();
      const k = priceKey(comet, t);
      if (seen.has(k)) return;
      seen.add(k);
      pairs.push({ comet, token: t, isBase });
    };
    add(r.baseToken, true);
    for (const c of r.collateral) add(c, false);
    if (r.wholeRoster) for (const c of cometRosterOf(comet)) add(c, false);
  }

  // The cWETHv3 market quotes in ETH — its prices need Comet's own WETH/USD
  // feed (via the cUSDCv3 market) to convert. Make sure that leg is fetched.
  const needsEthUsd = conv != null && pairs.some((p) => p.comet === conv.wethComet);
  if (conv && needsEthUsd && !seen.has(priceKey(conv.usdComet, conv.wethToken))) {
    seen.add(priceKey(conv.usdComet, conv.wethToken));
    pairs.push({ comet: conv.usdComet, token: conv.wethToken, isBase: false });
  }

  // ── 1. Resolve price feeds for the uncached pairs ──
  const feedLookups = pairs.filter((p) => !feedCache.has(priceKey(p.comet, p.token)));
  if (feedLookups.length > 0) {
    let feedResults: unknown[] = [];
    try {
      feedResults = (await client.multicall({
        allowFailure: true,
        blockNumber,
        contracts: feedLookups.map((p) =>
          p.isBase
            ? ({ address: p.comet as `0x${string}`, abi: COMET_ABI, functionName: "baseTokenPriceFeed" } as const)
            : ({
                address: p.comet as `0x${string}`,
                abi: COMET_ABI,
                functionName: "getAssetInfoByAddress",
                args: [p.token as `0x${string}`],
              } as const),
        ),
      })) as unknown[];
    } catch (err) {
      rethrowAtBuild(err);
      feedResults = [];
    }
    feedLookups.forEach((p, i) => {
      const res = feedResults[i] as { status: string; result?: unknown } | undefined;
      if (res?.status !== "success" || res.result == null) return;
      const feed = p.isBase ? (res.result as string) : (res.result as { priceFeed?: string }).priceFeed;
      if (typeof feed === "string" && feed.toLowerCase() !== ZERO_ADDR) {
        feedCache.set(priceKey(p.comet, p.token), feed.toLowerCase());
      }
    });
  }

  // ── 2. getPrice(feed) for every pair whose feed we know ──
  const priced = pairs
    .map((p) => ({ p, feed: feedCache.get(priceKey(p.comet, p.token)) }))
    .filter((x): x is { p: Pair; feed: string } => x.feed != null);
  if (priced.length === 0) return out;

  let priceResults: unknown[] = [];
  try {
    priceResults = (await client.multicall({
      allowFailure: true,
      blockNumber,
      contracts: priced.map(
        (x) =>
          ({
            address: x.p.comet as `0x${string}`,
            abi: COMET_ABI,
            functionName: "getPrice",
            args: [x.feed as `0x${string}`],
          }) as const,
      ),
    })) as unknown[];
  } catch (err) {
    rethrowAtBuild(err);
    priceResults = [];
  }

  priced.forEach((x, i) => {
    const res = priceResults[i] as { status: string; result?: unknown } | undefined;
    if (res?.status !== "success" || res.result == null) return;
    const usd = Number(res.result as bigint) / PRICE_SCALE;
    if (usd > 0) out.set(priceKey(x.p.comet, x.p.token), usd);
  });

  // ── 3. Convert the ETH-quoted market to USD ──
  // cWETHv3 prices are in ETH; multiply through by Comet's own WETH/USD price.
  // Without that leg, drop the market's prices entirely — an unpriced token
  // degrades honestly, a wrong-unit "USD" would not.
  if (conv && needsEthUsd) {
    const ethUsd = out.get(priceKey(conv.usdComet, conv.wethToken));
    for (const [k, v] of [...out.entries()]) {
      if (!k.startsWith(`${conv.wethComet}:`) || k.endsWith(ETH_FACTOR)) continue;
      // One composed row, each factor as shown (ui-jobs 743); the ETH factor
      // kept beside it for the receipt.
      if (ethUsd != null && ethUsd > 0) {
        out.set(k + ETH_FACTOR, v);
        out.set(k, shownComposedPrice(v, ethUsd));
      } else out.delete(k);
    }
  }

  return out;
}

// ── ETH/USD at a past block, for an ETH-quoted market's absorb ────────────────
// An absorb emits `usdValue` in its market's quote unit: in cWETHv3 (Ethereum
// and Base) the base feed is a constant 1e8, so that figure is WETH. To state it
// in dollars the page multiplies by Comet's own WETH/USD price AT THE ABSORB
// BLOCK: getPrice on the WETH feed a USD-quoted Comet of the same deployment
// lists (cUSDCv3 first; on Base, cUSDbCv3 answers for blocks before cUSDCv3
// existed). A past block's price never changes, so each answer is cached.

const ethUsdAtBlockCache = new Map<string, bigint>();

/** Comet's WETH/USD price (8 decimals) at each block, from the deployment's
 *  USD-quoted Comets. A block no USD Comet can price is absent from the map. */
export async function cometEthUsdAtBlocks(deployment: CometDeployment, blocks: number[]): Promise<Map<number, bigint>> {
  const out = new Map<number, bigint>();
  const eth = deployment.markets.find((m) => m.quoteUnit === "ETH");
  const usdMarkets = deployment.markets.filter((m) => m.quoteUnit === "USD");
  if (!eth || usdMarkets.length === 0) return out;
  const weth = eth.baseToken as `0x${string}`;
  const client = chainClient(deployment.chainId);
  await Promise.all(
    [...new Set(blocks)].map(async (block) => {
      const key = `${deployment.chainId}:${block}`;
      const hit = ethUsdAtBlockCache.get(key);
      if (hit != null) {
        out.set(block, hit);
        return;
      }
      for (const m of usdMarkets) {
        try {
          const comet = m.comet as `0x${string}`;
          const info = await client.readContract({
            address: comet,
            abi: COMET_ABI,
            functionName: "getAssetInfoByAddress",
            args: [weth],
            blockNumber: BigInt(block),
          });
          const price = await client.readContract({
            address: comet,
            abi: COMET_ABI,
            functionName: "getPrice",
            args: [info.priceFeed],
            blockNumber: BigInt(block),
          });
          if (price > BigInt(0)) {
            ethUsdAtBlockCache.set(key, price);
            out.set(block, price);
            return;
          }
        } catch (err) {
          rethrowAtBuild(err);
          // This Comet did not exist or did not list WETH at that block: try the next.
        }
      }
    }),
  );
  return out;
}

// ── Every asset's price at a past block, for the Lifetime flows ──────────────
// The flows panel values each event at its block (lib/compound/flows.ts): the
// base's feed (baseTokenPriceFeed) and each asset's (getAssetInfoByAddress) as
// the Comet named them at that block, then getPrice on each, all at the block.
// An ETH-quoted Comet's prices are converted with WETH/USD at the same block,
// and dropped where that read fails.

/** USD per whole token at `block`, keyed by lowercased token address (the
 *  base under its own). An asset the Comet did not list then is absent. */
export async function cometPricesAtBlock(
  deployment: CometDeployment,
  market: CometMarket,
  assets: string[],
  block: number,
): Promise<{ prices: Record<string, number>; factors: Record<string, CometFactor> }> {
  const client = chainClient(deployment.chainId);
  const comet = market.comet as `0x${string}`;
  const base = market.baseToken.toLowerCase();
  const coll = [...new Set(assets.map((a) => a.toLowerCase()))].filter((a) => a !== base);
  const at = BigInt(block);
  const feeds = (await client.multicall({
    allowFailure: true,
    blockNumber: at,
    contracts: [base, ...coll].map((t, i) =>
      i === 0
        ? ({ address: comet, abi: COMET_ABI, functionName: "baseTokenPriceFeed" } as const)
        : ({
            address: comet,
            abi: COMET_ABI,
            functionName: "getAssetInfoByAddress",
            args: [t as `0x${string}`],
          } as const),
    ),
  })) as { status: string; result?: unknown }[];
  const named: { token: string; feed: `0x${string}` }[] = [];
  feeds.forEach((r, i) => {
    if (r.status !== "success" || r.result == null) return;
    const feed = i === 0 ? (r.result as string) : (r.result as { priceFeed?: string }).priceFeed;
    if (typeof feed === "string" && feed.toLowerCase() !== ZERO_ADDR)
      named.push({ token: i === 0 ? base : coll[i - 1], feed: feed as `0x${string}` });
  });
  if (named.length === 0) return { prices: {}, factors: {} };
  const res = (await client.multicall({
    allowFailure: true,
    blockNumber: at,
    contracts: named.map(
      (n) => ({ address: comet, abi: COMET_ABI, functionName: "getPrice", args: [n.feed] }) as const,
    ),
  })) as { status: string; result?: unknown }[];
  let quote: bigint | null = null;
  if (market.quoteUnit === "ETH") {
    const eth = (await cometEthUsdAtBlocks(deployment, [block])).get(block);
    if (eth == null || eth <= BigInt(0)) return { prices: {}, factors: {} };
    quote = eth;
  }
  // The conversion the stored prices take too (lib/compound/at-block-prices.ts).
  const out: Record<string, number> = {};
  const factors: Record<string, CometFactor> = {};
  res.forEach((r, i) => {
    if (r.status !== "success" || r.result == null) return;
    const usd = cometUsdOf(r.result as bigint, quote);
    if (usd > 0) out[named[i].token] = usd;
    const f = cometEthFactorOf(r.result as bigint, quote);
    if (usd > 0 && f) factors[named[i].token] = f;
  });
  return { prices: out, factors };
}
