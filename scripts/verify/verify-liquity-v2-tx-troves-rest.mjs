// Assert: beside a pane, a Liquity V2 Trove page reads a redemption's
// transaction Troves (/api/liquity-v2/tx/<hash>/troves, lib/liquity-v2/tx-troves.ts)
// for the one event the reader has chosen and rested on, and for no row the
// pane only passes:
//   1. stepping row by row faster than the rest (hooks/usePageRead.ts,
//      READ_REST_MS) past redemptions reads nothing;
//   2. a redemption chosen and rested on reads once;
//   3. left and chosen again, its answer is kept: no second read;
//   4. with Sync timeline on, scrolling the list past redemptions without
//      resting reads nothing.
// The reads belong to the event's figures, so the pane's Figures tab is open
// throughout: a page opens on Chart.
// The read is answered here (`route.fulfill`, no rows), so no transaction is
// read live and the answer is not counted against API_LIMIT; the page itself
// is a live Trove. A redemption whose row names its redeemer makes no read
// (ctx.redeemer): where every one does, the part is NOT CHECKED.
//
// TROVES=<path>,<path> names the Troves tried, in order, until one draws two
// redemptions; one page view each.
//   BASE=http://localhost:3150 node scripts/verify/verify-liquity-v2-tx-troves-rest.mjs
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { openPaneTab, standsPane, selectRow } from "./lib/event-pane.mjs";
import { notChecked, passExit } from "./lib/shown-chains.mjs";
import { drawWholeList, restoreNearRows } from "../lib/timeline-draw.mjs";

const TROVES = (
  process.env.TROVES ??
  [
    "/ethereum/liquity-v2/trove/WETH/102247037494986730506041632222868001124387697185626929998095238518734059870154",
    "/ethereum/liquity-v2/trove/WETH/29779854367542649123526514384205099621162281315544372345570836626121545773770",
  ].join(",")
)
  .split(",")
  .map((x) => x.trim())
  .filter(Boolean);
const READ = /\/api\/liquity-v2\/tx\/0x[0-9a-fA-F]{64}\/troves(\?|$)/;
/** Under READ_REST_MS (1000), with room for a slow step. */
const PASS_MS = 300;
const REST_MS = 2500;

let failed = 0;
let checked = 0;
const check = (name, ok, detail = "") => {
  checked += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : ` (${detail})`}`);
  if (!ok) failed += 1;
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
const reads = [];
await context.route(READ, (route) => {
  reads.push(new URL(route.request().url()).pathname);
  return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ rows: [] }) });
});
const page = await context.newPage();

/** Every row, top to bottom: id and whether it is a redemption. Beside a pane
 *  a long list draws only the rows near the window, so the whole list is drawn
 *  for the read and Sync timeline goes back off for the steps. */
let drewWhole = false;
const rowsOf = async () => {
  const whole = await drawWholeList(page).catch((e) => ({
    synced: false,
    complete: false,
    error: e.message.split("\n")[0],
  }));
  drewWhole = whole.complete === true;
  const rows = await page.$$eval("[data-spine-list] [data-event-id]", (els) =>
    els.map((e) => ({
      id: e.getAttribute("data-event-id"),
      redemption: /\bredemption\b|\bredeemed\b/i.test(e.querySelector("[data-pane-title]")?.textContent ?? ""),
    })),
  );
  await restoreNearRows(page, whole.synced).catch(() => {});
  return rows;
};
const at = () =>
  page.evaluate(
    () => document.querySelector("[data-pane-at]")?.closest("[data-event-id]")?.getAttribute("data-event-id") ?? null,
  );
const stepBack = () =>
  page
    .getByRole("button", { name: "Previous event" })
    .first()
    .click({ timeout: 5000 })
    .catch(() => {});

let trove = null;
let rows = [];
for (const path of TROVES) {
  const res = await page.goto(`${BASE}${path}`, { waitUntil: "load", timeout: 120_000 });
  if (res?.status() !== 200 || !(await standsPane(page))) continue;
  await page.waitForSelector("[data-pane-at]", { timeout: 30_000 }).catch(() => {});
  rows = await rowsOf();
  if (rows.filter((r) => r.redemption).length >= 2) {
    trove = path;
    break;
  }
}

if (!trove) {
  notChecked("every part", `none of the ${TROVES.length} Trove(s) tried draws two redemptions beside a pane`);
} else {
  console.log(`· ${trove}: ${rows.length} rows, ${rows.filter((r) => r.redemption).length} redemptions`);
  // The steps below count against every row: a part would pass on fewer.
  check("the Trove's list draws whole for the row count", drewWhole);
  check("the pane's Figures tab shows", await openPaneTab(page, "figures"));
  // The page opens on the row for today. The first step back is the newest
  // event: a read there, if it is a redemption, is set aside.
  await stepBack();
  await page.waitForTimeout(REST_MS);
  const base = reads.length;
  const start = await at();

  // 1. Step back past every row, never resting. Only a step that moved the
  // pane passes a row: a press that did not land repeats the row it is on.
  const passed = [];
  let prev = start;
  for (let i = 0; i < rows.length - 1; i++) {
    await stepBack();
    await page.waitForTimeout(PASS_MS);
    const now = await at();
    if (now && now !== prev) passed.push(now);
    prev = now;
  }
  const isRedemption = (id) => rows.find((r) => r.id === id)?.redemption === true;
  // The steps end on a row they then rest on; the rows before it were passed.
  const passedRedemptions = [...new Set(passed.slice(0, -1))].filter((id) => id !== start && isRedemption(id));
  const duringSteps = reads.length - base;
  check("the steps move the pane row by row", passed.length >= 2, `${passed.length} move(s)`);
  if (passedRedemptions.length === 0) notChecked("stepping past redemptions", "the steps passed no redemption");
  else
    check(
      `stepping past ${passedRedemptions.length} redemption(s) without resting reads nothing`,
      duringSteps === 0,
      `${duringSteps} read(s): ${reads.slice(base).join(", ")}`,
    );

  // 2. Choose a redemption and rest on it: not the newest row nor the oldest,
  // which were rested on before the steps and at the end of the steps.
  const chosen = rows.slice(1, -1).find((r) => r.redemption);
  await page.waitForTimeout(REST_MS);
  if (!chosen) notChecked("the chosen redemption's read", "no redemption stands between the newest row and the oldest");
  const beforeChoose = reads.length;
  const selected = chosen ? await selectRow(page, chosen.id) : false;
  if (chosen) check("a redemption row can be chosen", selected, chosen.id);
  await page.waitForTimeout(REST_MS);
  const onChoose = reads.length - beforeChoose;
  const named = await page
    .locator('[data-event-pane] a[href*="/liquity-v2/redeemer/"]')
    .count()
    .catch(() => 0);
  if (!chosen) {
    /* named above */
  } else if (onChoose === 0 && named > 0)
    notChecked("the chosen redemption's read", "its row names the redeemer, so no read is made");
  else check("the chosen redemption, rested on, reads its transaction once", onChoose === 1, `${onChoose} read(s)`);

  // 3. Leave it, rest elsewhere, and choose it again: the answer is kept.
  const other = chosen && rows.find((r) => r.id !== chosen.id && !r.redemption);
  if (!chosen || onChoose !== 1) notChecked("the kept answer", "the chosen redemption made no first read to keep");
  else if (!other) notChecked("the kept answer", "every row is a redemption, so there is no other row to rest on");
  else {
    check("another row can be chosen", await selectRow(page, other.id), other.id);
    await page.waitForTimeout(REST_MS);
    const beforeAgain = reads.length;
    check("the redemption can be chosen again", await selectRow(page, chosen.id), chosen.id);
    await page.waitForTimeout(REST_MS);
    check(
      "chosen again, its kept answer is drawn with no second read",
      reads.length === beforeAgain,
      `${reads.length - beforeAgain} read(s)`,
    );
  }

  // 4. Sync timeline on: the pane follows the scroll. Scroll the list in
  // steps faster than the rest, while each step moves the pane; the scroll
  // ends at the first step that does not (the list's end), before a rest.
  await page.evaluate(() => {
    const key = "timeline-display-v3";
    const stored = JSON.parse(localStorage.getItem(key) ?? "{}");
    localStorage.setItem(key, JSON.stringify({ ...stored, syncTimeline: true }));
  });
  await page.reload({ waitUntil: "load", timeout: 120_000 });
  await page.waitForSelector("[data-pane-at]", { timeout: 30_000 }).catch(() => {});
  check("reloaded, the pane's Figures tab shows", await openPaneTab(page, "figures"));
  await page.waitForTimeout(REST_MS);
  const beforeScroll = reads.length;
  const crossed = new Set();
  const scrollStart = await at();
  let last = scrollStart;
  await page.mouse.move(400, 450);
  for (let i = 0; i < 30; i++) {
    await page.mouse.wheel(0, 250);
    await page.waitForTimeout(PASS_MS);
    const id = await at();
    // The page above the list scrolls by before the first row does.
    if (id === last && last !== scrollStart) break;
    if (last !== scrollStart && isRedemption(last)) crossed.add(last);
    last = id;
  }
  const duringScroll = reads.length - beforeScroll;
  if (crossed.size === 0) notChecked("scrolling past redemptions under Sync", "the pane crossed no redemption");
  else
    check(
      `under Sync, scrolling past ${crossed.size} redemption(s) without resting reads nothing`,
      duringScroll === 0,
      `${duringScroll} read(s)`,
    );
}

await browser.close();
if (failed) {
  console.log(`${failed} check(s) failed.`);
  process.exit(1);
}
const code = passExit(checked);
if (code === 0) console.log(`ALL ${checked} CHECKS PASS`);
process.exit(code);
