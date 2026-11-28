// Opens one detail page per family that draws a receipts scope, plus the
// Polaris pETH account page for the two test wallets, and reads what the dev
// coverage tripwire (components/shared/prov-coverage-tripwire.tsx, mounted by
// <ProvReceiptsScope> in components/shared/provenance.tsx) found there: every
// element it stamped `data-prov-uncovered`, and every `[prov-coverage]`
// console warning. Each page is one check, and it fails if either is
// non-empty; the detail names the figure's text, where it sits, and the
// warning (ui-jobs 874: figure-level coverage comes from this sweep, while
// check:prov stays the file-level gate).
//
// DEV ONLY. The tripwire renders only when NODE_ENV !== "production", so a
// production build has no bookends (`[data-prov-tripwire]`) and nothing to
// read. Each page first looks for the bookends. When no page has them, every
// check reports SKIP and the run prints an INCOMPLETE line and exits 2, which
// run-all reads as SKIP (lib/run-outcome.mjs). When the bookends are on some
// pages but missing from one, that page FAILs: on a dev server, a page in this
// list without a scope has lost its scope or failed to draw its cards.
//
// WARM-UP. Each page is loaded once and discarded before the load that is
// read: a cold `next dev` serves a truncated first response (rails-ops
// reference/verifier-known-faults.md, "Load and environment"), which would
// read as figures missing their <Prov>.
//
// The pages, each a fixture another verifier already reads, follow.
//   liquity-v2 trove WETH/2977…   the shared PositionCard scope on a Liquity V2 trove (verify-event-share)
//   aave-v3 0xc593…               the shared PositionCard scope on an Aave-family account (verify-event-share, verify-card-tabs)
//   compound-v3 usdc/0xd51c…      the PositionCard scope on a Comet account (verify-event-share)
//   base/morpho 0xd13d…/0x9103…   the PositionCard scope on Base, a second chain (verify-event-share)
//   llamalend 0x100d…/0xe32a…     the detail page verify-unscoped-prov sweeps (verify-event-share)
//   makerdao 0x226e…              the PositionCard scope on a CDP vault (verify-event-share)
//   fluid 11044                   the PositionCard scope on a Fluid NFT position (verify-event-share)
//   frankencoin 0x6377…           the PositionCard scope on a Frankencoin position (verify-event-share)
//   pwn 0x0598…?loan=20           the PositionCard scope on a PWN loan (verify-event-share)
//   aave-v4 spoke/main/0x7eac…    aave-v4-spoke-view's own scope (verify-event-share)
//   sky-savings 0xef42…           the app/** position-view's own scope, which check:prov did not scan before 874 (verify-anatomy-codes)
//   alchemix eth-alusd/1221       alchemist-position-view's own scope (verify-no-blank-spine)
//   maple 0xd2f8…                 the Maple pool position (verify-event-share)
//   fx wsteth-249                 the f(x) position with its drift panel's scope (verify-event-share)
//   polaris usdp/166              the Polaris position page (verify-event-share)
//   pETH 0x38d7…                  the pETH account, whose map and places draw their own scopes (fixture map-38d7.json)
//   pETH 0xc513…                  the second test wallet's pETH account (fixture map-c513.json)
//
// Usage (a dev server; run-all starts `next dev` and passes BASE):
//   BASE=http://localhost:3000 node scripts/verify/verify-prov-coverage.mjs
//   ONLY=peth node …                 (substring filter on the path; run-all passes FIXTURES= as ONLY)
//   LOCAL_ONLY=1 node …              (the browser aborts every request off BASE's host and every
//                                     /api/ request: a run on saved fixtures that reads nothing live)
//
// To see it fail, take the <Prov> off one figure inside a scope (for example
// a figure in components/protocol/polaris/polaris-peth-places.tsx) and re-run
// with ONLY=peth: that page FAILs and names the figure.

import { chromium } from "playwright";

const BASE = (process.env.BASE ?? "http://localhost:3000").replace(/\/$/, "");
const LOCAL_ONLY = process.env.LOCAL_ONLY === "1";
const ALL_PAGES = [
  "/ethereum/liquity-v2/trove/WETH/29779854367542649123526514384205099621162281315544372345570836626121545773770",
  "/ethereum/aave-v3/0xc593352eefa7c45863525a3194870929fd6f5948",
  "/ethereum/compound-v3/usdc/0xd51c5283b8727206bf9be2b2db4e5673efaf519c",
  "/base/morpho/0xd13de0ab683e6b1eef10532759d9717b65d8a8bd/0x9103c3b4e834476c9a62ea009ba2c884ee42e94e6e314a26f04d312434191836",
  "/ethereum/llamalend/0x100daa78fc509db39ef7d04de0c1abd299f4c6ce/0xe32a8cf93af8661ec4708ef627b255801184ad2f",
  "/ethereum/makerdao/0x226ede73e2efae6a1acf4f162b8e28caee3aaeb4",
  "/ethereum/fluid/11044",
  "/ethereum/frankencoin/0x6377a63b2a8caa1db4190a5419d2dc9215d74a3f",
  "/ethereum/pwn/0x0598b250a99bd45155a6b9b04af2ee19a2e5fed0?loan=20",
  "/ethereum/aave-v4/spoke/main/0x7eac02864fbae93de38394a3e7b72a22e9b5fa09",
  "/ethereum/sky-savings/0xef42cf85be6adf3081ada73af87e27996046fe63",
  "/ethereum/alchemix/eth-alusd/1221",
  "/ethereum/maple/0xd2f8d420b06328b50b3593da1a60f362053aaa97",
  "/ethereum/fx/wsteth-249",
  "/sepolia/polaris/usdp/166",
  "/sepolia/polaris/peth/0x38d77e28865fe9a412a0fa5f5f12cbea1f25a704",
  "/sepolia/polaris/peth/0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2",
];
const PAGES = process.env.ONLY
  ? ALL_PAGES.filter((p) => process.env.ONLY.split(",").some((s) => p.includes(s.trim())))
  : ALL_PAGES;

// The tripwire sweeps 400 ms after the last DOM mutation; lazy sections mount
// after the load settles. This is how long the read waits after networkidle.
const SETTLE_MS = 2500;

const results = []; // { page, verdict: "PASS" | "FAIL" | "SKIP", detail }
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
if (LOCAL_ONLY) {
  const host = new URL(BASE).host;
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.host !== host || u.pathname.startsWith("/api/")) return route.abort();
    return route.continue();
  });
}
const page = await ctx.newPage();

let warnings = [];
page.on("console", (m) => {
  const t = m.text();
  if (t.includes("[prov-coverage]")) warnings.push(t.replace(/\s+/g, " ").slice(0, 300));
});

/** Where a stamped element sits: its tag and the nearest data-* hooks above it. */
const describeUncovered = () =>
  [...document.querySelectorAll("[data-prov-uncovered]")].map((el) => {
    const hooks = [];
    for (let n = el; n && hooks.length < 3; n = n.parentElement) {
      const a = [...n.attributes].find(
        (x) => x.name.startsWith("data-") && !x.name.startsWith("data-prov") && x.name !== "data-state",
      );
      if (a) hooks.push(a.value ? `[${a.name}="${a.value.slice(0, 40)}"]` : `[${a.name}]`);
    }
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    return `"${text}" <${el.tagName.toLowerCase()}> in ${hooks.reverse().join(" ") || "(no data-* hook above it)"}`;
  });

for (const p of PAGES) {
  // Warm-up load, discarded.
  try {
    await page.goto(BASE + p, { waitUntil: "load", timeout: 120_000 });
  } catch {
    /* the read below reports whatever this load hit */
  }
  warnings = [];
  let r;
  try {
    r = await page.goto(BASE + p, { waitUntil: "networkidle", timeout: 120_000 });
  } catch (e) {
    results.push({ page: p, verdict: "FAIL", detail: `did not load: ${String(e.message ?? e).split("\n")[0]}` });
    continue;
  }
  if (!r || r.status() >= 400) {
    results.push({ page: p, verdict: "FAIL", detail: `did not load: ${r ? `HTTP ${r.status()}` : "no response"}` });
    continue;
  }
  await page.waitForTimeout(SETTLE_MS);
  const bookends = await page.locator("[data-prov-tripwire]").count();
  if (bookends === 0) {
    results.push({ page: p, verdict: "SKIP", detail: "no tripwire bookends on the page" });
    continue;
  }
  const uncovered = await page.evaluate(describeUncovered);
  if (uncovered.length || warnings.length) {
    const parts = [];
    if (uncovered.length) parts.push(`${uncovered.length} uncovered: ${uncovered.join("; ")}`);
    if (warnings.length) parts.push(`${warnings.length} warning(s): ${warnings.join(" | ")}`);
    results.push({ page: p, verdict: "FAIL", detail: parts.join(" — ") });
  } else {
    const covered = await page.locator("[data-prov-covered]").count();
    results.push({
      page: p,
      verdict: "PASS",
      detail: `${bookends / 2} scope(s) swept, ${covered} figure(s) carry a <Prov>, nothing uncovered`,
    });
  }
}
await b.close();

// A page with no bookends is a skip only when no page had any (a production
// build). On a server where the tripwire is mounted, it is a page that lost
// its scope or drew none of its cards.
const armed = results.some(
  (r) => r.verdict === "PASS" || (r.verdict === "FAIL" && !r.detail.startsWith("did not load")),
);
for (const r of results) {
  if (r.verdict === "SKIP" && armed) {
    r.verdict = "FAIL";
    r.detail = "no receipts scope rendered (the tripwire is mounted on other pages, so this page lost its scope)";
  }
  console.log(`${r.verdict}  ${r.page}${r.detail ? ` — ${r.detail}` : ""}`);
}

const passed = results.filter((r) => r.verdict === "PASS").length;
const failed = results.filter((r) => r.verdict === "FAIL").length;
const skipped = results.filter((r) => r.verdict === "SKIP").length;
console.log("");
if (failed > 0) console.log(`${failed} FAILED (${passed}/${results.length} checks passed)`);
else if (skipped > 0)
  console.log(
    `INCOMPLETE — the dev prov tripwire is not mounted on any of ${skipped} page(s) (a production build?); run against next dev`,
  );
else console.log(`${passed}/${results.length} checks passed`);
process.exit(failed > 0 ? 1 : skipped > 0 ? 2 : 0);
