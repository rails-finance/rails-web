// What a position page reads that its server did not, and what it holds while
// those reads are out, fail, or land late (hooks/usePositionTail.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("position-tail.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

/** A page over `first`, and the calls that answer its reads. */
async function open(first) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const t = (fn, ...args) => page.evaluate(([f, a]) => window.t[f](...a), [fn, args]);
  await t("mount", first);
  return {
    ctx,
    ask: (a) => t("ask", a),
    retry: () => t("retry"),
    answer: (name, a) => t("answer", name, a),
    state: async () => {
      await page.waitForTimeout(40);
      return t("state");
    },
  };
}
const EVENTS = { ok: { events: ["e", "f"], cutoffBlock: 7 } };

test("a page the server seeded reads nothing", opts, async () => {
  const p = await open({ position: "a", events: ["s"] });
  assert.deepEqual(await p.state(), { out: [], seen: ["row -, events s"] });
  await p.ctx.close();
});

test("a page it did not seed reads both, and shows them together", opts, async () => {
  const p = await open({ position: "a" });
  assert.deepEqual(await p.state(), { out: ["row a", "events a"], seen: ["row -, events -, loading, unsettled"] });
  await p.answer("row a", { ok: "A" });
  assert.deepEqual((await p.state()).seen, []);
  await p.answer("events a", EVENTS);
  assert.deepEqual(await p.state(), { out: [], seen: ["row A, events ef, from 7"] });
  await p.ctx.close();
});

test("a row the server failed to read is read alone, its slot waiting", opts, async () => {
  const p = await open({ position: "a", events: ["s"], positionsFailed: true });
  assert.deepEqual(await p.state(), { out: ["row a"], seen: ["row -, events s, card pending, unsettled"] });
  await p.answer("row a", { fail: true });
  assert.deepEqual((await p.state()).seen, ["row -, events s, card failed"]);
  await p.retry();
  await p.answer("row a", { ok: "A" });
  assert.deepEqual(await p.state(), { out: [], seen: ["row -, events s, card pending", "row A, events s"] });
  await p.ctx.close();
});

test("a failed history says so, and a retry reads only that again", opts, async () => {
  const p = await open({ position: "a" });
  await p.answer("row a", { ok: "A" });
  await p.answer("events a", { fail: true });
  assert.deepEqual((await p.state()).seen.at(-1), "row A, events -, failed");
  await p.retry();
  assert.deepEqual(await p.state(), { out: ["events a"], seen: ["row A, events -, loading"] });
  await p.answer("events a", EVENTS);
  assert.deepEqual((await p.state()).seen, ["row A, events ef, from 7"]);
  await p.ctx.close();
});

test("where both fail, the history's notice stands alone and a retry reads both", opts, async () => {
  const p = await open({ position: "a" });
  await p.answer("row a", { fail: true });
  await p.answer("events a", { fail: true });
  assert.deepEqual((await p.state()).seen.at(-1), "row -, events -, failed");
  await p.retry();
  assert.deepEqual((await p.state()).out, ["row a", "events a"]);
  await p.ctx.close();
});

test("an answer for a position the page has left is dropped", opts, async () => {
  const p = await open({ position: "a" });
  await p.ask({ position: "b" });
  assert.deepEqual((await p.state()).out, ["row a", "events a", "row b", "events b"]);
  await p.answer("row b", { ok: "B" });
  await p.answer("events b", EVENTS);
  assert.deepEqual((await p.state()).seen, ["row B, events ef, from 7"]);
  await p.answer("row a", { ok: "A" });
  await p.answer("events a", { fail: true });
  assert.deepEqual(await p.state(), { out: [], seen: [] });
  await p.ctx.close();
});

test("a position with no name yet reads nothing", opts, async () => {
  const p = await open({ position: null });
  assert.deepEqual((await p.state()).out, []);
  await p.ctx.close();
});

test("a family the index groups makes one read, of its rows", opts, async () => {
  const p = await open({ position: "a", grouped: true });
  assert.deepEqual((await p.state()).out, ["row a", "rows a"]);
  await p.answer("row a", { ok: "A" });
  await p.answer("rows a", EVENTS);
  assert.deepEqual(await p.state(), { out: [], seen: ["row A, events ef, from 7, grouped"] });
  await p.ctx.close();
});
