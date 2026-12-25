// Opens one detail page per family that draws a receipts scope, plus the
// Polaris pETH account page for the two test wallets, and reads what the dev
// coverage tripwire (components/shared/prov-coverage-tripwire.tsx, mounted by
// <ProvReceiptsScope> in components/shared/provenance.tsx) found there: every
// element it stamped `data-prov-uncovered`, and every `[prov-coverage]`
// console warning. Each page is one check. It fails if either is non-empty,
// and the detail names the figure's text, where it sits, and the warning. It
// also fails when its scopes hold no traced figure: an error state or an
// empty card gives the tripwire nothing to judge (ui-jobs 874: figure-level
// coverage comes from this sweep, while check:prov stays the file-level gate).
//
// A page with a pane beside its timeline (PANE_PAGES) portals its charts, its
// bars and the selected event's explanation and figures into the pane, which
// stands outside the tripwire's bookends. The script sweeps them with the
// tripwire's rule, its patterns read from its source: the charts with the bars
// over them, the price chart where Risk and limits holds it, and the figures
// over every tab under Figures, must each hold a traced figure, the explanation its words, and no part an untraced figure.
// The position today in full, under the overview, is opened and held to the
// same.
//
// DEV ONLY. The tripwire renders only when NODE_ENV !== "production", and so
// does <Prov>'s `data-prov-covered` stamp. When no page has either and React
// runs its production build, every check reports SKIP and the run prints an
// INCOMPLETE line and exits 2, which run-all reads as SKIP
// (lib/run-outcome.mjs). A page with traced figures but no bookends
// (`[data-prov-tripwire]`) is dev with the tripwire lost, and FAILs. Once any
// page shows it is dev (bookends, a traced figure or React's development
// build), a page with neither FAILs too.
//
// THE READ. Each page is loaded once and discarded before the load that is
// read: a cold `next dev` serves a truncated first response (rails-ops
// reference/verifier-known-faults.md, "Load and environment"), which would
// read as figures missing their <Prov>. The read load waits for React to
// hydrate the bookends, for the tripwire to stamp `data-prov-swept` on them,
// then for the DOM to go quiet for longer than its 400 ms debounce, so its
// last sweep has run. A page whose bookends never hydrate FAILs: dev's server
// HTML already holds the bookends and the covered stamps. Covered figures are
// counted between bookend pairs only: a `bounds={false}` scope
// (wallet-heading, section-sidebar) is never swept.
//
// The pages below are each a fixture another verifier reads.
//   liquity-v2 trove WETH/2977…   the shared PositionCard scope on a Liquity V2 trove (verify-event-share)
//   aave-v3 0xc593…               the shared PositionCard scope on an Aave-family account (verify-event-share, verify-card-tabs)
//   compound-v3 usdc/0xd51c…      the overview and the pane on a Comet account (verify-event-share)
//   base/morpho 0xd13d…/0x9103…   the PositionCard scope on Base, a second chain (verify-event-share)
//   llamalend 0x100d…/0xe32a…     the overview and the pane of the position verify-unscoped-prov sweeps (verify-event-share)
//   makerdao 0x226e…              the PositionCard scope on a CDP vault (verify-event-share)
//   fluid 11044                   the overview and the pane of a Fluid position (verify-event-share)
//   frankencoin 0x6377…           the overview and the pane on a Frankencoin position (verify-event-share)
//   pwn 0x0598…?loan=20           the PositionCard scope on a PWN loan (verify-event-share)
//   aave-v4 spoke/main/0x7eac…    the overview's and the pane's scopes (verify-event-share)
//   sky-savings 0xef42…           the app/** position-view's scope, which check:prov did not scan before 874 (verify-anatomy-codes)
//   alchemix eth-alusd/1221       the overview and the pane on an Alchemix V3 position (verify-no-blank-spine)
//   maple 0xd2f8…                 the Maple pool position (verify-event-share)
//   fx wsteth-249                 the f(x) position page (verify-event-share)
//   polaris usdp/166              the Polaris position page (verify-event-share)
//   pETH 0x38d7…                  the pETH account, whose map and places draw their scopes (saved answer: scripts/fixtures/polaris-peth/map-38d7.json)
//   pETH 0xc513…                  the second test wallet's pETH account (saved answer: map-c513.json)
//
// run-all runs it in three parts (SPLIT in run-all.mjs, by ONLY).
//
// Usage (a dev server; run-all starts `next dev` and passes BASE):
//   BASE=http://localhost:3000 node scripts/verify/verify-prov-coverage.mjs
//   ONLY=peth node …     (substring filter on the path; run-all passes FIXTURES= and its SPLIT parts as ONLY)
//   LOCAL_ONLY=1 node …  (the browser aborts its own requests off BASE's host and to /api/. The
//                         server's SSR reads still go out; for a run on saved answers, start the
//                         dev server with MAP_FIXTURE_DIR=<dir> holding <address>.json copies of
//                         the pETH fixtures (lib/polaris/peth-dev-cache.ts) and no RAILS_API_URL.
//                         Aborting /api/ narrows the sweep to what the server rendered: a section
//                         the browser loads itself is not drawn, so it is not read. Each PASS says so.)
//
// To see it fail, take the <Prov> off one figure inside a scope (for example
// `Figure` in components/protocol/polaris/polaris-peth-places.tsx) and re-run
// with ONLY=peth: that page FAILs and names the figure.

import { readFileSync } from "node:fs";
import { chromium } from "./lib/browser.mjs";
import {
  drawsPane,
  figureTabKeys,
  firstPaneRow,
  openFigureTab,
  openPaneTab,
  openPriceChart,
  openStanding,
  OVERVIEW_ONLY,
  PANE,
  paneBody,
  paneReadLands,
  selectRow,
  STANDING,
} from "./lib/event-pane.mjs";
import { shownRoute, pausedReason } from "./lib/shown-chains.mjs";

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
// A page on a paused chain (PAUSED_CHAINS) serves the paused page, so it is skipped before the
// run (it never enters `results`, so the tripwire INCOMPLETE below keeps its meaning).
const PAUSED_PAGES = PAGES.filter((p) => !shownRoute(p));
if (PAUSED_PAGES.length)
  console.log(pausedReason(`skipped ${PAUSED_PAGES.length} page(s) (${PAUSED_PAGES.join(", ")})`));
if (PAGES.length && PAGES.length === PAUSED_PAGES.length) {
  console.log("INCOMPLETE — every selected page is on a paused chain (PAUSED_CHAINS)");
  process.exit(2);
}

const LOAD_MS = 45_000; // per load; a typical run of 17 pages × 2 loads stays inside run-all's cap in three parts
const HYDRATE_MS = 20_000; // for React to reach the bookends
const QUIET_MS = 1_000; // no DOM change for this long: past the tripwire's 400 ms debounce
const SETTLE_CAP_MS = 20_000; // a page that never goes quiet is read at this point

/** An Aave V3 account's and a Maker vault's scopes hold the timeline's rows,
 *  which state no traced figure while shut: the overview and the pane's tabs
 *  are each held to one (readPane). */
const ROWS_UNTRACED = (p) => /^\/ethereum\/(aave-v3|makerdao)\//.test(p) && drawsPane(p);
/** The tripwire's patterns, off its source: a rename there is a crash here. */
const RULE = (() => {
  const src = readFileSync(new URL("../../components/shared/prov-coverage-tripwire.tsx", import.meta.url), "utf8");
  const stat = src.match(/^const STAT_RE = \/(.+)\/;$/m)?.[1];
  const skip = src.match(/^const SKIP = "(.+)";$/m)?.[1];
  const covered = src.match(/^const COVERED = "(.+)";$/m)?.[1];
  if (!stat || !skip || !covered)
    throw new Error("the tripwire's STAT_RE, SKIP and COVERED were not found in its source");
  return { stat, skip, covered };
})();

/** The overview over the timeline, which no tripwire scope holds: its
 *  headlines, summary and prices. */
const OVERVIEW = `:is([data-first-view-headlines], [data-first-view-summary], [data-latest-prices])${OVERVIEW_ONLY}`;
/** A slot of the pane. Its cards are all in the DOM and unhidden, so a tab is
 *  read by its slots' names. */
const slotOf = (name) => `${PANE} [data-pane-slot="${name}"]`;
/** The elements `parts` names, called `where` in what is found, under the
 *  tripwire's rule: the traced figures in them, and the figures no <Prov>
 *  covers. */
const sweepPane = ({ stat, skip, covered, parts, where }) => {
  const re = new RegExp(stat);
  const text = (el) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const slots = [...document.querySelectorAll(parts)].filter((s) => !s.closest("[hidden]"));
  const uncovered = [];
  let traced = 0;
  for (const slot of slots) {
    traced += slot.querySelectorAll("[data-prov-covered]").length;
    for (const el of slot.querySelectorAll("*")) {
      if (el.closest(skip) || el.closest("[hidden]") || !re.test(text(el))) continue;
      if (el.parentElement && re.test(text(el.parentElement))) continue;
      if (el.querySelector(covered)) continue;
      uncovered.push(`"${text(el)}" <${el.tagName.toLowerCase()}> in ${where}`);
    }
  }
  return { traced, uncovered };
};

/** The overview, the position today in full and each part of the pane, swept
 *  with the first lone event selected. `wrong` is empty where all is traced;
 *  `counts` for the PASS line. */
async function readPane(page) {
  const wrong = [];
  const counts = [];
  /** Sweep a part and count it; a part `needs` a traced figure. */
  const sweep = async (where, parts, needs = true) => {
    const { traced, uncovered } = await page.evaluate(sweepPane, { ...RULE, parts, where });
    counts.push(`${where} ${traced}`);
    if (needs && traced === 0) wrong.push(`${where} drew no traced figure`);
    if (uncovered.length) wrong.push(`${where}: ${uncovered.length} uncovered: ${uncovered.join("; ")}`);
    return traced;
  };
  await sweep("the overview", OVERVIEW);
  if (await openStanding(page, { timeout: 30_000 })) {
    await page.waitForTimeout(QUIET_MS);
    await sweep("the position today in full", STANDING, false);
  } else wrong.push("the position today in full never opened");
  const id = await firstPaneRow(page, 30_000);
  if (!id || !(await selectRow(page, id))) return { wrong: ["no event was selected in the pane"], counts };
  if (await openPaneTab(page, "chart", { timeout: 10_000 })) {
    await page.waitForTimeout(QUIET_MS);
    await sweep("the pane's charts and bars", `${slotOf("chart")}, ${slotOf("place")}`);
    // Where Risk and limits holds the price chart, its figures are swept there.
    if ((await page.locator(`${slotOf("risk")} [data-risk-price]`).count()) > 0) {
      if ((await openPriceChart(page, { timeout: 10_000 })) === "risk") {
        await page.waitForTimeout(QUIET_MS);
        await sweep("the price chart", slotOf("risk"));
      } else wrong.push("the price chart under Risk and limits never showed");
    }
  } else wrong.push("the pane's Chart tab never showed");
  if (!(await openPaneTab(page, "explanation", { timeout: 10_000 }))) {
    wrong.push("the pane's figures and explanation never showed");
    return { wrong, counts };
  }
  if (!(await paneReadLands(page, id, { timeout: 30_000 }))) wrong.push("the event's figures never landed");
  await page.waitForTimeout(QUIET_MS);
  // A rate change's explanation may state no figure of its own.
  await sweep("the explanation", slotOf("explanation"), false);
  const words = await paneBody(page, "explanation", id)
    .innerText()
    .catch(() => "");
  if ((words ?? "").trim() === "") wrong.push("the pane drew no explanation");
  // A part tab may say the event has none of its figures: the tabs together
  // hold a traced one.
  const tabs = await figureTabKeys(page);
  let traced = 0;
  for (const tab of tabs.length ? tabs : [null]) {
    if (tab && !(await openFigureTab(page, tab))) {
      wrong.push(`the ${tab} tab under Figures never showed`);
      continue;
    }
    if (tab) await page.waitForTimeout(QUIET_MS);
    traced += await sweep(tab ? `Figures, ${tab}` : "Figures", slotOf("figures"), false);
  }
  if (traced === 0) wrong.push("the event's figures hold no traced figure");
  return { wrong, counts };
}

const results = []; // { page, verdict: "PASS" | "FAIL" | "SKIP", detail, dev }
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

// Each console warning is tagged with the load whose document was committed
// when it arrived, so a late warning from the warm-up never counts.
let pendingLoad = 0;
let currentLoad = 0;
page.on("framenavigated", (f) => {
  if (f === page.mainFrame()) currentLoad = pendingLoad;
});
const warnings = [];
page.on("console", (m) => {
  const t = m.text();
  if (t.includes("[prov-coverage]")) warnings.push({ load: currentLoad, text: t.replace(/\s+/g, " ").slice(0, 300) });
});

/** Waits for hydration, then for the tripwire's sweep, then for a quiet DOM.
 *  Hydration: React has a fiber on a bookend (on any element when the page has
 *  none). Sweep: every bookend carries `data-prov-swept`, which
 *  ProvCoverageBounds stamps each time its sweep runs, so its effect has
 *  committed. Quiet: no DOM change for `quietMs`, longer than the 400 ms
 *  debounce, so a sweep that a late mutation queued has run too. */
const settle = ({ quietMs, capMs, hydrateMs }) =>
  new Promise((resolve) => {
    const t0 = performance.now();
    const fibred = (el) => Object.keys(el).some((k) => k.startsWith("__reactFiber"));
    const bookends = () => [...document.querySelectorAll("[data-prov-tripwire]")];
    const isHydrated = () => {
      const b = bookends();
      return b.length ? b.some(fibred) : [...document.querySelectorAll("body *")].slice(0, 200).some(fibred);
    };
    const state = { hydrated: false, swept: false, quiet: false };
    const waitHydrate = () => {
      if (isHydrated()) {
        state.hydrated = true;
        return waitSwept(performance.now());
      }
      if (performance.now() - t0 > hydrateMs) return resolve(state);
      setTimeout(waitHydrate, 100);
    };
    const waitSwept = (t1) => {
      const b = bookends();
      if (b.every((el) => el.hasAttribute("data-prov-swept"))) {
        state.swept = true;
        return waitQuiet();
      }
      if (performance.now() - t1 > capMs) return resolve(state);
      setTimeout(() => waitSwept(t1), 100);
    };
    const waitQuiet = () => {
      const t2 = performance.now();
      let last = t2;
      // The mutations the tripwire observes, which leave out its attribute stamps.
      const obs = new MutationObserver(() => (last = performance.now()));
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
      const tick = () => {
        const now = performance.now();
        if (now - last >= quietMs) return (obs.disconnect(), (state.quiet = true), resolve(state));
        if (now - t2 >= capMs) return (obs.disconnect(), resolve(state));
        setTimeout(tick, 100);
      };
      tick();
    };
    waitHydrate();
  });

/** What the read needs: bookend pairs, figures traced between them, traced figures page-wide, and the stamps. */
const readPage = () => {
  const ends = new Set();
  const inScopes = new Set();
  let pairs = 0;
  for (const start of document.querySelectorAll("[data-prov-tripwire]")) {
    if (ends.has(start)) continue;
    let sib = start.nextElementSibling;
    const between = [];
    while (sib && !sib.hasAttribute("data-prov-tripwire")) {
      between.push(sib);
      sib = sib.nextElementSibling;
    }
    if (!sib) continue;
    ends.add(sib);
    pairs++;
    for (const el of between) {
      if (el.matches("[data-prov-covered]")) inScopes.add(el);
      for (const c of el.querySelectorAll("[data-prov-covered]")) inScopes.add(c);
    }
  }
  const uncovered = [...document.querySelectorAll("[data-prov-uncovered]")].map((el) => {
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
  return {
    pairs,
    covered: inScopes.size,
    coveredAnywhere: document.querySelectorAll("[data-prov-covered]").length,
    // React's development build gives every fiber a `_debugOwner` field; the
    // production build has none. That marks a dev server on a page that drew
    // no <Prov> at all.
    reactDev: [...document.querySelectorAll("body *")].slice(0, 200).some((el) => {
      const k = Object.keys(el).find((x) => x.startsWith("__reactFiber"));
      return k ? "_debugOwner" in el[k] : false;
    }),
    uncovered,
  };
};

const started = Date.now();
for (const p of PAGES.filter(shownRoute)) {
  // Warm-up load, discarded.
  pendingLoad++;
  try {
    await page.goto(BASE + p, { waitUntil: "domcontentloaded", timeout: LOAD_MS });
  } catch {
    /* the read below reports whatever this load hit */
  }
  const readLoad = ++pendingLoad;
  let r;
  try {
    r = await page.goto(BASE + p, { waitUntil: "domcontentloaded", timeout: LOAD_MS });
  } catch (e) {
    results.push({ page: p, verdict: "FAIL", detail: `did not load: ${String(e.message ?? e).split("\n")[0]}` });
    continue;
  }
  if (!r || r.status() >= 400) {
    results.push({ page: p, verdict: "FAIL", detail: `did not load: ${r ? `HTTP ${r.status()}` : "no response"}` });
    continue;
  }
  const { hydrated, swept, quiet } = await page.evaluate(settle, {
    quietMs: QUIET_MS,
    capMs: SETTLE_CAP_MS,
    hydrateMs: HYDRATE_MS,
  });
  const { pairs, covered, coveredAnywhere, reactDev, uncovered } = await page.evaluate(readPage);
  const warned = warnings.filter((w) => w.load === readLoad).map((w) => w.text);
  const dev = pairs > 0 || coveredAnywhere > 0 || reactDev;
  const note = quiet ? "" : ` (the DOM was still changing after ${SETTLE_CAP_MS / 1000} s; read then)`;
  if (pairs > 0 && !hydrated) {
    // The bookends and the covered stamps are in dev's server HTML, so an
    // unhydrated page would otherwise read as swept and clean.
    results.push({
      page: p,
      verdict: "FAIL",
      detail: `bookends never hydrated in ${HYDRATE_MS / 1000} s; the tripwire did not run`,
      dev: true,
    });
  } else if (pairs > 0 && !swept) {
    results.push({
      page: p,
      verdict: "FAIL",
      detail: `the tripwire hydrated but did not sweep every scope in ${SETTLE_CAP_MS / 1000} s`,
      dev: true,
    });
  } else if (pairs === 0 && !hydrated) {
    // A production page hydrates; one that never does (an unhydrated error
    // shell on dev) would otherwise read as a production build.
    results.push({ page: p, verdict: "FAIL", detail: `page never hydrated in ${HYDRATE_MS / 1000} s`, dev });
  } else if (pairs === 0 && coveredAnywhere === 0) {
    results.push({ page: p, verdict: "SKIP", detail: "no tripwire bookends and no traced figure on the page", dev });
  } else if (pairs === 0) {
    results.push({
      page: p,
      verdict: "FAIL",
      detail: `${coveredAnywhere} traced figure(s) but no tripwire bookends: a dev build without the dev coverage tripwire`,
      dev,
    });
  } else if (uncovered.length || warned.length) {
    const parts = [];
    if (uncovered.length) parts.push(`${uncovered.length} uncovered: ${uncovered.join("; ")}`);
    if (warned.length) parts.push(`${warned.length} warning(s): ${warned.join(" | ")}`);
    results.push({ page: p, verdict: "FAIL", detail: parts.join(" — ") + note, dev });
  } else if (covered === 0 && !ROWS_UNTRACED(p)) {
    results.push({ page: p, verdict: "FAIL", detail: `scope drew no traced figure (${pairs} scope(s))${note}`, dev });
  } else {
    const pane = drawsPane(p) ? await readPane(page) : null;
    if (pane?.wrong.length) {
      results.push({ page: p, verdict: "FAIL", detail: pane.wrong.join(" — ") + note, dev });
      continue;
    }
    const inPane = pane ? `; traced figures over and in the pane: ${pane.counts.join(", ")}` : "";
    const narrowed = LOCAL_ONLY
      ? "; LOCAL_ONLY: browser /api/ reads aborted, so only what the server rendered was swept"
      : "";
    results.push({
      page: p,
      verdict: "PASS",
      detail: `${pairs} scope(s) swept, ${covered} traced figure(s) in them, nothing uncovered${inPane}${narrowed}${note}`,
      dev,
    });
  }
}
await b.close();

// A page with neither bookends nor traced figures is a skip only when no page
// showed it is dev (a production build).
const armed = results.some((r) => r.dev);
for (const r of results) {
  if (r.verdict === "SKIP" && armed) {
    r.verdict = "FAIL";
    r.detail = "no receipts scope and no traced figure on a dev server, so this page lost its scope or drew no cards";
  }
  console.log(`${r.verdict}  ${r.page}${r.detail ? ` — ${r.detail}` : ""}`);
}

const passed = results.filter((r) => r.verdict === "PASS").length;
const failed = results.filter((r) => r.verdict === "FAIL").length;
const skipped = results.filter((r) => r.verdict === "SKIP").length;
console.log(`\n(${results.length} page(s) in ${Math.round((Date.now() - started) / 1000)} s)`);
if (failed > 0) console.log(`${failed} FAILED (${passed}/${results.length} checks passed)`);
else if (skipped > 0)
  console.log(
    `INCOMPLETE — ${skipped} page(s) skipped, the dev coverage tripwire is not mounted (a production build?); run against next dev`,
  );
else console.log(`${passed}/${results.length} checks passed`);
process.exit(failed > 0 ? 1 : skipped > 0 ? 2 : 0);
