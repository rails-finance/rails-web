// Which paths crawlers may fetch (rails-ops ui-jobs 970; Miles, 6 Dec 2026: "crawlers:
// open protocols, close wallets"). Protocol, market, reserve, vault, asset and explainer
// pages stay open. Every page keyed by one wallet, holder or position closes, with its
// event pages, its rail map and the api. app/robots.ts serves this list to every group.
//
// The patterns follow RFC 9309: `*` matches any run of characters, slashes included, and
// the longest matching rule wins. The list holds no Allow lines, so a crawler that takes
// the first match reads it the same way. A wallet segment is told from a static one by
// its `0x`, a trove, CDP or NFT id by its leading digit. scripts/test/crawl-rules.test.mjs
// walks the route tree and fails when a page keyed by a wallet or a position is left
// open, or when an open page is closed.
//
// The kings-cross Arbitrum feeder opens /arbitrum/{aave-v3,morpho,compound-v3}/<wallet>
// with a plain GET and never reads this file; its Firewall bypass is what keeps it in.

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
const NONZERO = DIGITS.slice(1);

/** Explorer roots whose next segment, when it starts with `0x`, is a wallet, a holder or a
 *  position: the holder view, or a position keyed by an address. */
const ADDRESS_ROOTS = [
  "/arbitrum/aave-v3",
  "/arbitrum/balancer-v3",
  "/arbitrum/compound-v3",
  "/arbitrum/euler-v2",
  "/arbitrum/morpho",
  "/arbitrum/pancakeswap-v3",
  "/arbitrum/uniswap-v3",
  "/arbitrum/uniswap-v4",
  "/base/aave-v3",
  "/base/aerodrome",
  "/base/compound-v3",
  "/base/euler-v2",
  "/base/fluid",
  "/base/moonwell",
  "/base/morpho",
  "/base/pancakeswap-v3",
  "/base/seamless",
  "/base/uniswap-v3",
  "/base/uniswap-v4",
  "/ethereum/aave-v3",
  "/ethereum/balancer-v3",
  "/ethereum/compound-v2",
  "/ethereum/cow",
  "/ethereum/dolomite",
  "/ethereum/frankencoin",
  "/ethereum/lido",
  "/ethereum/lido-lend",
  "/ethereum/liquity-v1",
  "/ethereum/llamalend",
  "/ethereum/maple",
  "/ethereum/moonwell",
  "/ethereum/morpho",
  "/ethereum/pendle",
  "/ethereum/pwn",
  "/ethereum/sky-savings",
  "/ethereum/spark",
  "/ethereum/uniswap-v3",
  "/ethereum/uniswap-v4",
];

/** Explorer roots whose next segment, when it starts with a digit, is a position id
 *  (a MakerDAO CDP, a Fluid NFT). `0` also covers a MakerDAO urn address. */
const NUMERIC_ROOTS = ["/ethereum/makerdao", "/ethereum/fluid"];

/** Liquity V2 forks: a trove at `<root>/<collateral>/<troveId>`. Only 1–9 lead (a trove
 *  id is a hash in decimal), because `assets/<0x token>` sits at the same depth. */
const TROVE_ROOTS = ["/ethereum/asymmetry", "/ethereum/ebisu", "/base/basedollar"];

/** Explorer roots where every page two segments down is a position, `<root>/<key>/<id>`
 *  with a numeric id: an Alchemix V3 position, a CDP on either Polaris testnet. */
const KEYED_NUMERIC_ROOTS = ["/ethereum/alchemix", "/base/alchemix", "/sepolia/polaris*"];

/** Compound V3's one-Comet position, `<root>/<market key>/<wallet>`, by chain. The keys
 *  are each catalog's (the test reads them from the catalog files). */
const COMPOUND_V3_MARKETS: Record<string, string[]> = {
  "/ethereum/compound-v3": ["usdc", "weth", "usdt"],
  "/base/compound-v3": ["usdc", "weth", "usds", "aero", "usdbc"],
  "/arbitrum/compound-v3": ["usdc", "usdce", "usdt", "weth"],
};

/** Segments that only ever lead to a wallet's or a position's page, wherever they sit. A
 *  listing at the bare segment (`…/stability-pool`, `…/reserve-loans`) has no trailing
 *  slash and stays open. */
const CLOSED_SEGMENTS = [
  "event",
  "map",
  "position",
  "trove",
  "stability-pool",
  "staking",
  "spoke",
  "redeemer",
  "peth",
  "reserve-loans",
  "transmuter",
];

export const CLOSED_PATHS: string[] = [
  "/api/",
  "/wallet/",
  "/export/",
  // Router payloads: prefetches and client navigations.
  "/*_rsc=",
  "/*.rsc",
  ...CLOSED_SEGMENTS.map((s) => `/*/${s}/`),
  // A vault holder: <vault>/<holder> under any vault roster, and sBOLD's holder.
  "/*/vaults/*/0x",
  "/ethereum/alchemix/v2/",
  ...ADDRESS_ROOTS.map((root) => `${root}/0x`),
  ...NUMERIC_ROOTS.flatMap((root) => DIGITS.map((d) => `${root}/${d}`)),
  ...TROVE_ROOTS.flatMap((root) => NONZERO.map((d) => `${root}/*/${d}`)),
  ...KEYED_NUMERIC_ROOTS.flatMap((root) => DIGITS.map((d) => `${root}/*/${d}`)),
  ...Object.entries(COMPOUND_V3_MARKETS).flatMap(([root, keys]) => keys.map((k) => `${root}/${k}/`)),
  // Morpho Blue on Ethereum takes a position id without its 0x: <marketId>-<wallet>.
  "/ethereum/morpho/*-0x",
  // f(x)'s position slug: <pool>-<id>.
  "/ethereum/fx/wsteth-",
  "/ethereum/fx/wbtc-",
];

/** The link-preview fetchers (ui-jobs 970; Miles, 6 Dec 2026: "970 with link previews").
 *  A shared position, map or event link must draw its card, so their group closes only the
 *  wallet page, exports, the api and router payloads. */
export const PREVIEW_AGENTS = [
  "Twitterbot",
  "facebookexternalhit",
  "Slackbot",
  "Discordbot",
  "LinkedInBot",
  "TelegramBot",
];

export const PREVIEW_CLOSED_PATHS: string[] = ["/api/", "/wallet/", "/export/", "/*_rsc=", "/*.rsc"];

/** The user-triggered fetchers (ui-jobs 1030; Miles, 14 Dec 2026: "yes, open 1030"). Each
 *  fetches one page on a person's request and feeds no index, so their group opens the
 *  wallet and position pages and closes the api, exports and router payloads. Their
 *  vendors' search crawlers and training crawlers keep CLOSED_PATHS. */
export const USER_FETCH_AGENTS = ["Claude-User", "ChatGPT-User", "Perplexity-User"];

export const USER_FETCH_CLOSED_PATHS: string[] = ["/api/", "/export/", "/*_rsc=", "/*.rsc"];

/** The open pages Vercel's cache serves (next.config.ts `headers()`), as Next route
 *  sources. crawl-rules.test.mjs fails when a page keyed by a wallet or a position
 *  matches one. */
const CHAIN = "/:chain(ethereum|base|arbitrum|sepolia)";
export const OPEN_PAGE_SOURCES = [
  "/protocols",
  `${CHAIN}/:protocol`,
  `${CHAIN}/:protocol/:section(info|markets|assets|branches|stability-pool|system|staking|hubs|pools|vaults|rates|book|reserve-loans|transmuter|cow-swaps)`,
  `${CHAIN}/:protocol/:section(markets|assets|pools|ilks)/:key`,
  `${CHAIN}/:protocol/markets/:loanToken/:marketId`,
  `${CHAIN}/:protocol/vaults/:vault(0x[0-9a-fA-F]{40})`,
  `${CHAIN}/:protocol/vaults/:section(info|positions)`,
];
