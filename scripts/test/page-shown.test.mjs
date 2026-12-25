// A page shown without its life does not add it later
// (components/shared/position-page/page-shown.ts), and a Compound V2 event page
// waits for no life, as nothing on it asks for one.
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("page-shown.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

async function open() {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const t = async (fn, ...args) => {
    await page.evaluate(([f, a]) => void window.t[f](...a), [fn, args]);
    await page.waitForTimeout(30);
    return page.evaluate(() => window.t.state());
  };
  return { ctx, t };
}

test("a life unread when the page is shown stays unread until the reader asks", opts, async () => {
  const { ctx, t } = await open();
  assert.equal((await t("mount", { waiting: true, life: null })).shown, "reading");
  assert.equal((await t("move", { waiting: false, life: null })).shown, "unread");
  assert.equal((await t("move", { waiting: false, life: "life" })).shown, "unread", "it landed late");
  assert.equal((await t("release")).shown, "life");
  await ctx.close();
});

test("a life in hand when the page is shown stands, and so does one on a page with no placeholder", opts, async () => {
  const { ctx, t } = await open();
  await t("mount", { waiting: true, life: null });
  await t("move", { waiting: true, life: "life" });
  assert.equal((await t("move", { waiting: false, life: "life" })).shown, "life");
  await ctx.close();
  const still = await open();
  await still.t("mount", { waiting: false, life: null });
  assert.equal((await still.t("move", { waiting: false, life: "life" })).shown, "life");
  await still.ctx.close();
});

test("Compound V2: an event page opened by place asks for no history and is not held for its life", opts, async () => {
  const placed = await open();
  const got = await placed.t("flows", true);
  assert.deepEqual([got.told, got.histories], ["reading not asked not waited", 0]);
  const pressed = await placed.t("ask");
  assert.deepEqual([pressed.told, pressed.histories], ["reading asked not waited", 1], "Try again reads it");
  await placed.ctx.close();
  // A page with neither its days nor a life reads the history unasked, and
  // the chart waits for it as the life does.
  const plain = await open();
  const read = await plain.t("flows", false);
  assert.deepEqual([read.told, read.histories], ["reading asked waited", 1]);
  await plain.ctx.close();
});
