// The bar's tip opens what its total is made of (components/shared/
// lifetime-flows-tip.tsx): the side's sum and each asset in it, the one the
// total stands without named with a dash. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("whats-in-total.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

const LIST = "[data-flow-seg-list]";
const WITHOUT = "[data-flow-seg-without]";

test("the held figure's tip names what it is without, and lists its sum and its assets on a press", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate(() => window.t.draw("held"));
  const width = () => page.evaluate(() => document.querySelector("[data-flow-panel]").style.width);
  assert.equal(await page.locator(WITHOUT).innerText(), "Without 0.000001 USDG, no recent price");
  assert.equal(await page.locator("[data-flow-tip-sum]").count(), 0);
  assert.equal(await width(), "260px");
  await page.click(LIST);
  assert.equal(await page.locator(LIST).getAttribute("aria-expanded"), "true");
  assert.equal(await width(), "336px");
  // The list's own row says it.
  assert.equal(await page.locator(WITHOUT).count(), 0);
  const cells = (kind) =>
    page
      .locator(`[data-flow-sum-line="${kind}"]`)
      .evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll("td")].slice(-2).map((c) => c.textContent)));
  const assets = await cells("asset");
  // A token with no mark draws its letter before its name.
  assert.match(assets.at(-1).join(" "), /^U?0\.000001 USDG —$/);
  const dollars = (s) => Number(s.replace(/[$,]/g, ""));
  const [total] = await cells("total");
  assert.equal(
    assets.slice(0, -1).reduce((sum, a) => sum + dollars(a[1]), 0),
    dollars(total[1]),
  );
  await page.click(LIST);
  assert.equal(await page.locator("[data-flow-tip-sum]").count(), 0);
  assert.equal(await width(), "260px");
  await ctx.close();
});

test("a flow's tip has no list and no asset left out", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate(() => window.t.draw("out"));
  assert.ok((await page.locator("[data-flow-seg-tip]").innerText()).includes("Withdrawn"));
  assert.equal(await page.locator(`${LIST}, ${WITHOUT}`).count(), 0);
  await ctx.close();
});
