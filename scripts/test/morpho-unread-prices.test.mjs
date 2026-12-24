// A Morpho position whose stored prices were not read (hooks/useMorphoFlows.ts):
// no chart and a Try again that says so, no chain read, the event's debt still
// in its cells; and the read asked again draws the chart.
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("morpho-unread-prices.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

test("prices not read: Try again, the debt stays, and nothing is asked until the press", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const state = () => page.evaluate(() => window.t.state());
  const until = (read) => page.waitForFunction((r) => window.t.state().read === r, read, { timeout: 10_000 });
  await page.evaluate(() => window.t.mount());
  await until("failed");
  const failed = await state();
  assert.deepEqual([failed.store, failed.blocks, failed.drawn, failed.again], [2, 0, false, true]);
  assert.equal(failed.unread, "the collateral's prices were");
  assert.ok(failed.owed > 0);
  assert.equal(Number(String(failed.debt).replaceAll(",", "")) > 0, true, `the Debt cell reads ${failed.debt}`);
  // It does not ask again by itself.
  await page.waitForTimeout(1_200);
  assert.equal((await state()).store, 2);
  await page.evaluate(() => (window.t.answers(200), window.t.again()));
  await until("done");
  const read = await state();
  assert.deepEqual([read.store, read.drawn, read.unread, read.again], [3, true, null, false]);
  assert.ok(read.blocks > 0, "the store has no series, so the chain prices the days");
  await ctx.close();
});
