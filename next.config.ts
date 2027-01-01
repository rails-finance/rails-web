import { execSync } from "node:child_process";
import path from "node:path";
import type { NextConfig } from "next";
import { OPEN_PAGE_SOURCES } from "./lib/shared/crawl-rules";
import { devOrigins } from "./lib/shared/dev-origins";
import { POLARIS_TESTNET_OPEN, POLARIS_TESTNET_PATH } from "./lib/polaris/testnet";

type Redirect = Awaited<ReturnType<NonNullable<NextConfig["redirects"]>>>[number];

/** Old listing query keys → the listing's own param. The pre-0016 site linked
 *  its wallet filter as `?ownerAddress=` / `?ownerEns=` (Liquity V2) and
 *  `?wallet=` / `?ownerEns=` (Aave V4), and its stats page linked a collateral as
 *  the singular `?collateralType=`. The listing reads `q` and `collateralTypes`
 *  (lib/shared/list-filter.ts), so each key is forwarded from the old paths and
 *  the chain-prefixed one, ahead of the prefix table. Liquity V2's own app links
 *  an owner's Troves as `/troves?ownerAddress=`. */
const LEGACY_LISTING_QUERY_KEYS: { from: string[]; to: string; key: string; param: string }[] = [
  { from: ["/liquity-v2", "/troves"], to: "/ethereum/liquity-v2", key: "ownerAddress", param: "q" },
  { from: ["/liquity-v2", "/troves"], to: "/ethereum/liquity-v2", key: "ownerEns", param: "q" },
  { from: ["/liquity-v2", "/troves"], to: "/ethereum/liquity-v2", key: "collateralType", param: "collateralTypes" },
  { from: ["/aave-v4"], to: "/ethereum/aave-v4", key: "wallet", param: "q" },
  { from: ["/aave-v4"], to: "/ethereum/aave-v4", key: "ownerEns", param: "q" },
];

function legacyListingQueryRedirects(): Redirect[] {
  return LEGACY_LISTING_QUERY_KEYS.flatMap(({ from, to, key, param }) =>
    [...from, to].map((source) => ({
      source,
      has: [{ type: "query" as const, key, value: "(?<v>.+)" }],
      // Next carries the request's query into the destination, so the old key
      // arrives alongside the new one; a rule that also fired on the new key
      // would send the page back to itself.
      missing: [{ type: "query" as const, key: param }],
      destination: `${to}?${param}=:v`,
      permanent: true,
    })),
  );
}

/** Old per-hub pages (/aave-v4/hubs/core, …/core/bluechip) → the listing
 *  filtered to that hub or spoke. The hub slugs are the old site's
 *  (`global-dollar` and its alias `paxos` are one hub); the keys are the
 *  listing's `?hubs=` / `?spokes=` values. Written out, for the reason
 *  LEGACY_EXPLORER_PATHS is, from lib/aave-v4/list-filter-dimensions.tsx
 *  (HUB_OPTIONS, SPOKE_OPTIONS) and lib/aave-v4/spoke-meta.ts (the slug ↔ name
 *  map and SPOKE_NAME_TO_KEY). */
const AAVE_V4_HUB_SLUGS: [slug: string, key: string][] = [
  ["core", "core"],
  ["plus", "plus"],
  ["prime", "prime"],
  ["global-dollar", "paxos"],
  ["paxos", "paxos"],
];
/** Spoke key → every segment that has named it: the URL slug, a legacy slug,
 *  and the key itself. */
const AAVE_V4_SPOKE_SLUGS: [key: string, slugs: string[]][] = [
  ["main", ["main"]],
  ["bluechip", ["bluechip"]],
  ["forex", ["forex"]],
  ["gold", ["gold"]],
  ["ethena_corr", ["ethena-correlated", "ethena_corr"]],
  ["ethena_eco", ["ethena-ecosystem", "ethena_eco"]],
  ["etherfi", ["etherfi"]],
  ["kelp", ["kelp"]],
  ["lido", ["lido"]],
  ["lombard", ["lombard"]],
  ["usdg_pendle", ["stablecoin-correlated", "global-dollar", "usdg_pendle"]],
];

function aaveV4HubRedirects(): Redirect[] {
  const hubAlt = AAVE_V4_HUB_SLUGS.map(([slug]) => slug).join("|");
  return ["/aave-v4", "/ethereum/aave-v4"].flatMap((prefix) => [
    ...AAVE_V4_SPOKE_SLUGS.map(([key, slugs]) => ({
      source: `${prefix}/hubs/:hub(${hubAlt})/:spoke(${slugs.join("|")})`,
      destination: `/ethereum/aave-v4?spokes=${key}`,
      permanent: true,
    })),
    ...AAVE_V4_HUB_SLUGS.map(([slug, key]) => ({
      source: `${prefix}/hubs/${slug}`,
      destination: `/ethereum/aave-v4?hubs=${key}`,
      permanent: true,
    })),
  ]);
}

/** Old explorer path → new chain-scoped path, for the redirects below. Written
 *  out rather than imported: next.config.ts is loaded outside the app's module
 *  graph, so the `@/` alias is not available here and it cannot read the roster
 *  directly. `check-explorer-routes.mjs` asserts this table against
 *  `lib/shared/protocols.ts`, so a drift fails a gate rather than a visitor. */
const LEGACY_EXPLORER_PATHS: [string, string][] = [
  ["/aave-v3", "/ethereum/aave-v3"],
  ["/aave-v3-base", "/base/aave-v3"],
  // Aave V3 on Arbitrum never had a pre-0016 path; the row is for check:routes.
  ["/aave-v3-arbitrum", "/arbitrum/aave-v3"],
  ["/aave-v4", "/ethereum/aave-v4"],
  // Aave V4 on Base never had a pre-0016 path; the row is for check:routes.
  ["/aave-v4-base", "/base/aave-v4"],
  // Alchemix never had a pre-0016 path; the row exists because check:routes
  // wants every explorer forwarded from its bare slug, and a bare /alchemix is
  // the address anyone will guess.
  ["/alchemix", "/ethereum/alchemix"],
  ["/alchemix-base", "/base/alchemix"],
  ["/asymmetry", "/ethereum/asymmetry"],
  ["/basedollar", "/base/basedollar"],
  ["/compound", "/ethereum/compound-v3"],
  ["/compound-base", "/base/compound-v3"],
  ["/compound-v2", "/ethereum/compound-v2"],
  ["/dolomite", "/ethereum/dolomite"],
  ["/ebisu", "/ethereum/ebisu"],
  ["/fluid", "/ethereum/fluid"],
  ["/frankencoin", "/ethereum/frankencoin"],
  ["/fx", "/ethereum/fx"],
  ["/liquity-v1", "/ethereum/liquity-v1"],
  ["/liquity-v2", "/ethereum/liquity-v2"],
  ["/llamalend", "/ethereum/llamalend"],
  ["/makerdao", "/ethereum/makerdao"],
  ["/maple", "/ethereum/maple"],
  ["/moonwell", "/ethereum/moonwell"],
  ["/moonwell-base", "/base/moonwell"],
  ["/morpho", "/ethereum/morpho"],
  ["/morpho-base", "/base/morpho"],
  // Morpho Blue on Arbitrum never had a pre-0016 path; the row is for check:routes.
  ["/morpho-arbitrum", "/arbitrum/morpho"],
  // Compound V3 on Arbitrum never had a pre-0016 path; the row is for check:routes.
  ["/compound-v3-arbitrum", "/arbitrum/compound-v3"],
  // CoW never had a pre-0016 path; the row is for check:routes.
  ["/cow", "/ethereum/cow"],
  // Pendle never had a pre-0016 path; the row is for check:routes.
  ["/pendle", "/ethereum/pendle"],
  // Uniswap never had a pre-0016 path; the rows are for check:routes.
  ["/uniswap-v3", "/ethereum/uniswap-v3"],
  ["/uniswap-v4", "/ethereum/uniswap-v4"],
  // Aerodrome never had a pre-0016 path; the row is for check:routes.
  ["/aerodrome", "/base/aerodrome"],
  // Uniswap on Base and Arbitrum and PancakeSwap V3 never had pre-0016 paths;
  // the rows, keyed by roster id, are for check:routes.
  ["/uniswap-v3-base", "/base/uniswap-v3"],
  ["/uniswap-v4-base", "/base/uniswap-v4"],
  ["/uniswap-v3-arbitrum", "/arbitrum/uniswap-v3"],
  ["/uniswap-v4-arbitrum", "/arbitrum/uniswap-v4"],
  ["/pancakeswap-v3-base", "/base/pancakeswap-v3"],
  ["/pancakeswap-v3-arbitrum", "/arbitrum/pancakeswap-v3"],
  // Lido never had a pre-0016 path; the row is for check:routes.
  ["/lido", "/ethereum/lido"],
  // Lido Lend never had a pre-0016 path; the row is for check:routes.
  ["/lido-lend", "/ethereum/lido-lend"],
  // Fluid on Base never had a pre-0016 path; the row is for check:routes.
  ["/fluid-base", "/base/fluid"],
  // Euler V2 never had a pre-0016 path; the rows are for check:routes.
  ["/euler-v2-base", "/base/euler-v2"],
  ["/euler-v2-arbitrum", "/arbitrum/euler-v2"],
  // Balancer V3 never had a pre-0016 path; the row is for check:routes.
  ["/balancer-v3", "/ethereum/balancer-v3"],
  ["/balancer-v3-arbitrum", "/arbitrum/balancer-v3"],
  // Polaris never had a pre-0016 path; the row exists because check:routes
  // wants every explorer forwarded from its bare slug, and a bare /polaris is
  // the address anyone will guess.
  // Its bare address has a temporary rule ahead of this one (`redirects`).
  ["/polaris", "/sepolia/polaris"],
  ["/polaris-testnet", "/sepolia/polaris-testnet"],
  ["/pwn", "/ethereum/pwn"],
  ["/seamless", "/base/seamless"],
  // Sky Savings never had a pre-0016 path; the row is for check:routes.
  ["/sky-savings", "/ethereum/sky-savings"],
  ["/spark", "/ethereum/spark"],
  // Yearn never had a pre-0016 path either; the row exists for the same reason
  // Polaris's does, and a bare /yearn is unambiguous — one Yearn door, and V3
  // is the only version covered.
  ["/yearn", "/ethereum/yearn"],
  // IPOR Fusion never had one either; Ethereum is its first chain.
  ["/ipor-fusion", "/ethereum/ipor-fusion"],
  ["/ipor-fusion-arbitrum", "/arbitrum/ipor-fusion"],
  ["/ipor-fusion-base", "/base/ipor-fusion"],
  // A roster segment moved to `markets` (rails-ops decision 0059 point 8): the
  // market page and its reserve pages, query strings kept (`?market=core`).
  ["/ethereum/aave-v3/market", "/ethereum/aave-v3/markets"],
  ["/base/aave-v3/market", "/base/aave-v3/markets"],
  ["/ethereum/spark/market", "/ethereum/spark/markets"],
  ["/base/seamless/market", "/base/seamless/markets"],
  ["/ethereum/aave-v4/market", "/ethereum/aave-v4/markets"],
  ["/base/aave-v4/market", "/base/aave-v4/markets"],
  ["/base/compound-v3/market", "/base/compound-v3/markets"],
];

/** The deployed commit's date, for the sitemap's `lastmod`
 *  (lib/shared/site-dates.ts). The build's start time where git cannot answer. */
function deployedAt(): string {
  try {
    const date = execSync("git log -1 --format=%cI", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
    if (date) return new Date(date).toISOString();
  } catch {
    // no git in this build environment
  }
  return new Date().toISOString();
}

const nextConfig: NextConfig = {
  env: { RAILS_DEPLOYED_AT: deployedAt() },
  // `next dev` would otherwise write an AGENTS.md into the repo; this repo
  // keeps only CLAUDE.md and README.md as prose (rails-ops decision 0004).
  agentRules: false,
  allowedDevOrigins: devOrigins(process.env),
  // The api-host pool (lib/api/api-pool.ts) requires undici from node_modules
  // at runtime instead of a bundled copy.
  serverExternalPackages: ["undici"],
  // The Morpho, SparkLend, Aave V4 and Compound V3 maps' fixtures (lib/morpho/rail-map-fixture.ts,
  // lib/spark/rail-map-fixture.ts, lib/aave-v4/rail-map-fixture.ts,
  // lib/compound-v3/rail-map-fixture.ts) are read from disk at request time: traced
  // into each map page's function on a preview, and left out of every
  // function when VERCEL_ENV is "production", so the production build holds
  // no fixture file.
  ...(process.env.VERCEL_ENV === "production"
    ? { outputFileTracingExcludes: { "/*": ["./scripts/fixtures/**"] } }
    : {
        outputFileTracingIncludes: {
          "/ethereum/morpho/map/[address]": ["./scripts/fixtures/morpho-rail-map/**"],
          "/ethereum/spark/map/[address]": ["./scripts/fixtures/spark-rail-map/**"],
          "/ethereum/aave-v4/map/[address]": ["./scripts/fixtures/aave-v4-rail-map/**"],
          "/base/aave-v4/map/[address]": ["./scripts/fixtures/aave-v4-base-rail-map/**"],
          "/ethereum/compound-v3/map/[address]": ["./scripts/fixtures/compound-v3-rail-map/**"],
          "/base/compound-v3/map/[address]": ["./scripts/fixtures/compound-v3-base-rail-map/**"],
          "/arbitrum/compound-v3/map/[address]": ["./scripts/fixtures/compound-v3-arbitrum-rail-map/**"],
          // The Aave V3 map's `?fixture=`, a dev aid (ui-jobs 998).
          "/ethereum/aave-v3/map/[address]": ["./scripts/fixtures/aave-v3-rail-map/**"],
          // A one map line's filter from a fixture map resolves from the same
          // fixture on the wallet pages (ui-jobs 998).
          // The position page's `?fixture=` reads its tail and Pool read too.
          "/ethereum/aave-v3/[wallet]": [
            "./scripts/fixtures/aave-v3-rail-map/**",
            "./scripts/fixtures/aave-v3-position-page/**",
          ],
          "/wallet/[address]": ["./scripts/fixtures/wallet-page/**"],
          "/ethereum/aave-v3/assets/[token]": ["./scripts/fixtures/asset-page/**"],
          "/ethereum/aave-v3/vaults/[vault]": ["./scripts/fixtures/vault-page/aave.json"],
          "/ethereum/aave-v3/vaults/[vault]/[holder]": ["./scripts/fixtures/vault-holder/sgho.json"],
          "/ethereum/yearn/vaults/[vault]": ["./scripts/fixtures/vault-page/yearn.json"],
          "/ethereum/morpho/vaults/[vault]": ["./scripts/fixtures/vault-page/morpho.json"],
          "/ethereum/yearn/vaults/[vault]/[holder]": ["./scripts/fixtures/vault-holder/yearn*"],
          "/ethereum/morpho/vaults/[vault]/[holder]": ["./scripts/fixtures/vault-holder/morpho*"],
          "/ethereum/pendle/[wallet]/[market]": ["./scripts/fixtures/pendle-position-page/**"],
          "/ethereum/uniswap-v3/position/[id]": ["./scripts/fixtures/uniswap-position-page/**"],
          "/ethereum/uniswap-v4/position/[id]": ["./scripts/fixtures/uniswap-position-page/**"],
          "/ethereum/balancer-v3/position/[pool]/[wallet]": ["./scripts/fixtures/balancer-position-page/**"],
          "/ethereum/sky-savings/[holder]": ["./scripts/fixtures/sky-savings-position-page/**"],
          "/ethereum/pwn/[wallet]": ["./scripts/fixtures/pwn-position-page/**"],
          "/ethereum/pwn/[wallet]/event/[eventId]": ["./scripts/fixtures/pwn-position-page/**"],
          "/ethereum/maple/[wallet]": ["./scripts/fixtures/maple-position-page/**"],
          "/ethereum/maple/[wallet]/event/[eventId]": ["./scripts/fixtures/maple-position-page/**"],
          "/ethereum/ebisu/stability-pool/[collateralType]/[wallet]": ["./scripts/fixtures/liquity-v2-sp-page/**"],
          "/ethereum/asymmetry/stability-pool/[collateralType]/[wallet]": ["./scripts/fixtures/liquity-v2-sp-page/**"],
          "/ethereum/liquity-v2/stability-pool/[collateralType]/[wallet]": ["./scripts/fixtures/liquity-v2-sp-page/**"],
          "/ethereum/liquity-v1/stability-pool/[wallet]": ["./scripts/fixtures/liquity-v1-pool-pages/**"],
          "/ethereum/liquity-v1/staking/[wallet]": ["./scripts/fixtures/liquity-v1-pool-pages/**"],
          "/ethereum/liquity-v1/[wallet]": ["./scripts/fixtures/liquity-v1-trove-page/**"],
          "/ethereum/ebisu/[collateralType]/[troveId]": ["./scripts/fixtures/liquity-fork-trove-page/**"],
          "/ethereum/asymmetry/[collateralType]/[troveId]": ["./scripts/fixtures/liquity-fork-trove-page/**"],
          // A first view's map layer, under its page's `?fixture=`.
          "/api/aave-v3/map-layer": [
            "./scripts/fixtures/aave-v3-rail-map/**",
            "./scripts/fixtures/wallet-positions/**",
          ],
          "/api/liquity-v2/map-layer": [
            "./scripts/fixtures/liquity-v2-rail-map/**",
            "./scripts/fixtures/wallet-positions/**",
          ],
          // Each key covers the page's event pages too.
          "/ethereum/spark/[wallet]": [
            "./scripts/fixtures/spark-rail-map/**",
            "./scripts/fixtures/spark-position-page/**",
          ],
          "/sepolia/polaris/[market]/[id]": ["./scripts/fixtures/polaris-position-page/**"],
          "/sepolia/polaris-testnet/[market]/[id]": ["./scripts/fixtures/polaris-position-page/**"],
          "/ethereum/lido-lend/[positionId]": ["./scripts/fixtures/lido-lend-position-page/**"],
          "/ethereum/morpho/[positionId]": ["./scripts/fixtures/morpho-position-page/**"],
          "/ethereum/alchemix/[lineKey]/[tokenId]": ["./scripts/fixtures/alchemix-position-page/**"],
          "/ethereum/alchemix/transmuter/[lineKey]/[nftId]": ["./scripts/fixtures/transmuter-position-page/**"],
          "/ethereum/alchemix/transmuter/[lineKey]/[nftId]/event/[eventId]": [
            "./scripts/fixtures/transmuter-position-page/**",
          ],
          "/ethereum/alchemix/v2/[lineKey]/[account]": ["./scripts/fixtures/alchemix-v2-position-page/**"],
          "/ethereum/alchemix/v2/[lineKey]/[account]/event/[eventId]": [
            "./scripts/fixtures/alchemix-v2-position-page/**",
          ],
          "/ethereum/fluid/[nft]": ["./scripts/fixtures/fluid-position-page/**"],
          "/ethereum/frankencoin/[position]": ["./scripts/fixtures/frankencoin-position-page/**"],
          "/ethereum/fx/[position]": ["./scripts/fixtures/fx-position-page/**"],
          "/ethereum/llamalend/[controller]/[user]": ["./scripts/fixtures/llamalend-position-page/**"],
          "/ethereum/makerdao/[vault]": ["./scripts/fixtures/makerdao-position-page/**"],
          "/ethereum/compound-v2/[wallet]": ["./scripts/fixtures/compound-v2-position-page/**"],
          "/ethereum/moonwell/[wallet]": ["./scripts/fixtures/moonwell-position-page/**"],
          "/ethereum/dolomite/[owner]/[accountNumber]": ["./scripts/fixtures/dolomite-position-page/**"],
          "/ethereum/aave-v4/spoke/[spoke]/[wallet]": ["./scripts/fixtures/aave-v4-position-page/**"],
          "/ethereum/compound-v3/[market]/[wallet]": [
            "./scripts/fixtures/compound-v3-rail-map/**",
            "./scripts/fixtures/compound-v3-position-page/**",
          ],
          "/base/compound-v3/[market]/[wallet]": ["./scripts/fixtures/compound-v3-base-rail-map/**"],
          "/arbitrum/compound-v3/[market]/[wallet]": ["./scripts/fixtures/compound-v3-arbitrum-rail-map/**"],
          // The Lido wallet page's `?fixture=`, a dev aid (lib/lido/history-fixture.ts).
          "/ethereum/lido/[wallet]": ["./scripts/fixtures/lido-history/**"],
          "/ethereum/lido/[wallet]/event/[eventId]": ["./scripts/fixtures/lido-history/**"],
          // The CoW pages' `?fixture=` (lib/cow/page-fixture.ts).
          "/ethereum/cow/[wallet]/event/[eventId]": ["./scripts/fixtures/cow-settlement/**"],
          "/api/cow/ethereum/aave/[family]/totals": ["./scripts/fixtures/cow-aave-swaps/**"],
          "/api/cow/ethereum/aave/[family]/swaps": ["./scripts/fixtures/cow-aave-swaps/**"],
          // An IPOR Fusion vault's `?fixture=` (lib/ipor-fusion/page-fixture.ts).
          "/ethereum/ipor-fusion/vaults/[vault]": ["./scripts/fixtures/ipor-fusion-vaults/**"],
          // A Liquity V2 redeemer's `?fixture=` (lib/liquity-v2/redeemer-fixture.ts).
          "/ethereum/liquity-v2/redeemer/[address]": ["./scripts/fixtures/liquity-v2-redeemer/**"],
          "/api/liquity-v2/redeemer/[address]": ["./scripts/fixtures/liquity-v2-redeemer/**"],
          "/api/liquity-v2/redeemer/[address]/days": ["./scripts/fixtures/liquity-v2-redeemer/**"],
          "/api/liquity-v2/bold-prices/daily": ["./scripts/fixtures/liquity-v2-redeemer/**"],
          // The Liquity V2 map's `?fixture=`, a dev aid (ui-jobs 997).
          "/ethereum/liquity-v2/map/[address]": ["./scripts/fixtures/liquity-v2-rail-map/**"],
          // The Trove page's `?fixture=`: its tail, its owner's map and the
          // owner's other positions.
          "/ethereum/liquity-v2/trove/[collateralType]/[troveId]": [
            "./scripts/fixtures/liquity-v2-trove-page/**",
            "./scripts/fixtures/liquity-v2-rail-map/**",
            "./scripts/fixtures/wallet-positions/**",
          ],
        },
      }),
  experimental: {
    // Every build starts clean. Vercel restores the last deployment's `.next/cache`,
    // a new branch's from production, and on 26 Dec 2026 a build on one shipped that
    // older build's stylesheet (rails-ops infra 1179).
    turbopackFileSystemCacheForBuild: false,
    // Compile in a child process. Next turns the build worker off by default
    // when a config has a `webpack` function (the YAML loader below), so
    // webpack ran inside the `next build` process and that process kept about
    // 4.4 GB of compiler heap through the type check that follows, whose
    // worker adds about 2.4 GB. On Vercel's 8 GB standard machine the sum ran
    // out of memory at "Linting and checking validity of types". In a worker,
    // the compiler's memory is released when compilation ends.
    webpackBuildWorker: true,
    // A prerender whose rails-server route fails throws during the build
    // (lib/sources/api/route-gate.ts). The retry count is Next's total attempts per page
    // (next/dist/export/worker.js, default 1): 3 renders a failed page twice more.
    // Two pages at a time per worker keep a build's burst from swamping the api
    // (rails-ops TO-DO-ui-jobs.md item 686: 79 connect timeouts on 14 Nov 2026).
    staticGenerationRetryCount: 3,
    staticGenerationMaxConcurrency: 2,
  },
  // Content files (content/<protocol>/*.yaml, the strings a prose writer
  // edits) are parsed at build time into the module's data. Turbopack (the
  // default for dev and build) reads `turbopack.rules`; the `webpack` function
  // serves `next build --webpack`.
  turbopack: {
    rules: {
      "*.yaml": {
        loaders: [path.join(process.cwd(), "scripts/yaml-loader.cjs")],
        as: "*.js",
      },
    },
  },
  webpack(config: { module: { rules: unknown[] } }) {
    config.module.rules.push({
      test: /\.yaml$/,
      type: "javascript/auto",
      use: [{ loader: path.join(process.cwd(), "scripts/yaml-loader.cjs") }],
    });
    return config;
  },
  // A Liquity V2 event's raw Markdown (rails-ops TO-DO-ui-jobs 287): the public
  // path `…/event/<eventId>.md` is served by the route handler under the
  // event's segment, since an App Router segment cannot carry a suffix. Before
  // the file system, so the `[eventId]` page never takes the path.
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/ethereum/liquity-v2/trove/:collateralType/:troveId/event/:eventId([^/]+)\\.md",
          destination: "/ethereum/liquity-v2/trove/:collateralType/:troveId/event/:eventId/markdown",
        },
        // A CoW trade's raw Markdown (ui-jobs 988), the same way.
        {
          source: "/ethereum/cow/:wallet/event/:eventId([^/]+)\\.md",
          destination: "/ethereum/cow/:wallet/event/:eventId/markdown",
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  // rails-ops decision 0060: another site learns the origin, never the path
  // (Rails URLs carry wallet addresses).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }],
      },
      // The open pages are served from Vercel's cache (ui-jobs 970; Miles, 6 Dec 2026):
      // an explorer's index and its sections, the protocol roster, and the market, asset
      // and vault pages. They render per request (force-dynamic, filters in the query)
      // and read no cookie, so one answer serves every reader of the same URL for a
      // minute, and a stale one for at most five more while the next renders (a failed
      // read renders as a 200 notice, so its copy must not last). The query and the
      // router's prefetch headers stay in the cache key. Pages keyed by a wallet or a
      // position are not listed (lib/shared/crawl-rules.ts).
      ...OPEN_PAGE_SOURCES.map((source) => ({
        source,
        headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=60, stale-while-revalidate=300" }],
      })),
    ];
  },
  async redirects() {
    return [
      // sBOLD moved out of Liquity V2 to /ethereum/vaults/sbold (ui-jobs 765).
      { source: "/ethereum/liquity-v2/sbold", destination: "/ethereum/vaults/sbold", permanent: true },
      {
        source: "/ethereum/liquity-v2/sbold/:path*",
        destination: "/ethereum/vaults/sbold/:path*",
        permanent: true,
      },
      // Legacy explorer paths — collapsed to a single hop to the new canonical
      // /liquity-v2/trove/... rather than chaining through the intermediate
      // /trove/... URL.
      {
        source: "/explorer/trove/:troveId/:branch(ETH)",
        destination: "/ethereum/liquity-v2/trove/WETH/:troveId",
        permanent: true,
      },
      {
        source: "/explorer/trove/:troveId/:branch",
        destination: "/ethereum/liquity-v2/trove/:branch/:troveId",
        permanent: true,
      },
      {
        source: "/explorer",
        destination: "/",
        permanent: true,
      },
      // The saved items page moved from /bookmarks (ui-jobs 652); a `?tab=`
      // query rides along.
      {
        source: "/bookmarks",
        destination: "/saved-views",
        permanent: true,
      },
      // Status is one page per chain, as coverage is; the bare path opens
      // Ethereum's (rails-ops ui-jobs 583).
      {
        source: "/status",
        destination: "/status/ethereum",
        permanent: false,
      },
      // Coverage is one page per chain; the bare path opens Ethereum's.
      // Temporary, so a chain chooser can take /coverage later.
      {
        source: "/coverage",
        destination: "/coverage/ethereum",
        permanent: false,
      },
      // Mono-rails move: /trove/[c]/[id] now lives under /liquity-v2/trove/...
      {
        source: "/trove/:collateralType/:troveId",
        destination: "/ethereum/liquity-v2/trove/:collateralType/:troveId",
        permanent: true,
      },
      // The old site's listing query keys (?ownerAddress=, ?wallet=, …) → the
      // param the listing reads. Ahead of the prefix table, which would forward
      // the query untouched and land the visitor on the unfiltered list.
      ...legacyListingQueryRedirects(),
      { source: "/troves", destination: "/ethereum/liquity-v2", permanent: true },
      // Wallet view is the filtered listing, not a dedicated route. Anyone
      // landing on /liquity-v2/[wallet] (legacy bookmarks, the wallet pill
      // before this change) gets sent to /liquity-v2?q=… — the listing's
      // single search param (`q`), read centrally by the shared driver; both
      // `parseTroveSearch` and `parseAaveV4Search` discriminate address vs
      // `.eth` from that one param, so the ENS form collapses onto `q` too.
      // We match two shapes — 0x address or .eth ENS — so the trove subtree
      // (/liquity-v2/trove/...) and other future children aren't caught by the
      // redirect. Anything else 404s, which is fine: only addresses and ENS
      // names ever lived at this depth.
      {
        source: "/liquity-v2/:slug(0x[0-9a-fA-F]{40})",
        destination: "/ethereum/liquity-v2?q=:slug",
        permanent: true,
      },
      {
        source: "/liquity-v2/:slug([^/]+\\.eth)",
        destination: "/ethereum/liquity-v2?q=:slug",
        permanent: true,
      },
      // Aave V4: same pattern, same single `q` param. The
      // /aave-v4/spoke/[spoke]/[wallet] detail tree is deeper (three extra
      // segments) so it doesn't collide with these single-segment matchers.
      {
        source: "/aave-v4/:slug(0x[0-9a-fA-F]{40})",
        destination: "/ethereum/aave-v4?q=:slug",
        permanent: true,
      },
      {
        source: "/aave-v4/:slug([^/]+\\.eth)",
        destination: "/ethereum/aave-v4?q=:slug",
        permanent: true,
      },
      // rails.finance had per-hub pages (/aave-v4/hubs/core, …/core/bluechip);
      // this project has only the hubs index. A hub or hub/spoke the tables
      // above know goes to the listing filtered to it; anything else under
      // /hubs lands on the index — one hop either way, ahead of the prefix table.
      ...aaveV4HubRedirects(),
      {
        source: "/aave-v4/hubs/:path+",
        destination: "/ethereum/aave-v4/hubs",
        permanent: true,
      },
      {
        source: "/ethereum/aave-v4/hubs/:path+",
        destination: "/ethereum/aave-v4/hubs",
        permanent: true,
      },
      // Compound V3 moved from a single per-wallet page (/compound/[wallet],
      // which stacked all of a wallet's markets) to per-(market, wallet) pages
      // (/compound/[market]/[wallet]) — the Aave V4 spoke model. The wallet view
      // is now the filtered listing, so a bare /compound/0xADDR bookmark goes to
      // /compound?q=ADDR (q is the listing's search param — see decodeListFilters).
      // The two-segment detail tree (/compound/<market>/<wallet>) is deeper, so
      // it doesn't collide; the static /compound/markets wins over the [market]
      // dynamic segment; anything else at this single-segment depth 404s (only
      // addresses ever lived here — Comet has no ENS owner view).
      {
        source: "/compound/:slug(0x[0-9a-fA-F]{40})",
        destination: "/ethereum/compound-v3?q=:slug",
        permanent: true,
      },
      // "How It Works" merged into About. /about is a page again (ui-jobs 475),
      // so the retired page's bookmarks land there.
      {
        source: "/how-it-works",
        destination: "/about",
        permanent: true,
      },
      // An f(x) position sits at /ethereum/fx/<pool>-<id>; a /positions/
      // segment in front of the slug (the shape other explorers use) lands
      // on it.
      {
        source: "/ethereum/fx/positions/:slug((?:wsteth|wbtc)-\\d+)",
        destination: "/ethereum/fx/:slug",
        permanent: false,
      },
      // ── The chain moved into the path (rails-ops decision 0016) ──
      // Every explorer used to sit at `/<id>`; it now sits at `/<chain>/<slug>`.
      // preview.rails.finance is a demo, so breaking its URLs was accepted —
      // but published share cards, the blog and the ops docs all still link the
      // old shapes, and the table below is derived from the same roster the app
      // routes off, so it costs a table rather than a decision per link.
      //
      // These come LAST. Next takes the first matching rule, so the specific
      // legacy rules above (a bare `/compound/0xADDR` → the filtered listing)
      // still win over the catch-all for the same prefix.
      //
      // A rule matches by SEGMENT, so `/compound/:path*` cannot catch
      // `/compound-v2/...` or `/compound-base/...`; each old id is its own first
      // segment and forwards on its own.
      //
      // A bare /polaris opens the testnet the site lists, so its redirect is
      // temporary; the new testnet's row waits until it is open.
      {
        source: "/polaris",
        destination: POLARIS_TESTNET_OPEN ? POLARIS_TESTNET_PATH : "/sepolia/polaris",
        permanent: false,
      },
      ...LEGACY_EXPLORER_PATHS.filter(([, to]) => to !== POLARIS_TESTNET_PATH || POLARIS_TESTNET_OPEN).flatMap(
        ([from, to]) => [
          { source: from, destination: to, permanent: true },
          { source: `${from}/:path*`, destination: `${to}/:path*`, permanent: true },
        ],
      ),
      // Aave V4 spoke URLs moved from `/aave-v4/spoke/Display%20Name/[wallet]`
      // to a kebab-case slug. The legacy → slug 308 is issued by the spoke page
      // (app/(app)/ethereum/aave-v4/spoke/[spoke]/[wallet]/page.tsx) rather than
      // here because Next's `redirects` matcher is case-insensitive — a
      // `source: "/aave-v4/spoke/Main/:wallet"` rule would also catch the
      // canonical lowercase `main` and self-loop.
      // Alchemix's overview page took the docs' word, markets, on 12 Nov 2026.
      { source: "/ethereum/alchemix/lines", destination: "/ethereum/alchemix/markets", permanent: true },
      { source: "/base/alchemix/lines", destination: "/base/alchemix/markets", permanent: true },
    ];
  },
};

export default nextConfig;
