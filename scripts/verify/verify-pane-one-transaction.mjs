// Assert: beside a pane, a row that draws one transaction's events as one card
// (`asOneEvent`, components/shared/chain-truth-timeline.tsx) holds a place of
// its own. The closed Alchemix fixture opens on its close, two events in one
// card, and stepping back row by row ends on its opening, three in one.
//
// Run with a dev server up, or against a preview:
//   BASE=http://localhost:3000 node scripts/verify/verify-pane-one-transaction.mjs

import { chromium } from "./lib/browser.mjs";
import { standsPane } from "./lib/event-pane.mjs";

const BASE = (process.env.BASE || "http://localhost:3000").replace(/\/$/, "");
const PAGE = "/ethereum/alchemix/eth-aleth/99999902?fixture=closed";

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : ` (${detail})`}`);
  if (!ok) failed++;
};
/** The row at the reading line, by the event id its card stands under. */
const at = () =>
  page.evaluate(
    () => document.querySelector("[data-pane-at]")?.closest("[data-event-id]")?.getAttribute("data-event-id") ?? null,
  );

const res = await page.goto(`${BASE}${PAGE}`, { waitUntil: "load", timeout: 120_000 });
check("the fixture page answers", res?.status() === 200, `${res?.status()}`);
check("the page stands one pane", await standsPane(page));
await page.waitForSelector("[data-pane-at]", { timeout: 30_000 }).catch(() => {});
const rows = await page.$$eval("[data-event-id]", (els) => els.map((e) => e.getAttribute("data-event-id")));
check("the timeline draws its rows", rows.length > 2, `${rows.length}`);
check("the page opens on the close", (await at()) === rows[0], `${await at()}`);
// The page opens on its first row, so each press is the next one.
const back = page.getByRole("button", { name: "Previous event" }).first();
const seen = [await at()];
for (let i = 1; i < rows.length; i++) {
  if ((await back.getAttribute("aria-disabled")) === "true") break;
  await back.click();
  await page
    .waitForFunction(
      (id) =>
        document.querySelector("[data-pane-at]")?.closest("[data-event-id]")?.getAttribute("data-event-id") === id,
      rows[i],
      { timeout: 5_000 },
    )
    .catch(() => {});
  seen.push(await at());
}
check("each step back is the next row, down to the opening", seen.join() === rows.join(), seen.join(" → "));
check("the opening has no step before it", (await back.getAttribute("aria-disabled")) === "true");

await browser.close();
if (failed) {
  console.log(`${failed} check(s) failed.`);
  process.exit(1);
}
console.log("All checks passed.");
