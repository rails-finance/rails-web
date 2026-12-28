// A market note is a card of the list beside a pane (components/shared/note-row-shell.tsx,
// pane-select.tsx): a press, a step and the scrubber choose it as they do an
// event, it holds no transaction and no event, and a hidden one is no stop.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("pane-notes.dom.tsx")]);
after(() => browser?.close());
const skip = browser ? false : "no browser";
const open = async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate(() => window.t.mount());
  await page.waitForTimeout(100);
  return {
    ctx,
    page,
    card: () => page.evaluate(() => window.t.at().card),
    run: async (name, ...args) => {
      const out = await page.evaluate(([n, a]) => window.t[n](...a), [name, args]);
      await page.waitForTimeout(50);
      return out;
    },
  };
};

test("a press chooses a note, with its moment and no transaction or event", { skip }, async () => {
  const { ctx, page, run } = await open();
  await run("press", "alone");
  const at = await run("at");
  assert.equal(at.card, "note:alone");
  assert.deepEqual([at.tx, at.events], [null, []]);
  assert.equal(new Date(at.ts * 1000).getUTCHours(), 12);
  assert.equal(await page.locator('[data-market-note="alone"]').getAttribute("data-pane-at"), "");
  assert.equal(await page.locator("[data-row-body]").count(), 0, "the row opens nothing in place");
  await ctx.close();
});

test("the row's name says who set the note; the strip's words for its day do not", { skip }, async () => {
  const { ctx, page, run } = await open();
  const name = (id) => page.locator(`[data-market-note="${id}"] button`).getAttribute("aria-label");
  assert.equal(await name("top"), "top, set by governance");
  assert.equal(await name("alone"), "alone");
  assert.deepEqual((await run("at")).words.toSorted(), ["alone", "same", "top"]);
  await ctx.close();
});

test("the steps stop at every event and note, in the list's order, both ways", { skip }, async () => {
  const { ctx, run, card } = await open();
  const order = ["note:top", "e0", "note:alone", "e1", "note:same", "e2"];
  await run("press", "top");
  const seen = [await card()];
  for (let i = 1; i < order.length; i++) {
    await run("step", -1);
    seen.push(await card());
  }
  assert.deepEqual(seen, order);
  assert.equal((await run("at")).oldest, true);
  const back = [await card()];
  for (let i = 1; i < order.length; i++) {
    await run("step", 1);
    back.push(await card());
  }
  assert.deepEqual(back, [...order].reverse());
  await ctx.close();
});

test("a day goes to its event, a day with a note alone to the note, and a mark to its own", { skip }, async () => {
  const { ctx, run, card } = await open();
  await run("seek", 26);
  assert.equal(await card(), "note:alone");
  await run("seek", 25);
  assert.equal(await card(), "e1");
  await run("seek", 20);
  assert.equal(await card(), "e1");
  await run("seek", 20, "note:same");
  assert.equal(await card(), "note:same");
  await ctx.close();
});

test("hidden, the notes are no stops, and a chosen one gives way to an event", { skip }, async () => {
  const { ctx, run, card } = await open();
  await run("press", "alone");
  assert.equal((await run("at")).stops, 3);
  await run("notes", false);
  assert.equal((await run("at")).stops, 0);
  assert.equal(await card(), "e1");
  await run("step", 1);
  assert.equal(await card(), "e0");
  await run("notes", true);
  assert.equal(await card(), "e0");
  await ctx.close();
});
