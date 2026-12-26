// A Liquity V2 Trove's redemption queue is read once a page view, and a read
// with no answer is never a 0 (hooks/useDebtInFront.ts).
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("debt-in-front.dom.tsx")]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

/** Runs each step in one page and gives what the hook held after it. */
async function run(steps) {
  const { page, ctx } = await openPage(browser, { html: shell(""), js });
  try {
    const out = [];
    for (const [name, ...args] of steps) out.push(await page.evaluate(([n, a]) => window.t[n](...a), [name, args]));
    return out;
  } finally {
    await ctx.close();
  }
}
const UNREAD = { debtInFront: null, trovesAhead: null, queueDebtTotal: null, lastZombieTroveId: null, loading: false };

test("an open Trove asks once, however often its page draws", opts, async () => {
  const answer = { debtInFront: 0, trovesAhead: 0, queueDebtTotal: 9, lastZombieTroveId: "0" };
  const [closed, first, again, got, after] = await run([
    ["draw", false],
    ["draw", true],
    ["draw", true],
    ["settle", 200, { data: answer }],
    ["draw", true],
  ]);
  assert.deepEqual([closed.asked, closed.last], [[], UNREAD]);
  assert.deepEqual(first.last, { ...UNREAD, loading: true });
  assert.equal(again.asked.length, 1);
  assert.deepEqual(got.last, { ...answer, loading: false });
  assert.deepEqual(after.asked, ["/api/liquity-v2/debt-in-front?collateralType=WETH&troveId=7"]);
});

test("a read that fails, or answers without the figure, is unread", opts, async () => {
  for (const [status, body] of [
    [500, { error: "x" }],
    [200, { data: null }],
  ]) {
    const [, got] = await run([
      ["draw", true],
      ["settle", status, body],
    ]);
    assert.deepEqual(got.last, UNREAD);
  }
});

test("a fixture page answers from its file and asks nothing", opts, async () => {
  const troveQueue = { debtInFront: 5, trovesAhead: 1, queueDebtTotal: 20, lastZombieTroveId: "0" };
  const [held, none] = await run([
    ["draw", true, { troveQueue }],
    ["draw", true, {}],
  ]);
  assert.deepEqual([held.asked, held.last], [[], { ...troveQueue, loading: false }]);
  assert.deepEqual([none.asked, none.last], [[], UNREAD]);
});
