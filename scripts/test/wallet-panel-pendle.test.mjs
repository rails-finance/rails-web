// The heading's panel reads Pendle apart from its other rows
// (components/shared/elsewhere-rows.tsx; ui-jobs 1342): whichever answers first
// draws, the other lands under it, and each failure is named and read again alone.
// Drawn in a browser (dom-harness.mjs); skipped without a launchable Chromium, a
// failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage } from "./dom-harness.mjs";

const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
const wallet = (digit) => `0x${digit.repeat(40)}`;
const COW = { id: "cow", name: "CoW", href: "/ethereum/cow/0x", words: "3 trades", open: false };
const others = (o) => ({ rows: [], unread: [], notRead: [], ...o });
const pendle = (open, o) => ({ open, failed: false, ...o });

test("the panel draws Pendle beside its other rows, each as it lands", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("wallet-panel-pendle.dom.tsx");
    const { page } = await openPage(browser, { html, js, json: {} });
    const asked = [];
    /** Each wallet's two answers; a function answers when it is ready. */
    const answers = {};
    await page.route("**/api/chain/wallet/**", async (r) => {
      const [, address, part] = new URL(r.request().url()).pathname.match(/wallet\/(0x\w+)\/(\w+)$/);
      asked.push(part);
      const answer = answers[address][part];
      await r.fulfill({ json: await (typeof answer === "function" ? answer() : answer) });
    });
    const panel = page.locator("[data-wallet-elsewhere-rows]");
    const rows = () =>
      panel.locator("[role=menuitem]").evaluateAll((rs) => rs.map((r) => r.getAttribute("aria-label")));
    const says = async () => (await panel.innerText()).replace(/\s+/g, " ");
    const settled = () =>
      page.waitForSelector('[data-wallet-elsewhere-rows]:not([data-wallet-elsewhere-rows="reading"])');
    const draw = async (digit, elsewhere, held, kept) => {
      asked.length = 0;
      answers[wallet(digit)] = { elsewhere, pendle: held };
      await page.evaluate(([a, k]) => window.probe.render(a, k), [wallet(digit), kept]);
    };
    const later = (value) => {
      let go;
      const wait = new Promise((r) => (go = () => r(value)));
      return [() => wait, go];
    };

    await t.test("no history, or closed positions alone: no row", async () => {
      await draw("1", others(), pendle(0));
      await settled();
      assert.deepEqual(await rows(), []);
      assert.match(await says(), /^No other positions\.$/);
    });

    await t.test("open positions: a row to the wallet's page there", async () => {
      await draw("2", others(), pendle(2));
      await settled();
      assert.deepEqual(await rows(), ["Pendle: 2 open positions"]);
      assert.equal(await panel.locator("[role=menuitem]").getAttribute("href"), `/ethereum/pendle/${wallet("2")}`);
      assert.doesNotMatch(await says(), /No other positions/);
    });

    await t.test("a slow Pendle read leaves the other rows standing, and its row lands under them", async () => {
      const [held, go] = later(pendle(1));
      await draw("3", others({ rows: [COW] }), held);
      await page.waitForSelector("[data-wallet-elsewhere-row=cow]");
      assert.match(await says(), /Reading Pendle positions…$/);
      assert.doesNotMatch(await says(), /No other positions|could not/);
      const at = await panel.locator("[data-wallet-elsewhere-row=cow]").boundingBox();
      go();
      await settled();
      assert.deepEqual(await rows(), ["CoW: 3 trades", "Pendle: 1 open position"]);
      assert.deepEqual(await panel.locator("[data-wallet-elsewhere-row=cow]").boundingBox(), at);
    });

    await t.test("Pendle's row keeps its place where the other reads are the slow ones", async () => {
      const [held, go] = later(others({ rows: [COW] }));
      await draw("4", held, pendle(1));
      await page.waitForSelector("[data-wallet-elsewhere-row=pendle]");
      assert.match(await says(), /Reading liquidity positions and CoW Protocol trades…$/);
      const at = await panel.locator("[data-wallet-elsewhere-row=pendle]").boundingBox();
      go();
      await settled();
      assert.deepEqual(await rows(), ["Pendle: 1 open position", "CoW: 3 trades"]);
      assert.deepEqual(await panel.locator("[data-wallet-elsewhere-row=pendle]").boundingBox(), at);
    });

    await t.test("a failed Pendle read is named, and Try again reads it alone", async () => {
      await draw("5", others({ rows: [COW] }), pendle(0, { failed: true }));
      await settled();
      assert.match(await says(), /Pendle on Ethereum could not be read\./);
      answers[wallet("5")].pendle = pendle(1);
      asked.length = 0;
      await panel.getByRole("button", { name: "Try again" }).click();
      await page.waitForSelector("[data-wallet-elsewhere-row=pendle]");
      assert.deepEqual(asked, ["pendle"]);
      assert.deepEqual(await rows(), ["CoW: 3 trades", "Pendle: 1 open position"]);
      assert.doesNotMatch(await says(), /could not/);
    });

    await t.test("Pendle's row stands where liquidity failed", async () => {
      await draw("6", others({ unread: ["Balancer V3 on Ethereum"] }), pendle(2));
      await settled();
      assert.deepEqual(await rows(), ["Pendle: 2 open positions"]);
      assert.match(await says(), /Balancer V3 on Ethereum could not be read\./);
    });

    await t.test("an answer the page has read already is not asked for again", async () => {
      await draw("7", others(), pendle(9), pendle(2));
      await settled();
      assert.deepEqual(asked, ["elsewhere"]);
      assert.deepEqual(await rows(), ["Pendle: 2 open positions"]);
    });
  } finally {
    await browser.close();
  }
});
