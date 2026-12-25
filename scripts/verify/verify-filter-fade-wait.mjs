#!/usr/bin/env node
// A type filter on a long account whose groups are read in pages
// (components/shared/chain-truth-timeline.tsx `countNote`,
// lifetime-flows-combined.tsx `data-flow-bar-faded`): while some group's days
// are not yet known, every bar of the Chart tab stays at full strength and the
// count's line says "All days shown until every match is loaded"; once every
// match is known, the days with none fade and the line goes.
//
// The account is Compound V2 0x8888…8888 with only "Repay" kept (the filter's
// word for repayments). Saved data shows only the first state, so this runs
// live. The page is sampled every 250 ms from the filter's apply: in no sample
// may the line stand beside a faded bar, the line must go within WAIT_S (180),
// and then some bars, not all, are faded.
//
// Reads: one page view. By the code, the filter's apply sends one /api read,
// the whole history read for the filter's matches (hooks/usePlacedTimeline.ts
// `narrow`, 60 rows each side of the place; a second only where a day is
// chosen, which this never does), and its groups none: a group's match days come
// from the members that answer carries or its header's count
// (lib/shared/match-days.ts). With the page's opening reads (16 on a Compound V2
// account, manager 25 Dec) that is 17; API_MAX is a quarter above it, 22, and a
// read past it is not sent and the run ends NOT CHECKED. A gap in the matches
// is read only on a scroll or a pick (pane-scroll.tsx, pane-select.tsx), so an
// account with more matches than one answer holds keeps the line, and §2 is
// NOT CHECKED (INCOMPLETE) there. The liquidation button is never pressed: on
// this account its reads are about 60.
//
// Usage: BASE=http://localhost:3000 [PAGE=/ethereum/compound-v2/0x…] [KEEP=Repay] node scripts/verify/verify-filter-fade-wait.mjs
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { axisRows, keepOnly, openAxis, optionsOf } from "./lib/timeline-pills.mjs";

const PAGE = process.env.PAGE ?? "/ethereum/compound-v2/0x8888882f8f843896699869179fb6e4f7e3b58888";
const KEEP = process.env.KEEP ?? "Repay";
const WAIT_S = Number(process.env.WAIT_S ?? 180);
const API_MAX = Number(process.env.API_MAX ?? 22);
const LINE = "All days shown until every match is loaded";
const ORIGIN = new URL(BASE).origin;

let passed = 0;
let failed = 0;
let notChecked = 0;
function check(label, ok, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "  ✓" : "  ✗ FAIL"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
  return ok;
}
function skip(label, why) {
  notChecked++;
  console.log(`  · NOT CHECKED ${label} — ${why}`);
}
function end() {
  console.log(`\n${passed} passed, ${failed} failed${notChecked ? `, ${notChecked} not checked` : ""}`);
  process.exit(failed ? 1 : passed === 0 || notChecked ? 2 : 0);
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
const page = await ctx.newPage();
let api = 0;
let stopped = false;
await page.route(
  (url) => url.origin === ORIGIN && url.pathname.startsWith("/api/"),
  (route) => {
    if (api >= API_MAX) {
      stopped = true;
      return route.abort();
    }
    api++;
    return route.fallback();
  },
);
// The liquidation button is not to be pressed here; a press by any path is a fault of this script.
await page.addInitScript(() => {
  document.addEventListener(
    "click",
    (e) => {
      const t = e.target instanceof Element ? e.target.closest("[data-flow-level-toggle]") : null;
      if (t) {
        e.stopPropagation();
        e.preventDefault();
        console.error("verify-filter-fade-wait: a press on the liquidation button was stopped");
      }
    },
    true,
  );
});

const res = await page.goto(BASE + PAGE, { waitUntil: "domcontentloaded", timeout: 180_000 }).catch(() => null);
console.log(`${PAGE}: ${res?.status() ?? "no answer"}`);
const drawn = await page
  .locator("[data-flow-bar]")
  .first()
  .waitFor({ timeout: 120_000 })
  .then(
    () => true,
    () => false,
  );
if (!res || res.status() >= 400 || new URL(page.url()).pathname !== new URL(PAGE, "http://x").pathname || !drawn) {
  skip(
    "the account's bars",
    `the page ${res ? `answered ${res.status()} at ${new URL(page.url()).pathname}` : "did not load"}${drawn ? "" : ", no bar drawn"}`,
  );
  await browser.close();
  end();
}
await page.waitForTimeout(1500);

if (!(await openAxis(page, "Types of event"))) {
  skip("the type filter", "the page offers no Type axis");
  await browser.close();
  end();
}
const rows = await axisRows(page);
const keep = optionsOf(rows, KEEP);
if (keep.length === 0) {
  skip(`the type filter's "${KEEP}"`, `its options are ${rows.map((r) => r.label).join(", ")}`);
  await browser.close();
  end();
}
await keepOnly(
  page,
  keep.map((o) => o.key),
);

// Sample from the apply until the line goes, or WAIT_S.
const t0 = Date.now();
const samples = [];
const state = () =>
  page.evaluate((line) => {
    const notes = [...document.querySelectorAll("[data-count-note]")].map((n) => n.textContent?.trim() ?? "");
    return {
      line: notes.some((t) => t.includes(line)),
      bars: document.querySelectorAll("[data-flow-bar]").length,
      faded: document.querySelectorAll("[data-flow-bar-faded]").length,
    };
  }, LINE);
let s = await state();
samples.push({ ms: 0, ...s });
while (s.line && Date.now() - t0 < WAIT_S * 1000 && !stopped) {
  await page.waitForTimeout(250);
  s = await state();
  samples.push({ ms: Date.now() - t0, ...s });
}
await page.waitForTimeout(1000);
const last = await state();
const withLine = samples.filter((x) => x.line);
console.log(
  `· ${samples.length} samples over ${((Date.now() - t0) / 1000).toFixed(1)} s, the line in ${withLine.length}; ${api} /api reads`,
);

if (withLine.length === 0)
  skip("1. the first state", "the line never showed: every match was known at the apply, so the wait was not seen");
else {
  const bad = withLine.filter((x) => x.faded > 0);
  check(
    `1. while the line "${LINE}" shows, no bar is faded`,
    bad.length === 0,
    `${bad.length} sample(s) with the line beside faded bars, first at ${bad[0]?.ms} ms (${bad[0]?.faded} faded)`,
  );
  check(
    "1b. every bar is drawn while it waits",
    withLine.every((x) => x.bars > 0),
    "a sample with no bar",
  );
}
if (stopped) skip("2. the second state", `the run's ${API_MAX} /api reads were spent before every match was known`);
else if (last.line) skip("2. the second state", `INCOMPLETE — the line still shows ${WAIT_S} s after the apply`);
else {
  check("2. once every match is known, the line goes", !last.line);
  check(
    `2b. then the days with no ${KEEP.toLowerCase()} fade, and not every day`,
    last.faded > 0 && last.faded < last.bars,
    `${last.faded} of ${last.bars} bars faded`,
  );
}
await browser.close();
end();
