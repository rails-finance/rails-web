// A list that draws only the rows near the window states how many are drawn, so
// a census knows it has not seen the list (components/shared/near-rows.tsx).
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("near-rows.dom.tsx")]);
after(() => browser?.close());
const safari = await launch("webkit");
after(() => safari?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

test(
  "the count is of the rows drawn, wherever the page stands, and of all of them once all are drawn",
  opts,
  async () => {
    const { ctx, page } = await openPage(browser, { html: shell(""), js });
    const read = () =>
      page.evaluate(() => [
        Number(document.getElementById("list").getAttribute("data-timeline-rows-drawn")),
        document.querySelectorAll("[data-event-number]").length,
      ]);
    await page.waitForTimeout(300);
    const [top, drawnTop] = await read();
    assert.ok(top > 0 && top < 100, `${top}`);
    assert.equal(top, drawnTop);
    await page.evaluate(() => scrollTo(0, 9000));
    await page.waitForTimeout(500);
    const [mid, drawnMid] = await read();
    assert.ok(mid < 100, `${mid}`);
    assert.equal(mid, drawnMid);
    await page.getByRole("button", { name: "all" }).click();
    await page.waitForTimeout(100);
    assert.deepEqual(await read(), [300, 300]);
    await ctx.close();
  },
);

test("a list that draws its first rows alone finds the one at the window's top", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  await page.getByRole("button", { name: "fifty" }).click();
  await page.waitForFunction(() => document.querySelectorAll("[data-event-number]").length === 50);
  const at = (i) =>
    page.evaluate((n) => {
      document.getElementById(`r${n}`).scrollIntoView();
      const top = [...document.querySelectorAll("[data-event-number]")].findIndex(
        (e) => e.getBoundingClientRect().bottom > 0,
      );
      return [window.first(), top];
    }, i);
  for (const i of [0, 12, 30]) {
    const [first, top] = await at(i);
    assert.equal(first, top, `row ${i}`);
  }
  await ctx.close();
});

/** Scrolls to `to`, and by 40 more between the rows' places being noted and the
 *  new rows drawn. Returns where the page stands, and a row's place in the
 *  window before the draw and after it settles. */
const between = (page, to) =>
  page.evaluate(async (to) => {
    const rest = (ms) => new Promise((r) => setTimeout(r, ms));
    const place = (id) => document.getElementById(id)?.getBoundingClientRect().top ?? null;
    const raf = window.requestAnimationFrame;
    const got = { late: 0 };
    window.requestAnimationFrame = (go) =>
      raf((t) => {
        go(t);
        if (got.late++) return;
        scrollBy(0, 40);
        got.row = `r${window.first()}`;
        got.was = place(got.row);
        got.y = scrollY;
        got.high = document.documentElement.scrollHeight;
      });
    scrollTo(0, to);
    await rest(400);
    window.requestAnimationFrame = raf;
    return { ...got, is: place(got.row), end: scrollY, grew: document.documentElement.scrollHeight - got.high };
  }, to);

for (const [engine, at] of [
  ["Chromium", browser],
  ["WebKit", safari],
]) {
  const opts = { skip: at ? false : `${engine} did not start` };
  test(`a scroll before the new rows are drawn is not undone, in ${engine}`, opts, async () => {
    for (const [query, stops] of [
      ["", [3000, 4500, 9000, 6000]],
      ["?group", [3000, 25_000]],
    ]) {
      const { ctx, page } = await openPage(at, { html: shell(""), js, query });
      await page.waitForTimeout(300);
      for (const to of stops) {
        const got = await between(page, to);
        assert.ok(got.late > 0, `no row changed at ${to}`);
        assert.equal(got.end, to + 40, `${query} at ${to}`);
      }
      await ctx.close();
    }
  });

  test(`a scroll before the page's first rows are drawn is not undone, in ${engine}`, opts, async () => {
    const early = `const raf = window.requestAnimationFrame;
      window.requestAnimationFrame = (go) => raf((t) => (go(t), window.early || (window.early = true) && scrollBy(0, 40)));`;
    const { ctx, page } = await openPage(at, { html: shell(""), js: early + js, query: "?uneven" });
    await page.waitForTimeout(400);
    assert.deepEqual(await page.evaluate(() => [window.early, scrollY]), [true, 40]);
    assert.ok(
      (await page.evaluate(() => document.querySelectorAll("[data-event-number]").length)) > 12,
      "no rows drawn",
    );
    await ctx.close();
  });

  test(`rows of heights not foreseen come in over the window and it stays on its row, in ${engine}`, opts, async () => {
    const { ctx, page } = await openPage(at, { html: shell(""), js, query: "?uneven" });
    await page.waitForTimeout(300);
    await page.evaluate(() => scrollTo(0, 12_000));
    await page.waitForTimeout(400);
    let moved = 0;
    for (let i = 0; i < 6; i++) {
      const y = await page.evaluate(() => scrollY);
      const got = await between(page, y - 640);
      if (got.was == null) continue;
      assert.ok(Math.abs(got.is - got.was) <= 1, `${got.row} at ${got.was} then ${got.is}`);
      if (Math.abs(got.end - got.y) >= 1) moved++;
    }
    assert.ok(moved > 0, "no row over the window changed its height");
    await ctx.close();
  });
}
