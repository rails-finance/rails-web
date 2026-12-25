// One load of a Liquity V2 Trove page, printing three USD receipts a line
// each (rails-ops TO-DO-ui-jobs 743, the ledger pass): the Lifetime flows
// collateral held at the live stop, the same figure at the opening stop, and
// an event sheet's "Collateral after" cell. Prints, asserts nothing; a missing
// receipt prints "(none)" and the run exits 1.
//
//   BASE=http://localhost:3743 node scripts/verify/capture-ledger-receipts.mjs
//   TROVE=/ethereum/liquity-v2/trove/WETH/<id> EVENT=0xac82:a8_3 ...  (EVENT: id prefix:suffix)
//
// Hooks: the pane's Chart tab holds the collateral bar, whose held segment
// ([data-flow-seg]) opens the panel with its figure; [data-flow-controls] steps the
// list; [data-flow-date] is its date; the selected event's sheet is in the
// pane's Figures tab, under Collateral, its total line [data-sheet-side="collateral"]
// [data-sheet-row="total"].

import { chromium } from "playwright";
import { BASE, bypassHeaders } from "./lib/host.mjs";
import { armInspector, inspectorState, receiptIn, restoreInspector } from "./lib/prov-inspector.mjs";
import {
  openFigureTab,
  openHeldPanel,
  openPaneTab,
  paneBody,
  paneSlot,
  selectRow,
  settledDate,
} from "./lib/event-pane.mjs";

const TROVE =
  process.env.TROVE ??
  "/ethereum/liquity-v2/trove/WETH/36817653502461173406235085928277722740547981328879213190909299646091662636247";
const [EV_HEAD, EV_TAIL] = (process.env.EVENT ?? "0xac82:a8_3").split(":");
const oneLine = (t) => (t == null ? "(none)" : t.replace(/\s*\n+\s*/g, " · ").trim());

const browser = await chromium.launch();
// Tall enough to show the pane with the page at its top: scrolling to a figure
// would move the date it is read at.
const page = await (
  await browser.newContext({ viewport: { width: 1280, height: 1800 }, extraHTTPHeaders: bypassHeaders() })
).newPage();
// "Group like events" off: an event inside a run has no row to select.
await page.addInitScript(() => {
  try {
    localStorage.setItem("timeline-display-v3", JSON.stringify({ groupEvents: false }));
  } catch {}
});
let missing = 0;
const print = (tag, text) => {
  if (text == null) missing++;
  console.log(`${tag}: ${oneLine(text)}`);
};

try {
  await page.goto(`${BASE}${TROVE}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  if (!(await openPaneTab(page, "chart", { timeout: 180_000 }))) throw new Error("the pane's Chart tab never showed");
  const head = paneSlot(page, "chart").locator('[data-flow-headline-row="collateral"]').first();
  await page.waitForSelector('[data-event-pane] [data-pane-flows] [data-flow-side="collateral"] [data-flow-seg]', {
    timeout: 180_000,
  });
  const date = () => settledDate(page);
  /** The held figure's receipt, refused where reading it moved the date. */
  const held = async (tag) => {
    const at = await date();
    // Armed first: the panel closes on a press outside it. receiptIn finds
    // it armed and leaves it so; it is put back here, so the steps and the
    // row selection after are not picks.
    const found = await inspectorState(page);
    await armInspector(page);
    const panel = await openHeldPanel(page, "collateral");
    const text = panel && (await receiptIn(panel, panel.locator("span.prov-locate-box").first()));
    await restoreInspector(page, found);
    const after = await date();
    print(tag, at === after ? text : null);
    if (at !== after) console.log(`${tag}: the date moved from ${oneLine(at)} to ${oneLine(after)} during the read`);
  };

  // (a) the live stop.
  const partial = await head
    .locator('[data-flow-partial="collateral"]')
    .first()
    .evaluate((el) => el.closest("[data-reveal-tip]")?.querySelector(".sr-only")?.textContent ?? null)
    .catch(() => null);
  console.log(`live date: ${oneLine(await date())}`);
  console.log(`live note: ${oneLine(partial)}`);
  await held("live collateral");

  // (b) the opening stop.
  const was = await date();
  await page
    .locator('[data-flow-controls] [data-flow-step="back"]')
    .first()
    .click({ modifiers: ["Alt"] });
  await page.waitForFunction((w) => (document.querySelector("[data-flow-date]")?.textContent ?? "") !== w, was, {
    timeout: 30_000,
  });
  console.log(`past date: ${oneLine(await date())}`);
  await held("past collateral");

  // (c) the event sheet's Collateral after.
  const row = page.locator(`[data-event-id^="${EV_HEAD}"][data-event-id$="${EV_TAIL}"]`).first();
  await row.waitFor({ state: "attached", timeout: 120_000 });
  const id = await row.getAttribute("data-event-id");
  console.log(`event: ${id}`);
  if (!(await selectRow(page, id))) throw new Error("the event's row was never selected");
  if (!(await openPaneTab(page, "figures"))) throw new Error("the pane's Figures tab never showed");
  if (!(await openFigureTab(page, "collateral"))) throw new Error("the Collateral tab under Figures never showed");
  const sheet = paneBody(page, "figures", id);
  const total = sheet.locator('[data-sheet-side="collateral"] [data-sheet-row="total"] [role="group"]').first();
  await total.waitFor({ state: "attached", timeout: 60_000 });
  print("event collateral after", await receiptIn(sheet, total.locator("span.prov-locate-box").first()));
} catch (e) {
  missing++;
  console.log(`error: ${oneLine(e instanceof Error ? e.message : String(e))}`);
} finally {
  await browser.close();
}
process.exit(missing > 0 ? 1 : 0);
