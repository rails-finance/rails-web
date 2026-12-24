// Live frontend verification for the market / system / pools views — the
// eighteen protocol-aggregate surfaces that read the protocol's own contracts
// at head rather than an index.
//
// Run: node scripts/verify/verify-market-view-caching.mjs [port]
// (run it from the repo root — node resolves `playwright` from there)
//
// These views are cached: thirteen render through the segment cache at ten
// minutes, and the four Aave-family pages fetch a market route that declares a
// ten-minute shared-cache TTL. The caching is only defensible because every one
// of them names the block it read at, so this verifier holds three things:
//
//   A. the block stamp renders — "Chain snapshot · [block icon] N" with a real
//      number, the sentence a cached render leans on to state its own age; on
//      a migrated product page the read stamp ("Read 10:12 UTC") carries the
//      block on its hook (`data-read-block`) and in its receipt;
//   B. the figures render — the page's own table is on the page and the
//      "Couldn't read the market from chain" state is not;
//   C. the four Aave-family market routes answer with a shared-cache TTL (on a
//      deployment: a second ask is a shared-cache HIT), and
//      the browser's own request for them carries no header that would order a
//      shared cache to skip it.

import { chromium } from "./lib/browser.mjs";
import { hostFetch, isOwnHost } from "./lib/host.mjs";
import { shownRoute, pausedReason } from "./lib/shown-chains.mjs";

const PORT = process.argv[2] ?? "3111";
const base = process.env.BASE ?? `http://localhost:${PORT}`;

/** The eighteen views. `wait` is a selector that only appears once the page's
 *  own figures are on screen — the four Aave-family pages fetch client-side, so
 *  their table arrives after first paint. */
const VIEWS = [
  // The overview (M4) draws three panels of three figures; its chain-snapshot
  // lines' block numbers, once counted here, are in the read stamp's receipt.
  { path: "/ethereum/aave-v3/markets", client: true, minFigures: 9 },
  { path: "/ethereum/spark/markets", client: true },
  { path: "/ethereum/compound-v2/markets" },
  // Compound V3's rosters (R1) draw one head per Comet, five figures each; the
  // collateral tables are on each Comet's page.
  { path: "/ethereum/compound-v3/markets" },
  { path: "/ethereum/dolomite/markets" },
  { path: "/ethereum/frankencoin/system" },
  // f(x)'s roster (R1) draws two pool heads of five figures; the tick table
  // that once filled this page is on each pool's page.
  { path: "/ethereum/fx/pools", minFigures: 8 },
  { path: "/ethereum/liquity-v1/system" },
  { path: "/ethereum/llamalend/markets" },
  { path: "/ethereum/makerdao/system" },
  { path: "/ethereum/maple/pools" },
  { path: "/ethereum/moonwell/markets" },
  { path: "/ethereum/morpho/markets" },
  { path: "/base/aave-v3/markets", client: true },
  { path: "/base/compound-v3/markets" },
  { path: "/base/moonwell/markets" },
  { path: "/base/morpho/markets" },
  { path: "/base/seamless/markets", client: true },
];

/** The market routes the four Aave-family pages read. */
const MARKET_ROUTES = [
  "/api/chain/aave-v3/market",
  "/api/chain/spark/market",
  "/api/chain/aave-v3-base/market",
  "/api/chain/seamless/market",
];
/** The page each market route serves, to tell which chain the route reads. */
const ROUTE_PAGE = {
  "/api/chain/aave-v3/market": "/ethereum/aave-v3/markets",
  "/api/chain/spark/market": "/ethereum/spark/markets",
  "/api/chain/aave-v3-base/market": "/base/aave-v3/markets",
  "/api/chain/seamless/market": "/base/seamless/markets",
};

// Views and routes on a paused chain (PAUSED_CHAINS) are paused; skip them.
const SHOWN_VIEWS = VIEWS.filter((v) => shownRoute(v.path));
const SHOWN_ROUTES = MARKET_ROUTES.filter((r) => shownRoute(ROUTE_PAGE[r]));
const pausedViews = VIEWS.filter((v) => !shownRoute(v.path)).map((v) => v.path);
const pausedRoutes = MARKET_ROUTES.filter((r) => !shownRoute(ROUTE_PAGE[r]));
if (pausedViews.length) console.log(pausedReason(`skipped ${pausedViews.length} views (${pausedViews.join(", ")})`));
if (pausedRoutes.length)
  console.log(pausedReason(`skipped ${pausedRoutes.length} market routes (${pausedRoutes.join(", ")})`));

const browser = await chromium.launch();
const page = await browser.newPage();

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

// Record what the browser actually sends for the market routes, so "the edge
// can serve this from cache" is measured rather than assumed.
const marketRequestHeaders = new Map();
page.on("request", (req) => {
  const u = new URL(req.url());
  if (MARKET_ROUTES.includes(u.pathname)) marketRequestHeaders.set(u.pathname, req.headers());
});

// ── A + B — every view names its block and renders its figures ───────────────
/** Formatted figures — a thousands-separated integer, a decimal, or a compact
 *  suffix. A view that read nothing renders its error copy and almost none. */
const FIGURE = /\d{1,3}(?:,\d{3})+|\d+\.\d+%?|\d+(?:\.\d+)?[KMB]\b/g;

for (const view of SHOWN_VIEWS) {
  await page.goto(`${base}${view.path}`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-skel-section="page-table"]', { timeout: 30000 }).catch(() => {});
  // A client-read product page's figures arrive with its read stamp.
  if (view.client) await page.waitForSelector("[data-read-stamp][data-read-block]", { timeout: 60000 }).catch(() => {});
  const text = await page.evaluate(() => document.body.innerText);

  // Non-greedy to the FIRST "block" after the stamp opens: several stamps name
  // a second block further along the same line (Morpho's roster census), and a
  // greedy match would read that one, or the word "block" in the prose.
  // The block is a BlockRef (`f245752`), whose icon puts a line break before
  // the number in innerText.
  const stamp = text.match(/Chain snapshot[^\n]*?\s*(?:block\s*)?(\d[\d,]{4,})/);
  // A migrated product page (ui-jobs 549/550) states the time of its read,
  // "Read 10:12 UTC", with the block on the stamp's hook and in its receipt.
  const readBlock = stamp
    ? null
    : await page
        .waitForSelector("[data-read-stamp][data-read-block]", { timeout: view.client ? 60000 : 1000 })
        .then((el) => el?.getAttribute("data-read-block"))
        .catch(() => null);
  const blockNumber = stamp ? Number(stamp[1].replace(/,/g, "")) : Number(readBlock ?? 0);
  check(
    `${view.path}: names the block it read at`,
    blockNumber > 1_000_000,
    stamp ? `block ${stamp[1]}` : readBlock ? `read stamp, block ${readBlock}` : "no stamp",
  );

  const figures = text.match(FIGURE)?.length ?? 0;
  const broke = /Couldn.t read the market from chain|could not be read from chain/i.test(text);
  check(
    `${view.path}: renders its figures`,
    figures >= (view.minFigures ?? 10) && !broke,
    `${figures} formatted figures`,
  );
}

// ── C — the market routes declare a shared-cache TTL ─────────────────────────
// Vercel's CDN takes `s-maxage` and `stale-while-revalidate` for itself and
// forwards "public" alone, so on a deployment the header cannot show the TTL.
// There the same address is asked for twice and the second answer must come
// from the shared cache (`x-vercel-cache` HIT or STALE); a local server's
// header still states the TTL.
for (const route of SHOWN_ROUTES) {
  const res = await hostFetch(`${base}${route}`);
  const cc = res.headers.get("cache-control") ?? "";
  const m = cc.match(/s-maxage=(\d+)/);
  if (res.headers.get("x-vercel-id")) {
    await res.arrayBuffer().catch(() => {});
    const said = [res.headers.get("x-vercel-cache") || "absent"];
    const cached = (r) => ["HIT", "STALE"].includes(r.headers.get("x-vercel-cache") ?? "");
    let again = await hostFetch(`${base}${route}`);
    said.push(again.headers.get("x-vercel-cache") || "absent");
    // Two edges can each answer a MISS once: one more ask, a second later.
    if (!cached(again)) {
      await again.arrayBuffer().catch(() => {});
      await new Promise((r) => setTimeout(r, 1000));
      again = await hostFetch(`${base}${route}`);
      said.push(again.headers.get("x-vercel-cache") || "absent");
    }
    check(
      `${route}: a repeated ask for the same address is answered from the shared cache`,
      cached(again),
      `x-vercel-cache ${said.join(" → ")} over ${said.length} asks; Cache-Control "${cc}"`,
    );
    const body = await again.json();
    check(`${route}: the cached body carries a block`, typeof body.blockNumber === "number" && body.blockNumber > 0);
    continue;
  }
  check(`${route}: declares a shared-cache TTL`, m !== null && Number(m[1]) >= 300, cc || "no Cache-Control");

  const body = await res.json();
  check(`${route}: the cached body carries a block`, typeof body.blockNumber === "number" && body.blockNumber > 0);
}

let skipped = 0;
for (const route of SHOWN_ROUTES) {
  // On our hosts the page's requests are routed to carry the bypass header, and
  // Playwright turns the cache off there, which adds the header this looks for.
  if (isOwnHost(base)) {
    skipped++;
    continue;
  }
  const headers = marketRequestHeaders.get(route);
  if (!headers) {
    console.log(`SKIP  ${route}: the browser never requested it in this run`);
    continue;
  }
  const cc = headers["cache-control"] ?? "";
  const pragma = headers["pragma"] ?? "";
  check(
    `${route}: the browser's request orders no shared cache to skip`,
    !/no-cache|no-store|max-age=0/.test(cc) && !/no-cache/.test(pragma),
    `cache-control: "${cc}" pragma: "${pragma}"`,
  );
}

await browser.close();
console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
if (failures === 0 && skipped) {
  console.log(
    `INCOMPLETE — every other check passed; the browser's own request for ${skipped} market routes is read on a local server alone`,
  );
  process.exit(2);
}
process.exit(failures === 0 ? 0 : 1);
