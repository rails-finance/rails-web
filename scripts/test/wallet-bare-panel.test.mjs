// The panel under the address of a wallet with no protocol to draw (wallet-header.tsx,
// `WalletHeader`; ui-jobs 1342): it lists what the wallet's other reads found, from the
// page's answers, with no request; names a read that failed; and says the wallet has no
// other position only where every read answered whole. Drawn in a browser, as the
// panel and as a phone's sheet (dom-harness.mjs); skipped without a launchable
// Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage } from "./dom-harness.mjs";

const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
const wallet = (digit) => `0x${digit.repeat(40)}`;

test("the panel of a wallet with no protocol to draw", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("wallet-bare-panel.dom.tsx");
    const { page } = await openPage(browser, { html, js, json: {} });
    const asked = [];
    await page.route("**/api/chain/wallet/**", (r) => {
      const [, digit, part] = new URL(r.request().url()).pathname.match(/wallet\/0x(\w)\w+\/(\w+)$/);
      asked.push(`${digit} ${part}`);
      return r.fulfill({
        json: part === "pendle" ? { open: 1, failed: false } : { rows: [], unread: [], notRead: [] },
      });
    });
    const menu = page.locator("[role=menu]");
    const open = async (sample, change) => {
      asked.length = 0;
      await page.evaluate(([s, c]) => window.probe.page(s, c), [sample, change]);
      await page.waitForTimeout(100);
      await page.locator("[data-wallet-address-trigger]").click();
      await menu.waitFor();
    };
    const settled = () =>
      page.waitForSelector('[data-wallet-elsewhere-rows]:not([data-wallet-elsewhere-rows="reading"])');
    const shut = async () => {
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "detached" });
    };
    const rows = () =>
      page
        .locator("[data-wallet-elsewhere-row]")
        .evaluateAll((rs) => rs.map((r) => [r.getAttribute("aria-label"), r.getAttribute("href")]));
    const says = async () => (await menu.innerText()).replace(/\s+/g, " ");
    /** What failed, by name: `TryAgain` adds its words a render after its button. */
    const failure = async () => {
      const line = menu.locator("[role=status]:not(:empty)", { hasText: "could not be read" });
      await line.waitFor();
      return line.innerText();
    };
    const buttons = () => menu.getByRole("button", { name: "Try again" }).count();

    for (const [width, d] of [
      [1280, { pendle: "1", trades: "2", liquidity: "3" }],
      [390, { pendle: "4", trades: "5", liquidity: "6" }],
    ]) {
      await page.setViewportSize({ width, height: 844 });
      for (const [sample, name, words, href] of [
        ["pendle", "Pendle", "2 open positions", (a) => `/ethereum/pendle/${a}`],
        ["trades", "CoW", /^\d+ trades?$/, (a) => `/ethereum/cow/${a}`],
        ["liquidity", null, /^1 open position$/, null],
      ])
        await t.test(`${sample} alone, at ${width}: its row, with no request`, async () => {
          await open(sample, { wallet: d[sample] });
          await settled();
          const got = await rows();
          assert.equal(got.length, 1);
          const [label, to] = got[0];
          const [who, what] = label.split(": ");
          if (name) assert.equal(who, name);
          assert.match(what, typeof words === "string" ? new RegExp(`^${words}$`) : words);
          if (href) assert.equal(to, href(wallet(d[sample])));
          else assert.ok(to.endsWith(`/${wallet(d[sample])}`), to);
          assert.match(await says(), /Positions/);
          assert.doesNotMatch(await says(), /No other positions|Reading/);
          assert.equal(await buttons(), 0, "no read failed");
          assert.deepEqual(asked, []);
          await shut();
        });
    }
    await page.setViewportSize({ width: 1280, height: 844 });

    await t.test("every read answered with nothing", async () => {
      await open("pendle", { wallet: "7", pendle: { open: 0, failed: false } });
      await settled();
      assert.deepEqual(await rows(), []);
      assert.match(await says(), /Positions No other positions\./);
      await shut();
    });

    await t.test("reads that are out are named, beside the row that has landed", async () => {
      await open("pendle", { wallet: "8", late: true });
      await page.waitForSelector("[data-wallet-elsewhere-row=pendle]");
      assert.match(await says(), /Reading liquidity positions and CoW Protocol trades…/);
      await page.evaluate(() => window.probe.land());
      await settled();
      assert.doesNotMatch(await says(), /Reading|No other positions/);
      assert.deepEqual(asked, []);
      await shut();
    });

    await t.test("a read that failed is named, under the row that was found", async () => {
      await open("pendle", { wallet: "9", cowFailed: true });
      await settled();
      assert.equal((await rows()).length, 1);
      assert.equal(await failure(), "CoW Protocol trades on Ethereum could not be read.");
      assert.equal(await buttons(), 1);
      await shut();
    });

    await t.test("a listing that failed is named, and Try again reads the page again", async () => {
      await open("pendle", { wallet: "a", read: { trailPartial: ["Fluid on Ethereum"] } });
      await settled();
      assert.equal(await failure(), "Fluid on Ethereum could not be read.");
      const before = await page.evaluate(() => window.probe.refreshed);
      await menu.getByRole("button", { name: "Try again" }).click();
      assert.equal(await page.evaluate(() => window.probe.refreshed), before + 1);
      await shut();
    });

    await t.test("an answer cut short with nothing in it is said to be partial", async () => {
      const source = { foundThrough: 5 };
      await open("pendle", { wallet: "b", pendle: { open: 0, failed: false }, source });
      await settled();
      assert.match(await says(), /Balancer V3 on Ethereum answered in part, so a position may be missing\./);
      assert.doesNotMatch(await says(), /No other positions/);
      await shut();
    });

    await t.test("the protocols' read failed: its line, and the other rows under it", async () => {
      await open("trades", { wallet: "c", pendle: null, read: { error: "no answer", trail: undefined } });
      await settled();
      assert.equal(await failure(), "The positions could not be read.");
      assert.equal(await buttons(), 1);
      assert.doesNotMatch(await says(), /No other positions/);
      assert.deepEqual(
        (await rows()).map(([label]) => label.split(": ")[0]),
        ["CoW", "Pendle"],
      );
      assert.deepEqual(asked, ["c pendle"]);
      await shut();
    });

    await t.test("hidden testnet positions are said to be hidden", async () => {
      await open("pendle", { wallet: "d", pendle: { open: 0, failed: false }, testnet: true });
      await settled();
      assert.match(await says(), /hidden while Include testnets is off\./);
      assert.doesNotMatch(await says(), /No other positions/);
      await shut();
    });
  } finally {
    await browser.close();
  }
});
