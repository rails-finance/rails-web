// "More" at the end of the overview's summary (components/shared/standing-more.tsx)
// follows the summary: one that mounts after the flows panel, and one that
// mounts again, each hold the one button, and what it opened stays open.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("standing-more.dom.tsx")]);
after(() => browser?.close());
const skip = browser ? false : "no Chromium to launch";
const open = async (first) => {
  const { page } = await openPage(browser, { html: shell(".hidden{display:none}"), js });
  await page.evaluate((x) => window.t.mount(x), first);
  await page.waitForSelector('button[aria-label$="about this position"]');
  return {
    page,
    read: () => page.evaluate(() => window.t.read()),
    summary: (key) => page.evaluate((k) => window.t.summary(k), key),
  };
};

test("a summary that mounts after the panel takes the button", { skip }, async () => {
  const { read, summary } = await open(null);
  assert.deepEqual((await read()).buttons, [["", null]], "the (i) stands until there is a summary");
  await summary("a");
  const got = await read();
  assert.deepEqual(got.buttons, [["More", "a"]]);
  assert.equal(got.summary, "It holds 1 WETH. More");
});

test("a summary that mounts again keeps the button, and what it opened", { skip }, async () => {
  const { page, read, summary } = await open("a");
  assert.deepEqual((await read()).buttons, [["More", "a"]]);
  await page.click("[data-summary] button");
  assert.deepEqual(await read(), { buttons: [["Less", "a"]], summary: "It holds 1 WETH. Less", shown: true });
  await summary("b");
  assert.deepEqual(await read(), { buttons: [["Less", "b"]], summary: "It holds 1 WETH. Less", shown: true });
  await summary(null);
  assert.deepEqual((await read()).buttons, [["", null]]);
  await summary("c");
  await page.click("[data-summary] button");
  assert.deepEqual(await read(), { buttons: [["More", "c"]], summary: "It holds 1 WETH. More", shown: false });
});

test(
  "a chart drawn before the live read decides nothing: the text is counted once the read is in",
  { skip },
  async () => {
    for (const [added, more] of [
      [10, 0],
      [11, 1],
    ]) {
      const { page } = await openPage(browser, { html: shell(".hidden{display:none}"), js });
      await page.evaluate(() => window.t.text());
      await page.waitForSelector("[data-more-wait]", { state: "attached" });
      const stands = () => page.evaluate(() => window.t.stands());
      assert.deepEqual(await stands(), { waits: 1, more: 0, open: false, out: "reading" });
      await page.evaluate((n) => window.t.live(n), added);
      assert.deepEqual(await stands(), { waits: 0, more, open: more === 0, out: null });
    }
  },
);
