// When a position page reads its opening balance, and what it says of its
// history meanwhile (hooks/useOpeningBalance.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("opening-balance.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

const PATH = "/api/x/timeline/summary";

/** A page asking `first`; the route answers each read's `wallet` as `n`, or 500 for "bad". */
async function open(first) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const reads = [];
  await page.route(`**${PATH}**`, (r) => {
    const q = new URL(r.request().url()).searchParams;
    reads.push(q.toString());
    return q.get("wallet") === "bad"
      ? r.fulfill({ status: 500, body: "" })
      : r.fulfill({ json: { n: q.get("wallet") } });
  });
  await page.evaluate((a) => window.t.mount(a), first);
  await page.waitForTimeout(150);
  return { ctx, page, reads, seen: () => page.evaluate(() => window.t.seen()) };
}
const ask = (over = {}) => ({ cutoffBlock: 9, initial: null, path: PATH, params: { wallet: "a" }, ...over });

test("a page that holds every event reads nothing", opts, async () => {
  const p = await open(ask({ cutoffBlock: null }));
  assert.deepEqual([await p.seen(), p.reads], [["whole/null/-"], []]);
  await p.ctx.close();
});

test("the server's answer is not read again", opts, async () => {
  const p = await open(ask({ initial: { n: "seed" } }));
  assert.deepEqual([await p.seen(), p.reads], [["ready/9/seed"], []]);
  await p.ctx.close();
});

test("without it the balance is read once, pending until it lands", opts, async () => {
  const p = await open(ask());
  assert.deepEqual([await p.seen(), p.reads], [["pending/9/-", "ready/9/a"], ["cutoffBlock=9&wallet=a"]]);
  await p.page.evaluate((a) => window.t.ask(a), ask());
  await p.page.waitForTimeout(100);
  assert.equal(p.reads.length, 1, "a render with the same position reads nothing");
  await p.ctx.close();
});

test("a failed read says so, and another position is read afresh", opts, async () => {
  const p = await open(ask({ params: { wallet: "bad" } }));
  assert.deepEqual(await p.seen(), ["pending/9/-", "failed/9/-"]);
  await p.page.evaluate((a) => window.t.ask(a), ask());
  await p.page.waitForTimeout(150);
  assert.deepEqual((await p.seen()).slice(2), ["pending/9/-", "ready/9/a"]);
  assert.equal(p.reads.length, 2);
  await p.ctx.close();
});

test("a position with no address yet reads nothing", opts, async () => {
  const p = await open(ask({ path: null }));
  assert.deepEqual([await p.seen(), p.reads], [["pending/9/-"], []]);
  await p.ctx.close();
});
