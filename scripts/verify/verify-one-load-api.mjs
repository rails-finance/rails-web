#!/usr/bin/env node
// One load of each Ethereum family's position page, and the /api reads it makes
// with no click: how many, how many distinct, which repeat, and how many go to
// the chain routes (`/api/chain/…`). A page opens on its pane's Chart tab, and
// Figures draws only once it is in view, so a read that waits for Figures is
// not in these counts; nor is the liquidation button's, which waits for a press.
//
// A page is held to LIMIT reads (30, run-all's API_LIMIT a view); the counts
// are printed whatever they are, as a table and as JSON with OUT=<file>. So that
// a page over 30 is counted and the run goes on, the browser's own stop
// (lib/browser.mjs, API_LIMIT) is raised to 100 here unless API_LIMIT is set.
// A page that did not load, landed elsewhere (the deployment's login), or was
// still reading after 90 s is NOT CHECKED, never a pass. So is one that made no
// /api read and states no position figure: with one stated, the server read everything.
//
// Two stops keep one bad family from spending the stage (manager, 25 Dec 2026):
// a page's 61st /api read is not sent and the page FAILs there (PAGE_MAX, 60),
// and once the run has sent TOTAL_MAX /api reads (475: stage 2's 500 less
// verify-lido-receipt-text's 25) the next is not sent, the families not yet
// loaded are named, and the run ends INCOMPLETE with what it had.
//
// The pages are fixed, one a family: those the 24 Dec pass loaded, and ones
// named elsewhere in the suite or in rails-ops for the families it did not. No
// listing is searched: Balancer, CoW, Lido and Uniswap open on a wallet field,
// and Pendle's and IPOR Fusion's lists link markets and vaults. IPOR Fusion has
// no position page, so a vault's stands for it. ONLY=aave-v3,lido runs those.
//
// Reads: 29 page loads, one a family, about 90 /api (27 Dec 2026) and at most 475. No chain
// read of the verifier's own.
//
// Usage: BASE=http://localhost:3000 [ONLY=…] [LIMIT=30] [OUT=counts.json] node scripts/verify/verify-one-load-api.mjs
import { writeFileSync } from "node:fs";
import { BASE } from "./lib/host.mjs";
import { shownRoute } from "./lib/shown-chains.mjs";
import { tally } from "./lib/tally.mjs";

process.env.API_LIMIT ??= "100";
const { chromium } = await import("./lib/browser.mjs");
const ORIGIN = new URL(BASE).origin;

const LIMIT = Number(process.env.LIMIT ?? 30);
const PAGE_MAX = Number(process.env.PAGE_MAX ?? 60);
const TOTAL_MAX = Number(process.env.TOTAL_MAX ?? 475);
/** Every /api read the run has sent. */
let spent = 0;
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",").map((s) => s.trim())) : null;

/** One position page a family, from the 24 Dec pass's loads or a page already named in the suite or rails-ops. */
const PAGES = [
  ["aave-v3", "/ethereum/aave-v3/0xc593352eefa7c45863525a3194870929fd6f5948"],
  ["aave-v4", "/ethereum/aave-v4/spoke/main/0x0e2ac680f55ee9bde7c778617c9c22ed2257e726"],
  ["alchemix", "/ethereum/alchemix/eth-alusd/1142"],
  [
    "asymmetry",
    "/ethereum/asymmetry/sUSDS/8309122898133156698498852897464396224593631760337811282458430493454418132410",
  ],
  [
    "balancer-v3",
    "/ethereum/balancer-v3/position/0x1ea5870f7c037930ce1d5d8d9317c670e89e13e3/0x66c0d9152209b51977047b9dc3b0b5bf2339b67c",
  ],
  ["compound-v2", "/ethereum/compound-v2/0x1a6bae20f70691ce1755a003c4560879b7798910"],
  ["compound-v3", "/ethereum/compound-v3/usdc/0x5b4a24501dcc7cf8cff580dbce4a2a50b7865ff1"],
  ["cow", "/ethereum/cow/0x854dea003f6d162dcc29b82758c58e3fb59fda4e"],
  [
    "dolomite",
    "/ethereum/dolomite/0xe6705fccaf951870ef24463c88a81f31610efba4/53264333596970428064010753932179380014364720754547549633613121572245119207273",
  ],
  ["ebisu", "/ethereum/ebisu/WBTC/75911241408635389930317354588378809432274724767733080584082611717827843647638"],
  ["fluid", "/ethereum/fluid/11044"],
  ["frankencoin", "/ethereum/frankencoin/0x6377a63b2a8caa1db4190a5419d2dc9215d74a3f"],
  ["fx", "/ethereum/fx/wsteth-249"],
  ["ipor-fusion", "/ethereum/ipor-fusion/vaults/0xc825779c89120eeef746c51130b362478e181d39"],
  ["lido", "/ethereum/lido/0x176f3dab24a159341c0509bb36b833e7fdd0a132"],
  [
    "lido-lend",
    "/ethereum/lido-lend/0xe4af8961b4e5a779b85d8c461be1007e4b78a7933976e0a5f23121682020de29-0x0c883bacaf927076c702fd580505275be44fb63e",
  ],
  ["liquity-v1", "/ethereum/liquity-v1/0x04ca2a945ccba92ca2443024c07c99f81e71547f"],
  [
    "liquity-v2",
    "/ethereum/liquity-v2/trove/WETH/91998959401774946496033093795820454578424389932352222738235979922199448562919",
  ],
  [
    "llamalend",
    "/ethereum/llamalend/0xa920de414ea4ab66b97da1bfe9e6eca7d4219635/0x538c8ec378fa4a27331c281ed7803a46fd17f566",
  ],
  ["makerdao", "/ethereum/makerdao/28699"],
  ["maple", "/ethereum/maple/0x68230e37b83fd2b586b51f3e58f6ed4a0689a4af"],
  ["moonwell", "/ethereum/moonwell/0x9781f72f15ff9d961f5b0aaf1d93b40c23905f05"],
  [
    "morpho",
    "/ethereum/morpho/a4774e3e693fff2ebd1dcbbd69b1b0a5b9bb0ccc753bfda5dd07bdac97c4818a-0x3b3bdaa4462851621818d2cebc835e077587147a",
  ],
  ["pendle", "/ethereum/pendle/0xc7f91d9f1a2609c89d600bacf38a21f09e77ddd8/0x34280882267ffa6383b363e278b027be083bbe3b"],
  ["pwn", "/ethereum/pwn/0x0598b250a99bd45155a6b9b04af2ee19a2e5fed0"],
  ["sky-savings", "/ethereum/sky-savings/0xef42cf85be6adf3081ada73af87e27996046fe63"],
  ["spark", "/ethereum/spark/0xf2b07a31316ee4eca5c14c5f237a9903b4806236"],
  ["uniswap-v3", "/ethereum/uniswap-v3/position/1083471"],
  ["uniswap-v4", "/ethereum/uniswap-v4/position/50101"],
];

const { check, skip, end } = tally();

/** Runs in the page: whether a position figure's value holds a number. The
 *  value is the figure's second child, after its label and the label's tip,
 *  less any tip or screen-reader text inside it. One still waiting, or "—"
 *  where its read failed, holds none. */
const statesFigure = () =>
  [...document.querySelectorAll("[data-first-view-figure], [data-topline-figure], [data-card-head]")].some((el) => {
    const value = el.children[1]?.cloneNode(true);
    for (const x of value?.querySelectorAll('[role="tooltip"], .sr-only') ?? []) x.remove();
    return /\d/.test(value?.textContent ?? "");
  });

/** Load a page once, no click, and return its /api reads once the network has
 *  been quiet for 3 s (at most 90 s after the load). */
async function oneLoad(ctx, path) {
  const page = await ctx.newPage();
  const reads = [];
  let last = Date.now();
  let stopped = null;
  // A read past a stop is not sent; the others go on to the context's own
  // handlers (the bypass, the browser's watch).
  await page.route(
    (url) => url.origin === ORIGIN && url.pathname.startsWith("/api/"),
    (route) => {
      if (reads.length >= PAGE_MAX) stopped ??= "page";
      else if (spent >= TOTAL_MAX) stopped ??= "total";
      if (stopped) return route.abort();
      const u = new URL(route.request().url());
      reads.push(u.pathname + u.search);
      spent++;
      last = Date.now();
      return route.fallback();
    },
  );
  const t0 = Date.now();
  const res = await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 180_000 }).catch(() => null);
  await page.waitForLoadState("load", { timeout: 60_000 }).catch(() => {});
  while (!stopped && Date.now() - last < 3_000 && Date.now() - t0 < 90_000) await page.waitForTimeout(500);
  const capped = !stopped && Date.now() - last < 3_000;
  const landed = new URL(page.url()).pathname;
  const figures = await page.evaluate(statesFigure);
  return { page, reads, status: res?.status() ?? null, landed, figures, capped, stopped, ms: Date.now() - t0 };
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
const rows = [];

const todo = PAGES.filter(([family]) => !ONLY || ONLY.has(family));
for (const [i, [family, path]] of todo.entries()) {
  if (spent >= TOTAL_MAX) {
    const rest = todo.slice(i).map(([f]) => f);
    skip(`${rest.join(", ")}: not loaded`, `the run's ${TOTAL_MAX} /api reads are spent`);
    break;
  }
  if (!shownRoute(path)) {
    skip(`${family}: ${path}`, "on a paused chain (PAUSED_CHAINS)");
    continue;
  }
  const { page, reads, status, landed, figures, capped, stopped, ms } = await oneLoad(ctx, path);
  await page.close();
  const counts = new Map();
  for (const r of reads) counts.set(r, (counts.get(r) ?? 0) + 1);
  const repeats = [...counts].filter(([, n]) => n > 1).map(([r, n]) => `${n}× ${r.slice(0, 90)}`);
  const chain = reads.filter((r) => r.startsWith("/api/chain/")).length;
  const row = { family, path, status, api: reads.length, distinct: counts.size, chain, repeats, ms };
  rows.push(row);
  console.log(
    `${family.padEnd(13)} ${String(reads.length).padStart(3)} /api, ${String(counts.size).padStart(3)} distinct, ${String(chain).padStart(2)} chain  ${(ms / 1000).toFixed(1)} s  ${path}`,
  );
  for (const r of repeats.slice(0, 4)) console.log(`      repeats: ${r}`);
  const want = new URL(path, "http://x").pathname;
  if (stopped === "page")
    check(`${family}: one load makes at most ${LIMIT} /api reads`, false, `over ${PAGE_MAX}: stopped there`);
  else if (stopped === "total")
    skip(`${family}: the page`, `the run's ${TOTAL_MAX} /api reads ran out during its load (${reads.length} counted)`);
  else if (status == null) skip(`${family}: the page`, "did not load");
  else if (status >= 400) skip(`${family}: the page`, `answered ${status}`);
  else if (landed !== want) skip(`${family}: the page`, `landed on ${landed}`);
  else if (reads.length === 0 && !figures)
    skip(`${family}: the page`, "made no /api read and states no position figure");
  else if (capped) skip(`${family}: the page`, "still reading 90 s after the load");
  else check(`${family}: one load makes at most ${LIMIT} /api reads`, reads.length <= LIMIT, `${reads.length}`);
}

await browser.close();
const total = rows.reduce((s, r) => s + r.api, 0);
console.log(
  `\n${rows.length} pages, ${total} /api in all, ${rows.reduce((s, r) => s + r.chain, 0)} to the chain routes`,
);
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(rows, null, 2) + "\n");
end();
