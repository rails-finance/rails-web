// An asset's icon stands before its price in an event's price row, at the
// event's price and at the latest block's, and an amount's icon after it
// (components/shared/event-price-row.tsx; ui-jobs 1273). Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("event-price-order.dom.tsx")]);
after(() => browser?.close());
const skip = browser ? false : "no Chromium to launch";

/** The row's words in order, each icon as the name it is read aloud by. */
const said = (page) =>
  page.evaluate(() => {
    const out = [];
    const walk = (n) => {
      if (n.nodeType === 3) out.push(n.data);
      else if (n.matches("img,[role=img],svg[aria-label]")) out.push(`[${n.alt ?? n.getAttribute("aria-label")}]`);
      else if (!n.matches("svg,button")) n.childNodes.forEach(walk);
    };
    walk(document.querySelector("[data-price-row]"));
    return out.join(" ").replace(/\s+/g, " ").trim();
  });

test("a price leads with its asset's icon, and an amount keeps its icon after it", { skip }, async () => {
  const { page } = await openPage(browser, { html: shell(""), js });
  await page.waitForSelector("[data-price-basis-press]");
  const rest = "[wstETH] 1.19 stETH [pETH] pETH 4,861.78 · oracle at block";
  assert.equal(await said(page), `2.0000 [WBTC] claimable [WETH] $1,428.281498 ${rest}`);
  await page.click("[data-price-basis-press]");
  assert.equal(await said(page), `2.0000 [WBTC] claimable [WETH] $3,100.00 , at the latest block ${rest}`);
});
