/**
 * Static gate: every position page is on the shared layout
 * (components/shared/position-page/position-page.tsx), on the list of those
 * still to move, or outside it with a reason.
 *
 * A position page is a route folder with an `event/[eventId]` page inside it.
 * A position route without event pages is not found here.
 * - MOVED: the route draws its family's page file, which draws `PositionPage`
 *   or, over it, `LendingPositionPage`, and neither imports the parts the shared page places (BY_THE_PAGE), nor
 *   draws a component whose file imports one. Read there: static `@/`
 *   imports of `.tsx` files, not relative ones, `next/dynamic` or `index.ts`.
 *   An event's address opens these pages, so MOVED and LANDING_ROUTES
 *   (lib/shared/event-landing.ts) name the same routes.
 *   Its fixture is traced into its function in next.config.ts.
 * - NOT_YET: still on its earlier layout. A route leaves this list when it
 *   moves; none joins it. A position route on no list fails.
 * - A route on a paused chain (PAUSED_CHAINS) is not moved while it is paused.
 *
 * And every position listing (a file drawing `ChainTruthListingPage`) hands
 * its rows to the shared table (components/shared/positions-table.tsx), or is
 * on ON_CARDS with a reason, or on a paused chain. A listing on the table
 * imports no position card and no `DataTable`.
 *
 * `DRAW=1 BASE=http://localhost:3000 node scripts/check-shared-pages.mjs` also
 * draws each moved page's fixture at three widths with its live reads blocked.
 *
 *   node scripts/check-shared-pages.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHAINS, PAUSED_CHAINS } from "../lib/shared/chains.ts";
import { LANDING_ROUTES, eventLands } from "../lib/shared/event-landing.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APP = path.join(ROOT, "app", "(app)");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

/** What only the shared page draws. */
const BY_THE_PAGE = [
  "LifetimeFlowsPanel",
  "LifetimeFlowsScrubber",
  "ChainTruthTimeline",
  "EventPaneRoot",
  "PaneStrip",
  "PaneSplit",
];

/** route → the family's page file, its component, its fixture address and the
 *  tabs its pane has on the fixture's latest reading. A side has a tab where
 *  the sample holds several assets on it; a page with no debt has none.
 *  `phoneTabs`: the ones it adds on a phone. */
const MOVED = {
  "sepolia/polaris/[market]/[id]": {
    file: "components/protocol/polaris/position-page.tsx",
    component: "CdpPage",
    fixture: "/sepolia/polaris/usdp/2420?fixture=sample",
    tabs: ["Overview", "Risk and limits"],
  },
  "ethereum/liquity-v1/[wallet]": {
    file: "components/protocol/liquity-v1/position-page.tsx",
    component: "LiquityV1PositionPage",
    fixture: "/ethereum/liquity-v1/0x5a7e000000000000000000000000000000000001?fixture=sample",
    tabs: ["Overview", "Risk and limits"],
  },
  "ethereum/ebisu/[collateralType]/[troveId]": {
    file: "components/protocol/liquity-fork/position-page.tsx",
    component: "LiquityForkPositionPage",
    fixture:
      "/ethereum/ebisu/weETH/50000000000000000000000000000000000000000000000000000000000000000000000000001?fixture=sample",
    tabs: ["Overview", "Risk and limits"],
  },
  "ethereum/asymmetry/[collateralType]/[troveId]": {
    file: "components/protocol/liquity-fork/position-page.tsx",
    component: "LiquityForkPositionPage",
    fixture:
      "/ethereum/asymmetry/tBTC/50000000000000000000000000000000000000000000000000000000000000000000000000003?fixture=sample",
    tabs: ["Overview", "Risk and limits"],
  },
  "ethereum/aave-v3/vaults/[vault]/[holder]": {
    file: "components/vaults/vault-holder-position-page.tsx",
    component: "VaultHolderPositionPage",
    fixture:
      "/ethereum/aave-v3/vaults/0xe1753f2e00940cc31213dd92013cf019dfe4ca1d/0x926bf90196781cf2161535d48af542889cac4d2e?fixture=sample",
    tabs: ["Overview"],
  },
  "ethereum/pendle/[wallet]/[market]": {
    file: "components/protocol/pendle/position-page.tsx",
    component: "PendlePositionPage",
    fixture:
      "/ethereum/pendle/0x9e4d1e0000000000000000000000000000000001/0x9e4d1e00000000000000000000000000000000a1?fixture=sample",
    tabs: ["Overview"],
  },
  "ethereum/uniswap-v3/position/[id]": {
    file: "components/protocol/uniswap/position-page.tsx",
    component: "UniswapPosition",
    fixture: "/ethereum/uniswap-v3/position/900001?fixture=sample",
    tabs: ["Overview"],
  },
  "ethereum/uniswap-v4/position/[id]": {
    file: "components/protocol/uniswap/position-page.tsx",
    component: "UniswapPosition",
    fixture: "/ethereum/uniswap-v4/position/900004?fixture=hook",
    tabs: ["Overview"],
  },
  "ethereum/balancer-v3/position/[pool]/[wallet]": {
    file: "components/protocol/balancer/position-page.tsx",
    component: "BalancerPosition",
    fixture:
      "/ethereum/balancer-v3/position/0xba1a0ce3000000000000000000000000000000a1/0xba1a0ce300000000000000000000000000000001?fixture=sample",
    tabs: ["Overview"],
  },
  "ethereum/yearn/vaults/[vault]/[holder]": {
    file: "components/vaults/vault-holder-position-page.tsx",
    component: "VaultHolderPositionPage",
    fixture:
      "/ethereum/yearn/vaults/0x310b7ea7475a0b449cfd73be81522f1b88efafaa/0xb634316e06cc0b358437cbadd4dc94f1d3a92b3b?fixture=sample",
    tabs: ["Overview"],
  },
  "ethereum/morpho/vaults/[vault]/[holder]": {
    file: "components/vaults/vault-holder-position-page.tsx",
    component: "VaultHolderPositionPage",
    fixture:
      "/ethereum/morpho/vaults/0xfbc84dbfaa2196853fdb6cae52ef8f56dd76770a/0xf06016d822943c42e3cb7fc3a6a3b1889c1045f8?fixture=sample",
    tabs: ["Overview"],
  },
  "ethereum/liquity-v2/stability-pool/[collateralType]/[wallet]": {
    file: "components/protocol/liquity/sp-position-page.tsx",
    component: "SpDepositPositionPage",
    fixture: "/ethereum/liquity-v2/stability-pool/WETH/0x5a7e00000000000000000000000000000000d0e5?fixture=open",
    tabs: [],
  },
  "ethereum/ebisu/stability-pool/[collateralType]/[wallet]": {
    file: "components/protocol/liquity/sp-position-page.tsx",
    component: "SpDepositPositionPage",
    fixture: "/ethereum/ebisu/stability-pool/sUSDe/0x5a7e00000000000000000000000000000000d0e5?fixture=ebisu",
    tabs: [],
  },
  "ethereum/asymmetry/stability-pool/[collateralType]/[wallet]": {
    file: "components/protocol/liquity/sp-position-page.tsx",
    component: "SpDepositPositionPage",
    fixture: "/ethereum/asymmetry/stability-pool/tBTC/0x5a7e00000000000000000000000000000000d0e5?fixture=asymmetry",
    tabs: [],
  },
  "ethereum/liquity-v1/stability-pool/[wallet]": {
    file: "components/protocol/liquity/v1-pool-position-page.tsx",
    component: "LiquityV1PoolPositionPage",
    fixture: "/ethereum/liquity-v1/stability-pool/0x7a70f8b1c14328d2c75bd3a9b04a1d323d2dd9d2?fixture=deposit-open",
    tabs: [],
  },
  "ethereum/liquity-v1/staking/[wallet]": {
    file: "components/protocol/liquity/v1-pool-position-page.tsx",
    component: "LiquityV1PoolPositionPage",
    fixture: "/ethereum/liquity-v1/staking/0xcfb4dc9f61b6d61a2d91f60551d1b6d60e406c36?fixture=stake-open",
    tabs: [],
  },
  "ethereum/sky-savings/[holder]": {
    file: "components/protocol/sky-savings/position-page.tsx",
    component: "SkySavingsPositionPage",
    fixture: "/ethereum/sky-savings/0x5a7e00000000000000000000000000000000c0de?fixture=sample",
    tabs: [],
  },
  "ethereum/aave-v3/[wallet]": {
    file: "components/protocol/aave-v3/position-page.tsx",
    component: "AaveV3PositionPage",
    fixture: "/ethereum/aave-v3/0x1111111111111111111111111111111111111111?market=prime&fixture=sample",
    tabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
  },
  "ethereum/morpho/[positionId]": {
    file: "components/protocol/morpho/position-page.tsx",
    component: "MorphoPositionPage",
    fixture:
      "/ethereum/morpho/f1c7f1c7f1c7f1c7f1c7f1c7f1c7f1c7f1c7f1c7f1c7f1c7f1c7f1c7f1c7f1c7-0x2222222222222222222222222222222222222222?fixture=sample",
    tabs: ["Overview", "Risk and limits"],
  },
  "ethereum/makerdao/[vault]": {
    file: "components/protocol/makerdao/position-page.tsx",
    component: "MakerdaoPositionPage",
    fixture: "/ethereum/makerdao/99999999?fixture=sample",
    tabs: ["Overview", "Risk and limits"],
  },
  "ethereum/compound-v2/[wallet]": {
    file: "components/protocol/compound-v2/position-page.tsx",
    component: "CompoundV2PositionPage",
    fixture: "/ethereum/compound-v2/0x1111111111111111111111111111111111111111?fixture=sample",
    tabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
  },
  "ethereum/aave-v4/spoke/[spoke]/[wallet]": {
    file: "components/protocol/aave-v4/position-page.tsx",
    component: "AaveV4PositionPage",
    fixture: "/ethereum/aave-v4/spoke/main/0x1111111111111111111111111111111111111111?fixture=sample",
    tabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
  },
  "ethereum/moonwell/[wallet]": {
    file: "components/protocol/moonwell/position-page.tsx",
    component: "MoonwellPositionPage",
    fixture: "/ethereum/moonwell/0x1111111111111111111111111111111111111111?fixture=sample",
    tabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
  },
  "ethereum/dolomite/[owner]/[accountNumber]": {
    file: "components/protocol/dolomite/position-page.tsx",
    component: "DolomitePositionPage",
    fixture: "/ethereum/dolomite/0x1111111111111111111111111111111111111111/101?fixture=sample",
    tabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
  },
  "ethereum/compound-v3/[market]/[wallet]": {
    file: "components/protocol/compound/position-page.tsx",
    component: "CompoundV3PositionPage",
    fixture: "/ethereum/compound-v3/usdc/0x1111111111111111111111111111111111111111?fixture=sample",
    tabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
  },
  "ethereum/alchemix/[lineKey]/[tokenId]": {
    file: "components/protocol/alchemix/position-page.tsx",
    component: "AlchemixPositionPage",
    fixture: "/ethereum/alchemix/eth-alusd/99999901?fixture=sample",
    tabs: ["Overview", "Risk and limits"],
  },
  "ethereum/alchemix/transmuter/[lineKey]/[nftId]": {
    file: "components/protocol/alchemix/transmuter-position-page.tsx",
    component: "TransmuterPositionPage",
    fixture: "/ethereum/alchemix/transmuter/eth-alusd/99999902?fixture=sample",
    tabs: [],
  },
  "ethereum/alchemix/v2/[lineKey]/[account]": {
    file: "components/protocol/alchemix/v2-position-page.tsx",
    component: "AlchemixV2PositionPage",
    fixture: "/ethereum/alchemix/v2/eth-alusd-v2/0x1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a?fixture=sample",
    tabs: [],
  },
  "ethereum/fluid/[nft]": {
    file: "components/protocol/fluid/position-page.tsx",
    component: "FluidPositionPage",
    fixture: "/ethereum/fluid/1309?fixture=sample",
    tabs: ["Overview", "Risk and limits"],
  },
  "ethereum/fx/[position]": {
    file: "components/protocol/fx/position-page.tsx",
    component: "FxPositionPage",
    fixture: "/ethereum/fx/wsteth-243?fixture=sample",
    tabs: ["Overview", "Risk and limits"],
  },
  "ethereum/frankencoin/[position]": {
    file: "components/protocol/frankencoin/position-page.tsx",
    component: "FrankencoinPositionPage",
    fixture: "/ethereum/frankencoin/0x2f687af797203d8f88f2a3b1a5083c29077eca3e?fixture=sample",
    tabs: ["Overview", "Debt", "Risk and limits"],
  },
  "ethereum/maple/[wallet]": {
    file: "components/protocol/maple/position-page.tsx",
    component: "MaplePositionPage",
    fixture: "/ethereum/maple/0xf3047ca30c50406d0ee3aaebc2d0ccc949369148?fixture=position",
    tabs: [],
  },
  "ethereum/pwn/[wallet]": {
    file: "components/protocol/pwn/position-page.tsx",
    component: "PwnPositionPage",
    fixture: "/ethereum/pwn/0x6e54a4f2a9f4d6f43be903e1c0805f0943343784?fixture=position",
    tabs: ["Overview", "Risk and limits"],
  },
  "ethereum/lido/[wallet]": {
    file: "components/protocol/lido/position-page.tsx",
    component: "LidoPositionPage",
    fixture: "/ethereum/lido/0x1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d?fixture=sample",
    tabs: [],
  },
  "ethereum/lido-lend/[positionId]": {
    file: "components/protocol/lido-lend/position-page.tsx",
    component: "LidoLendPositionPage",
    fixture:
      "/ethereum/lido-lend/0xe4af8961b4e5a779b85d8c461be1007e4b78a7933976e0a5f23121682020de29-0xa1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1?fixture=sample",
    tabs: ["Overview", "Debt", "Risk and limits"],
  },
  "ethereum/llamalend/[controller]/[user]": {
    file: "components/protocol/llamalend/position-page.tsx",
    component: "LlamalendPositionPage",
    fixture:
      "/ethereum/llamalend/0x5a7e00000000000000000000000000000000c0de/0x2222222222222222222222222222222222222222?fixture=sample",
    tabs: ["Overview", "Risk and limits"],
  },
  "ethereum/spark/[wallet]": {
    file: "components/protocol/spark/position-page.tsx",
    component: "SparkPositionPage",
    fixture: "/ethereum/spark/0x5fa45fa45fa45fa45fa45fa45fa45fa45fa45fa4?fixture=sample",
    tabs: ["Overview", "Collateral", "Risk and limits"],
  },
  "ethereum/liquity-v2/trove/[collateralType]/[troveId]": {
    file: "components/protocol/liquity/position-page.tsx",
    component: "LiquityV2PositionPage",
    fixture:
      "/ethereum/liquity-v2/trove/WETH/57228966341512061908985274207211512111162420314779418851212324383508694715833?fixture=runs",
    tabs: ["Overview", "Risk and limits"],
    phoneTabs: ["Map"],
  },
};

const NOT_YET = [
  "sepolia/polaris/peth/[address]",
  "sepolia/polaris/reserve-loans/[id]",
  "sepolia/polaris/stability-pool/[market]/[id]",
];

/** A second testnet's route folder, whose route files name their record and
 *  draw the first one's pages (scripts/test/polaris-testnet-closed.test.mjs). */
const TWINS = { "sepolia/polaris-testnet": "sepolia/polaris" };

/** Not positions this layout suits. */
const OUTSIDE = {
  "ethereum/cow/[wallet]": "An account's swaps: no balance to chart.",
};

const NO_PAIR = "Deposits: no borrowed side.";
/** The listings whose rows draw as cards. */
const ON_CARDS = {
  "app/(app)/ethereum/aave-v3/vaults/(views)/positions/vault-positions-listing.tsx": NO_PAIR,
  "app/(app)/ethereum/lido-lend/(views)/lido-lend-listing.tsx":
    "An account's borrow and its lend in one market, on one row.",
  "app/(app)/ethereum/liquity-v1/(views)/stability-pool/sp-listing.tsx": NO_PAIR,
  "app/(app)/ethereum/liquity-v1/(views)/staking/staking-listing.tsx": NO_PAIR,
  "app/(app)/ethereum/maple/(views)/maple-listing.tsx": NO_PAIR,
  "app/(app)/ethereum/pwn/(views)/pwn-listing.tsx": "A loan between a lender and a borrower.",
  "app/(app)/ethereum/sky-savings/(views)/sky-savings-listing.tsx": NO_PAIR,
  "app/(app)/sepolia/polaris/(views)/reserve-loans/loan-listing.tsx":
    "The route does not return what the table states.",
  "app/(app)/sepolia/polaris/(views)/stability-pool/sp-listing.tsx": NO_PAIR,
  "components/protocol/alchemix/alchemix-listing.tsx": "The route does not return what the table states.",
  "components/protocol/alchemix/transmuter-listing.tsx": NO_PAIR,
  "components/protocol/alchemix/v2-listing.tsx": "A frozen debt whose collateral was swept.",
  "components/protocol/liquity/sp-deposit-listing.tsx": NO_PAIR,
};
/** Drawn by the Arbitrum listings alone. */
const PAUSED_PARTS = ["components/shared/arbitrum-positions-listing.tsx"];

const failures = [];
const fail = (route, why) => failures.push(`${route}: ${why}`);

const routes = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const next = path.join(dir, entry.name);
    if (entry.name === "event" && fs.existsSync(path.join(next, "[eventId]", "page.tsx")))
      routes.push(path.relative(APP, dir));
    else walk(next);
  }
};
walk(APP);
for (const [twin, of] of Object.entries(TWINS))
  for (const route of routes.filter((r) => r.startsWith(`${twin}/`))) {
    if (!routes.includes(route.replace(twin, of))) fail(route, `no such page under ${of}.`);
    routes.splice(routes.indexOf(route), 1);
  }

const pausedSlugs = new Set(PAUSED_CHAINS.map((id) => CHAINS[id].slug));
const isPaused = (route) => pausedSlugs.has(route.split("/")[0]);
const imported = (src, name) => new RegExp(`import[^;]*\\b${name}\\b[^;]*from`).test(src);

for (const route of routes) {
  const lists = [route in MOVED, NOT_YET.includes(route), route in OUTSIDE, isPaused(route)].filter(Boolean).length;
  if (lists === 0) fail(route, "a new position page: draw it with PositionPage and add it to MOVED.");
  if (lists > 1) fail(route, "on more than one list.");
}
for (const route of [...Object.keys(MOVED), ...NOT_YET, ...Object.keys(OUTSIDE)])
  if (!routes.includes(route)) fail(route, "listed, and no such position page. Take it off.");

for (const route of Object.keys(MOVED))
  if (!LANDING_ROUTES.includes(route))
    fail(route, "an event's address does not open this page: add it to LANDING_ROUTES (lib/shared/event-landing.ts).");
for (const route of LANDING_ROUTES)
  if (!(route in MOVED)) fail(route, "on LANDING_ROUTES (lib/shared/event-landing.ts) and not in MOVED.");
// Next draws `polaris/peth/…` by its folder; `polaris/[market]/…` matches it too.
for (const route of [...NOT_YET, ...Object.keys(OUTSIDE)])
  if (eventLands(`/${route.replace(/\[\w+\]/g, "x")}/event/x`))
    fail(route, "keeps its event page, and lib/shared/event-landing.ts takes its address for a moved page's.");

/** The route's files, its event page apart, and the page modules
 *  (components/protocol/<family>/pages/, and the Liquity forks' shared one) they
 *  build from. */
const routeSource = (route) => {
  const dir = path.join(APP, route);
  const own = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => fs.readFileSync(path.join(dir, f), "utf8"))
    .join("\n");
  const pages = (src) =>
    [...src.matchAll(/from "@\/(components\/protocol\/[^/"]+\/pages\/[^"]+|lib\/liquity-fork\/sp-pages)"/g)].map((m) =>
      read(`${m[1]}.tsx`),
    );
  const built = pages(own);
  return [own, ...new Set([...built, ...built.flatMap(pages)])].join("\n");
};
const SHARED = [
  "components/shared/position-page/position-page.tsx",
  "components/shared/position-page/lending-position-page.tsx",
];
/** The components a source draws, each with the file it is imported from. */
const drawnFrom = (src) =>
  [...src.matchAll(/^import (?!type )([^;]*?) from "@\/([^"]+)";/gm)].flatMap(([, names, spec]) => {
    const from = [`${spec}.tsx`, `${spec}/index.tsx`].find((f) => fs.existsSync(path.join(ROOT, f)));
    if (!from) return [];
    return [...names.matchAll(/\b[A-Z]\w*/g)].filter(([n]) => new RegExp(`<${n}\\b`).test(src)).map(([n]) => [n, from]);
  });
const traced = read("next.config.ts");
for (const [route, { file, component }] of Object.entries(MOVED)) {
  // A preview's function holds the fixture only where next.config.ts traces it.
  if (!new RegExp(`"/${route.replace(/[[\]]/g, "\\$&")}": \\[\\s*"\\./scripts/fixtures/`).test(traced))
    fail(
      route,
      "its fixture is not in next.config.ts's outputFileTracingIncludes, so `?fixture=` is a 404 on a preview.",
    );
  const src = routeSource(route);
  const page = read(file);
  if (!src.includes(`<${component}`)) fail(route, `does not draw ${component}.`);
  if (!/<(Lending)?PositionPage\b/.test(page)) fail(route, `${file} does not draw PositionPage.`);
  for (const name of BY_THE_PAGE)
    if (imported(src, name) || imported(page, name)) fail(route, `imports ${name}, which PositionPage draws.`);
  for (const [drawn, from] of [...drawnFrom(src), ...drawnFrom(page)]) {
    if (SHARED.includes(from) || from === file) continue;
    const has = BY_THE_PAGE.find((name) => imported(read(from), name));
    if (has) fail(route, `draws ${drawn}, whose file imports ${has}, which PositionPage draws.`);
  }
}
for (const route of NOT_YET)
  if (routes.includes(route) && /PositionPage\b/.test(routeSource(route)) && /position-page"/.test(routeSource(route)))
    fail(route, "draws the shared page: move it from NOT_YET to MOVED.");

const listings = ["app/(app)", "components"].flatMap((root) =>
  fs
    .readdirSync(path.join(ROOT, root), { recursive: true })
    .map((f) => `${root}/${f}`)
    .filter((f) => f.endsWith(".tsx") && /import[^;]*\bChainTruthListingPage\b/.test(read(f))),
);
const pausedListing = (f) => PAUSED_PARTS.includes(f) || isPaused(f.replace("app/(app)/", ""));
const onTable = listings.filter((f) => /^\s+table=\{/m.test(read(f)));
for (const f of listings) {
  if (!onTable.includes(f)) {
    if (!(f in ON_CARDS) && !pausedListing(f)) fail(f, "a position listing off the shared table: hand it `table`.");
    continue;
  }
  if (f in ON_CARDS) fail(f, "draws the shared table: take it off ON_CARDS.");
  const own = read(f).match(/from "@\/components\/[^"]*(position-card|PositionCard|data-table\/data-table)[^"]*"/);
  if (own) fail(f, `imports ${own[1]}; the shared table draws the rows.`);
}
for (const f of Object.keys(ON_CARDS)) if (!listings.includes(f)) fail(f, "listed, and no such listing. Take it off.");

if (process.env.DRAW && failures.length === 0) await draw();

if (failures.length) {
  console.error(failures.map((f) => `  ${f}`).join("\n"));
  console.error(`\nFAIL: ${failures.length} page(s) or listing(s) off the shared lists.`);
  process.exit(1);
}
const paused = routes.filter(isPaused).length;
console.log(
  `position pages: ${Object.keys(MOVED).length} on the shared layout, ${NOT_YET.length} not yet, ` +
    `${paused} on a paused chain, ${Object.keys(OUTSIDE).length} outside.`,
);
console.log(
  `position listings: ${onTable.length} on the shared table, ${Object.keys(ON_CARDS).length} on cards, ` +
    `${listings.filter((f) => pausedListing(f) && !onTable.includes(f)).length} on a paused chain.`,
);

async function draw() {
  const { chromium } = await import("playwright");
  const base = process.env.BASE ?? "http://localhost:3000";
  const browser = await chromium.launch();
  const jobs = Object.entries(MOVED).flatMap(([route, m]) => [390, 768, 1440].map((width) => ({ route, width, ...m })));
  for (const { route, width, fixture, tabs: always, phoneTabs = [] } of jobs) {
    const tabs = width < 768 ? [...always, ...phoneTabs] : always;
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(
      (u) => u.pathname.startsWith("/api/") || u.origin !== new URL(base).origin,
      (r) => (new URL(r.request().url()).searchParams.get("fixture") ? r.continue() : r.abort()),
    );
    const at = `${route} at ${width}`;
    const answer = await page.goto(base + fixture, { waitUntil: "domcontentloaded", timeout: 60_000 });
    if (answer?.status() !== 200) fail(at, `answered ${answer?.status()}.`);
    const placed = await page
      .waitForSelector("[data-position-page] [data-pane-at]", { timeout: 20_000 })
      .catch(() => null);
    if (!placed) fail(at, "no row is the page's place.");
    // The tabs settle once the reading's figures are drawn.
    const drawn = () =>
      [...document.querySelectorAll("[data-event-pane] [role=tab]")].map((t) => t.textContent.trim()).join(", ");
    await page
      .waitForFunction(`(${drawn})() === ${JSON.stringify(tabs.join(", "))}`, null, { timeout: 10_000 })
      .catch(async () => fail(at, `tabs [${await page.evaluate(drawn)}], not [${tabs.join(", ")}].`));
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) fail(at, `scrolls ${over}px sideways.`);
    for (const e of errors) fail(at, e);
    await page.close();
  }
  await browser.close();
}
