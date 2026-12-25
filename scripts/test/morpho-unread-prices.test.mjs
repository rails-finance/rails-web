// A Morpho position whose stored prices were not read (hooks/useMorphoFlows.ts):
// no chart and a Try again that says so, no chain read, the event's debt still
// in its cells; and the read asked again draws the chart. Before the series is
// known nothing is asked, and an event that arrives asks for its day alone.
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

test(
  "nothing is asked before the position's tokens are in; then the store once, and a new event's day alone",
  opts,
  async () => {
    const { ctx, page } = await openPage(browser, { html: shell(""), js });
    const state = () => page.evaluate(() => window.t.state());
    const done = () => page.waitForFunction(() => window.t.state().read === "done", null, { timeout: 10_000 });
    await page.evaluate(() => (window.t.answers(200), window.t.first("reading"), window.t.mount()));
    await page.waitForTimeout(300);
    const before = await state();
    assert.deepEqual([before.store, before.blocks, before.read], [0, 0, "reading"]);
    await page.evaluate(() => window.t.known());
    await done();
    const read = await state();
    assert.equal(read.store, 1);
    assert.ok(read.blocks > 1);
    await page.evaluate(() => window.t.arrives());
    await done();
    const after = await state();
    assert.equal(after.store, 1);
    assert.ok(after.blocks - read.blocks <= 1, `${after.blocks - read.blocks} more`);
    await ctx.close();
  },
);

test("an oracle the live read did not give: no chart, and Try again looks for it", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate(() => (window.t.answers(200), window.t.first("unread"), window.t.mount()));
  await page.waitForFunction(() => window.t.state().read === "failed", null, { timeout: 10_000 });
  await page.evaluate(() => window.t.again());
  const s = await page.evaluate(() => window.t.state());
  assert.deepEqual(
    [s.searched, s.store, s.blocks, s.unread, s.drawn],
    [1, 0, 0, "the collateral's prices were", false],
  );
  await page.evaluate(() => window.t.known());
  await page.waitForFunction(() => window.t.state().drawn, null, { timeout: 10_000 });
  await ctx.close();
});

test("while a new event's day is read the chart stays as it was, then takes the event", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const state = () => page.evaluate(() => window.t.state());
  await page.evaluate(() => (window.t.answers(200), window.t.first("reading"), window.t.mount(), window.t.known()));
  await page.waitForFunction(() => window.t.state().read === "done", null, { timeout: 10_000 });
  const before = await state();
  await page.evaluate(() => (window.t.reads(), window.t.hold(), window.t.arrives()));
  await page.waitForTimeout(200);
  const during = await state();
  assert.deepEqual([during.read, during.drawn, during.rows], ["done", true, before.rows]);
  await page.evaluate(() => window.t.release());
  await page.waitForFunction((n) => window.t.state().rows > n, before.rows, { timeout: 10_000 });
  assert.deepEqual([...new Set(await page.evaluate(() => window.t.reads()))], ["done"]);
  await ctx.close();
});

test("days whose request failed are counted, and Try again reads them", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const state = () => page.evaluate(() => window.t.state());
  await page.evaluate(() => (window.t.answers(200), window.t.blocks(502), window.t.mount()));
  await page.waitForFunction(() => window.t.state().unreadDays > 0, null, { timeout: 10_000 });
  const failed = await state();
  assert.deepEqual([failed.read, failed.again], ["done", true]);
  await page.evaluate(() => (window.t.blocks(200), window.t.again()));
  await page.waitForFunction(() => window.t.state().unreadDays === 0, null, { timeout: 10_000 });
  assert.equal((await state()).again, false);
  await ctx.close();
});

test("an open position's flows wait for its first live read; one with no price offers it again", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const state = () => page.evaluate(() => window.t.state());
  await page.evaluate(() => (window.t.answers(200), window.t.open(), window.t.mount()));
  await page.waitForFunction(() => window.t.state().blocks > 0, null, { timeout: 10_000 });
  await page.waitForTimeout(200);
  const out = await state();
  assert.deepEqual([out.read, out.drawn], ["reading", false]);
  await page.evaluate(() => window.t.settles());
  const settled = await state();
  assert.deepEqual([settled.read, settled.drawn, settled.nowUnread], ["done", true, true]);
  // Try again makes the live read, not the days', and the chart stays.
  await page.evaluate(() => (window.t.again(), window.t.settles(false)));
  const retried = await state();
  assert.deepEqual([retried.searched, retried.blocks], [1, settled.blocks]);
  assert.deepEqual([retried.read, retried.drawn], ["done", true]);
  await ctx.close();
});
