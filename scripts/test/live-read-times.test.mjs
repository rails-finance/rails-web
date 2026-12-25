// A live read that names its block's time leaves the page nothing to ask for
// it: an Aave family page's notes (hooks/useAaveFamilyNotes.ts) read the
// chain's head only where the answer has no time, and a card's stamp
// (components/shared/position-read.tsx) keeps the time the server gave the same
// block. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("live-read-times.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
after(() => browser?.close());

/** The page, and the api paths it asked for. */
async function open() {
  const { page, ctx } = await openPage(browser, { html: shell(""), js });
  const asked = [];
  await page.route("**/api/**", (r) => {
    const { pathname, search } = new URL(r.request().url());
    asked.push(pathname + search);
    return r.fulfill({ json: { blockNumber: 101, blockTimestamp: 1_700_000_012 } });
  });
  return { page, ctx, asked };
}

test("an Aave family page asks for the head only where its live read has no time", opts, async () => {
  const chain = { chainStale: false, blockNumber: 100, reserves: [] };
  for (const [got, asks] of [
    [null, []],
    [{ ...chain, chainStale: true }, []],
    [{ ...chain, head: { blockTime: 1_700_000_000 } }, []],
    [chain, ["/api/head?chain=1"]],
  ]) {
    const { page, ctx, asked } = await open();
    await page.evaluate((c) => window.t.notes(c), got);
    await page.waitForTimeout(100);
    assert.deepEqual(asked, asks);
    await ctx.close();
  }
});

test("a live read of the block the server timed keeps that time; another block's is asked for", opts, async () => {
  const at = 1_700_000_000;
  const live = { kind: "chain", block: 100, at: null };
  const ask = ["/api/chain/block-time?chain=1&block=100"];
  for (const [served, asks, time] of [
    [{ kind: "chain", block: 100, at }, [], "22:13 UTC"],
    [{ kind: "index", block: 100, at }, [], "22:13 UTC"],
    [{ kind: "index", block: 99, at: at - 60 }, ask, "22:13 UTC"],
    // Taken a minute after its block.
    [{ kind: "stored", block: 100, at: at + 60 }, ask, "22:13 UTC"],
  ]) {
    const { page, ctx, asked } = await open();
    await page.evaluate(([s, l]) => window.t.stamp(s, l), [served, live]);
    await page.waitForTimeout(100);
    assert.deepEqual(asked, asks);
    assert.ok((await page.locator("body").innerText()).includes(time));
    await ctx.close();
  }
});
