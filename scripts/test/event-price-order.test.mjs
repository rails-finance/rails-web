// An asset's icon stands before its price in an event's price row, at the
// event's price and at the latest block's, and an amount's icon after it
// (components/shared/event-price-row.tsx; ui-jobs 1273). Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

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
  const rest =
    "[wstETH] 1.19 stETH [pETH] pETH 4,861.78 · oracle at block" +
    " [cbBTC] cbBTC 103,618.55 USDC · market oracle at block 25,441,209 (Thu 2 Jul 13:30 UTC)" +
    " Protocol fee 0.25 [wstETH]";
  assert.equal(await said(page), `2.0000 [WBTC] claimable [WETH] $1,428.281498 ${rest}`);
  await page.click("[data-price-basis-press]");
  assert.equal(await said(page), `2.0000 [WBTC] claimable [WETH] $3,100.00 , at the latest block ${rest}`);
});

test("a price stays on one line on a phone, its note on the next", { skip }, async () => {
  const css = await stylesheet([
    "../components/shared/{event-price-row,price-basis,provenance,state-transition,token-chip-icon}.tsx",
  ]);
  const { page } = await openPage(browser, { html: shell(css), js, viewport: { width: 390, height: 800 } });
  await page.waitForSelector("[data-price-basis-press]");
  const at = await page.evaluate(() => {
    const row = document.querySelector("[data-price-row]");
    const lines = (words) => {
      const w = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const i = n.data.indexOf(words);
        if (i < 0) continue;
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + words.length);
        return [...new Set([...r.getClientRects()].map((x) => Math.round(x.top)))];
      }
      return null;
    };
    return {
      price: lines("103,618.55 USDC"),
      note: lines("market oracle"),
      // Whether each chip's dot is inside its clip: pETH's note fits beside it.
      dots: [...row.querySelectorAll("[data-price-dot]")].map(
        (d) => d.getBoundingClientRect().right <= d.parentElement.parentElement.getBoundingClientRect().right + 4,
      ),
      over: document.documentElement.scrollWidth - innerWidth,
    };
  });
  assert.equal(at.price?.length, 1, JSON.stringify(at));
  assert.ok(at.note[0] > at.price[0], JSON.stringify(at));
  assert.deepEqual(at.dots, [true, false], JSON.stringify(at));
  assert.ok(at.over <= 0, JSON.stringify(at));
});
