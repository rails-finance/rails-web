// When the wallet page asks for the panel's other rows (liquidity positions and
// CoW trades, and Pendle's): as it draws where the wallet has no position or the link names one
// of their explorers, else as the panel opens; once a page view. Drawn in a browser
// (dom-harness.mjs); skipped without a launchable Chromium, a failure with
// REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage } from "./dom-harness.mjs";

const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
const wallet = (digit) => `0x${digit.repeat(40)}`;
const route = (digit) => `/api/chain/wallet/${wallet(digit)}/elsewhere`;
const pendleRoute = (digit) => `/api/chain/wallet/${wallet(digit)}/pendle`;
const NO_PENDLE = { open: 0, failed: false };
const EMPTY = { rows: [], unread: [], notRead: [] };

const both = (digit) => [route(digit), pendleRoute(digit)];

const CASES = [
  ["a wallet with positions asks as its panel opens", "held", "1", 0],
  ["a wallet with no position asks as the page draws", "none", "2", 1],
  ["a link naming one of their explorers asks as the page draws", "named", "3", 1],
  ["a wallet whose read failed asks as its panel opens", "failed", "4", 0],
];

test("the wallet page asks for the panel's other rows once, and only when they are wanted", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("wallet-header-asks.dom.tsx");
    const { page } = await openPage(browser, {
      html,
      js,
      json: Object.fromEntries(
        CASES.flatMap(([, , d]) => [
          [route(d), EMPTY],
          [pendleRoute(d), NO_PENDLE],
        ]),
      ),
    });
    const asked = [];
    page.on("request", (r) => {
      const path = new URL(r.url()).pathname;
      if (/\/(elsewhere|pendle)$/.test(path)) asked.push(path);
    });
    for (const [says, name, digit, onDraw] of CASES)
      await t.test(says, async () => {
        asked.length = 0;
        await page.evaluate((n) => window.probe.render(n), name);
        await page.waitForTimeout(150);
        assert.deepEqual(asked, onDraw ? both(digit) : [], "as it draws");
        for (const time of ["the panel opened", "the panel opened again"]) {
          await page.locator("[data-wallet-address-trigger]").click();
          await page.waitForSelector('[data-wallet-elsewhere-rows="0"]', { state: "attached" });
          assert.deepEqual(asked, both(digit), time);
          await page.keyboard.press("Escape");
          await page.waitForSelector("[role=menu]", { state: "detached" });
        }
      });
    const waits = await page.evaluate(() => window.probe.waits);
    assert.deepEqual(
      waits,
      CASES.flatMap(() => [15_000, 15_000]),
    );
  } finally {
    await browser.close();
  }
});
