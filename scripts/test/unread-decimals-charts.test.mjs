// The chart of an account that moved a token whose decimals were not read (Aave
// on Base, Compound V3, PWN, Dolomite, Fluid): none is drawn, the panel names the token, and
// Compound's base figures stay. Offline: every request is answered 404.
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("unread-decimals-charts.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

for (const [family, token] of [
  ["aave", "WETH"],
  ["compound", null],
  ["pwn", "USDC"],
  ["dolomite", "WETH"],
  ["fluid", "WBTC"],
])
  test(`${family}: a chart with every token read, and none with one unread`, opts, async () => {
    const shown = async (unread) => {
      const { ctx, page } = await openPage(browser, { html: shell(""), js });
      await page.evaluate(([f, u]) => window.t.mount(f, u), [family, unread]);
      await page.waitForFunction(() => window.t.state().read !== "reading", null, { timeout: 10_000 });
      const state = await page.evaluate(() => window.t.state());
      await ctx.close();
      return state;
    };
    const read = await shown(false);
    assert.deepEqual([read.read, read.unread, read.drawn], ["done", null, true]);
    const unread = await shown(true);
    assert.deepEqual([unread.read, unread.drawn], ["failed", false]);
    const named = unread.unread.match(/^the decimals of (\S+) were$/)?.[1];
    assert.ok(named && (token == null || named === token), unread.unread);
    assert.ok(unread.text.includes(`The decimals of ${named} were not read`), unread.text);
    // Fluid's decimals come with the index's row, which a reload reads again.
    assert.equal(unread.text.includes("Reload to try again."), family !== "fluid");
    assert.equal(unread.asked, read.asked);
    if (family === "compound") assert.equal(unread.base, true);
  });

test("a Fluid vault of an unknown type with no collateral symbol ends its wait", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate(() => window.t.mount("nameless", false));
  await page.waitForFunction(() => window.t.state().read !== "reading", null, { timeout: 10_000 });
  const { read, drawn } = await page.evaluate(() => window.t.state());
  assert.deepEqual([read, drawn], ["done", true]);
  await ctx.close();
});
