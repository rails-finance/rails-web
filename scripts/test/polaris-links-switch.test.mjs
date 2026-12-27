// A CDP page's Timeline settings hold "Mark pETH account links", which adds or
// removes the border on the amounts that moved with the owner's wallet
// (ui-jobs 872). The amounts link either way.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { bundle, launch, openPage, REPO, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("polaris-no-record.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

const SAVED = JSON.parse(readFileSync(path.join(REPO, "scripts/fixtures/polaris-position-page/sample.json"), "utf8"));
const DOWN = [502, { error: "down" }];

test("the switch is in Timeline settings and works the marks", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport: { width: 1280, height: 900 } });
  await page.evaluate(([a, s]) => window.t.mount(a, s), [{ timeline: DOWN, positions: DOWN, chain: DOWN }, SAVED]);
  await page.waitForSelector("[data-spine-amount-link]", { state: "attached" });
  const links = () =>
    page.evaluate(() => {
      const all = [...document.querySelectorAll("[data-spine-amount-link]")];
      return { all: all.length, marked: all.filter((e) => e.dataset.spineAmountLink === "marked").length };
    });
  await page.getByRole("button", { name: "Timeline settings" }).dispatchEvent("click");
  await page.waitForSelector("[data-display-switch]", { state: "attached" });
  const keys = await page.$$eval("[data-display-switch]", (s) => s.map((e) => e.dataset.displaySwitch));
  assert.ok(keys.includes("showPethAccountLinks"), keys.join());

  const on = await links();
  assert.ok(on.marked > 0);
  await page.locator('[data-display-switch="showPethAccountLinks"]').dispatchEvent("click");
  await page.waitForTimeout(100);
  assert.deepEqual(await links(), { all: on.all, marked: 0 });
  await ctx.close();
});
