// Back on a list whose rows open a page (ui-jobs 1354): its table is scrolled
// sideways to where it was from the first frame, and the row a finger opened
// is filled for about a second, once. A mouse's row is not. A list opened anew
// starts at its left with nothing filled. What is kept is in the list's history
// entry, written with no word to the router. In Chromium and WebKit.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [chromium, webkit] = await Promise.all([launch("chromium"), launch("webkit")]);
const some = chromium ?? webkit;
const js = some ? await bundle("list-return.dom.tsx") : null;
const html = some
  ? shell(await stylesheet(["../components", "../app", "../lib"])).replace(
      "<head>",
      '<head><meta name="viewport" content="width=device-width">',
    )
  : null;
after(() => Promise.all([chromium?.close(), webkit?.close()]));

const PHONE = { width: 390, height: 844 };
const FRAME = "[data-dt-frame]";
const row = (n) => `${FRAME} tbody > tr:nth-child(${n})`;

const at = (page) =>
  page.evaluate(() => {
    const lit = [...document.querySelectorAll("[data-returned]")];
    const cell = lit[0] && getComputedStyle(lit[0], "::before").content !== "none" ? lit[0] : lit[0]?.firstElementChild;
    const probe = document.createElement("i");
    probe.style.color = "var(--surface-row-hover)";
    document.body.append(probe);
    const fill = getComputedStyle(probe).color;
    probe.remove();
    return {
      lit: lit.map((el) => el.querySelector("[data-row-link]").getAttribute("href")),
      filled: cell ? getComputedStyle(cell, "::before").backgroundColor === fill : false,
      left: Math.round(document.querySelector("[data-dt-frame]")?.scrollLeft ?? -1),
      y: Math.round(scrollY),
      height: document.documentElement.scrollHeight,
      focus: document.activeElement?.tagName,
      state: history.state,
      frames: window.probe.frames,
    };
  });
const lefts = (page) =>
  page.evaluate(async () => {
    const frame = document.querySelector("[data-dt-frame]");
    frame.scrollLeft = 160;
    scrollTo(0, 500);
    await new Promise((r) => setTimeout(r, 400));
    return Math.round(frame.scrollLeft);
  });
const back = async (page) => {
  await page.evaluate(() => history.back());
  await page.waitForSelector(FRAME);
};
const open = async (browser, how) => {
  const { ctx, page } = await openPage(browser, { html, js, viewport: PHONE, hasTouch: true, ...how });
  page.setDefaultTimeout(8000);
  return { page, done: () => ctx.close() };
};

for (const [name, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
]) {
  const opts = { skip: browser ? false : "the browser did not start" };

  test(
    `${name}: a row a finger opened is filled on the way back, once, and the table keeps its place`,
    opts,
    async () => {
      const { page, done } = await open(browser);
      assert.equal(await lefts(page), 160);
      const was = await at(page);
      const href = await page.locator(`${row(12)} [data-row-link]`).getAttribute("href");
      await page.locator(row(12)).tap();
      await page.waitForFunction(() => !document.querySelector("[data-dt-frame]"));
      await back(page);
      await page.waitForSelector("[data-returned]");
      const now = await at(page);
      assert.deepEqual([now.lit, now.filled, now.left, now.y], [[href], true, 160, was.y]);
      assert.deepEqual([now.height, now.focus], [was.height, "BODY"], "nothing moves and nothing takes the focus");
      assert.ok(now.frames.length > 0 && now.frames.every((x) => x === 160), `its places: ${now.frames}`);
      assert.equal(now.state.tree, "list", "the router's own state stands");
      assert.equal(now.state.railsList.row, undefined, "the row is not kept once shown");
      await page.waitForTimeout(1300);
      assert.deepEqual((await at(page)).lit, []);
      // Another page and back again, by something other than a row.
      await page.evaluate(() => window.probe.open("/elsewhere"));
      await back(page);
      await page.waitForTimeout(400);
      const again = await at(page);
      assert.deepEqual([again.lit, again.left], [[], 160]);
      await done();
    },
  );

  test(`${name}: a list opened anew starts at its left, and forward to the first finds its place`, opts, async () => {
    const { page, done } = await open(browser);
    await lefts(page);
    await page.locator(row(12)).tap();
    await page.waitForFunction(() => !document.querySelector("[data-dt-frame]"));
    await page.evaluate(() => window.probe.open("/"));
    await page.waitForTimeout(400);
    const anew = await at(page);
    assert.deepEqual([anew.lit, anew.left, anew.state.railsList], [[], 0, undefined]);
    await page.evaluate(() => history.go(-2));
    await page.waitForSelector("[data-returned]");
    assert.equal((await at(page)).left, 160);
    await done();
  });

  test(`${name}: a mouse's row is not filled, and a wide table keeps its place on a narrow window`, opts, async () => {
    const { page, done } = await open(browser, { viewport: { width: 800, height: 900 }, hasTouch: false });
    const vaults = page.locator('div:has(> table[aria-label="Vaults"])');
    await vaults.scrollIntoViewIfNeeded();
    // The press is on the row's part in view, so that nothing moves for it.
    assert.equal(await vaults.evaluate((el) => ((el.scrollLeft = 160), el.scrollLeft)), 160);
    const { x, y, width, height } = await vaults.boundingBox();
    await page.mouse.click(x + width / 2, y + height - 20);
    await page.waitForFunction(() => location.pathname === "/vault/3");
    await back(page);
    await page.waitForTimeout(400);
    assert.deepEqual((await at(page)).lit, []);
    assert.equal(await vaults.evaluate((el) => el.scrollLeft), 160);
    await done();
  });

  test(
    `${name}: a finger's row is filled on a tablet, where the row is a card, its icon pressed or its room`,
    opts,
    async () => {
      const seen = [];
      for (const target of [row(3), `${row(3)} [data-asset-cluster]:visible >> nth=0`]) {
        const { page, done } = await open(browser, { viewport: { width: 820, height: 1100 } });
        await page.evaluate(() => ((window.probe.holds = true), window.probe.draw()));
        await page.evaluate(() => scrollTo(0, 120));
        await page.waitForTimeout(300);
        const was = await at(page);
        await page.locator(target).tap();
        await page.waitForFunction(() => !document.querySelector("[data-dt-frame]"));
        await back(page);
        await page.waitForSelector("[data-returned]");
        const { lit, filled, left, y, height } = await at(page);
        assert.deepEqual([filled, left, y, height], [true, was.left, was.y, was.height], target);
        seen.push({ lit, left, y });
        await done();
      }
      assert.deepEqual(seen[1], seen[0]);
    },
  );

  test(`${name}: a row that comes late is filled, and one that has gone is not`, opts, async () => {
    const { page, done } = await open(browser);
    const visit = async () => {
      await page.locator(row(4)).tap();
      await page.waitForFunction(() => !document.querySelector("[data-dt-frame]"));
    };
    await visit();
    await page.evaluate(() => (window.probe.from = 20));
    await back(page);
    await page.waitForTimeout(300);
    assert.deepEqual((await at(page)).lit, []);
    await page.evaluate(() => ((window.probe.from = 0), window.probe.draw()));
    await page.waitForSelector("[data-returned]");
    await page.waitForTimeout(1200);
    const wallet = (await page.locator(`${row(4)} [data-row-link]`).getAttribute("href")).split("/").at(-1);
    await visit();
    await page.evaluate((w) => (window.probe.gone = w), wallet);
    await back(page);
    await page.waitForTimeout(400);
    assert.deepEqual((await at(page)).lit, []);
    await page.locator("h1").tap();
    assert.equal((await at(page)).state.railsList.row, undefined, "a reader who goes on is not shown it later");
    await done();
  });

  test(`${name}: a sideways scroll draws nothing again and says nothing to the router`, opts, async () => {
    const { page, done } = await open(browser);
    const asked = [];
    page.on("request", (r) => asked.push(r.url()));
    const was = await page.evaluate(() => ({ ...window.probe }));
    for (const x of [40, 90, 160])
      await page.evaluate((left) => (document.querySelector("[data-dt-frame]").scrollLeft = left), x);
    await page.waitForTimeout(500);
    const now = await page.evaluate(() => ({ ...window.probe, state: history.state }));
    assert.equal(now.writes - was.writes, 1, "one write, as the scroll stops");
    assert.deepEqual([now.draws, now.routed, asked], [was.draws, was.routed, []]);
    assert.deepEqual(
      [now.state.__NA, now.state.tree, now.state.railsList.left["Aave V3 positions"]],
      [true, "list", 160],
    );
    // Safari refuses a page's 101st write in 30 seconds.
    await page.evaluate(() => (window.probe.refuse = true));
    await page.locator(row(5)).tap();
    await page.waitForFunction(() => location.pathname.startsWith("/position/"));
    await done();
  });

  test(`${name}: with less motion asked for, the fill comes and goes with no fade`, opts, async () => {
    const { page, done } = await open(browser);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator(row(4)).tap();
    await page.waitForFunction(() => !document.querySelector("[data-dt-frame]"));
    await back(page);
    await page.waitForSelector("[data-returned]");
    await page.waitForTimeout(700);
    const late = await at(page);
    assert.deepEqual([late.lit.length, late.filled], [1, true], "still whole where the fade would be under way");
    await page.waitForSelector("[data-returned]", { state: "detached" });
    const bare = await page
      .locator(`${row(4)} > :first-child`)
      .evaluate((el) => getComputedStyle(el, "::before").backgroundColor);
    assert.equal(bare, "rgba(0, 0, 0, 0)");
    await done();
  });

  test(
    `${name}: with less motion asked for, the fill goes at once and every other row keeps its hover fade`,
    opts,
    async () => {
      const { page, done } = await open(browser, { viewport: { width: 1280, height: 900 } });
      const fades = () =>
        page.locator(`${row(6)} > :first-child`).evaluate((el) => getComputedStyle(el, "::before").transitionDuration);
      const was = await fades();
      assert.notEqual(was, "0s", "a row fades on hover");
      await page.emulateMedia({ reducedMotion: "reduce" });
      assert.equal(await fades(), was);
      await page.locator(row(4)).tap();
      await page.waitForFunction(() => !document.querySelector("[data-dt-frame]"));
      await back(page);
      await page.waitForSelector("[data-returned]");
      // Its fill, a frame at a time, until well after it has gone.
      const seen = await page.evaluate(async () => {
        const cell = document.querySelector("[data-returned] > :first-child");
        const out = [];
        const until = performance.now() + 1600;
        while (performance.now() < until) {
          await new Promise(requestAnimationFrame);
          const now = getComputedStyle(cell, "::before").backgroundColor;
          if (out.at(-1) !== now) out.push(now);
        }
        return { out, left: document.querySelectorAll("[data-returned]").length };
      });
      assert.equal(seen.out.length, 2, `the fill, then none: ${seen.out}`);
      assert.deepEqual([seen.out[1], seen.left], ["rgba(0, 0, 0, 0)", 0]);
      await done();
    },
  );

  test(
    `${name}: a place past the table's end is given up there, and the table is not pulled back to it`,
    opts,
    async () => {
      const { page, done } = await open(browser);
      await lefts(page);
      await page.evaluate(() => {
        const { railsList, ...rest } = history.state;
        const left = Object.fromEntries(Object.keys(railsList.left).map((k) => [k, 9999]));
        history.replaceState({ ...rest, railsList: { left } }, "");
        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      });
      const end = await page.evaluate(() => {
        const f = document.querySelector("[data-dt-frame]");
        return [Math.round(f.scrollLeft), f.scrollWidth - f.clientWidth];
      });
      assert.ok(end[1] > 160 && Math.abs(end[0] - end[1]) <= 1, `at its end: ${end}`);
      await page.evaluate(() => {
        document.querySelector("[data-dt-frame]").scrollLeft = 40;
        window.probe.draw();
      });
      assert.equal((await at(page)).left, 40);
      await done();
    },
  );

  test(`${name}: two tables with no name each keep their own place`, opts, async () => {
    const { page, done } = await open(browser);
    await page.evaluate(() => ((window.probe.unnamed = true), window.probe.draw()));
    const places = () =>
      page.evaluate(() => [...document.querySelectorAll("[data-unnamed]")].map((el) => Math.round(el.scrollLeft)));
    for (const [k, x] of [
      ["a", 100],
      ["b", 220],
    ]) {
      await page.evaluate(([k, x]) => (document.querySelector(`[data-unnamed="${k}"]`).scrollLeft = x), [k, x]);
      await page.waitForTimeout(400);
    }
    assert.deepEqual(await places(), [100, 220]);
    await page.evaluate(() => window.probe.open("/elsewhere"));
    await back(page);
    await page.waitForTimeout(300);
    assert.deepEqual(await places(), [100, 220]);
    await done();
  });

  test(`${name}: a page the browser kept whole fills the row too`, opts, async () => {
    const { page, done } = await open(browser);
    const href = await page.locator(`${row(4)} [data-row-link]`).getAttribute("href");
    await page.evaluate((h) => {
      history.replaceState({ ...history.state, railsList: { row: h } }, "");
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    }, href);
    await page.waitForSelector("[data-returned]");
    assert.deepEqual((await at(page)).lit, [href]);
    await done();
  });
}
