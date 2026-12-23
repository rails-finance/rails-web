// A row a press, a step or a link brings to the line keeps the pane until the
// reader scrolls, however late the page above it is laid out
// (components/shared/pane-scroll.tsx). In Chromium, with its scroll anchoring
// and without, as in a browser that has none; skipped where it cannot start
// (REQUIRE_BROWSER=1 makes that a failure).
// Run: npm test
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("pane-press.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
after(() => browser?.close());

const LINE = 172;
const CSS = `body{margin:0}
[data-pane-strip]{position:sticky;top:0;height:100px;z-index:2}
[data-event-pane]{position:fixed;right:0;top:120px;width:300px;height:300px;z-index:3}
[data-pane-list]{padding-bottom:var(--pane-tail,0px)}
[data-pane-list]::before{content:"";display:block;height:72px}
.pane-row{height:90px}
[data-pane-snap]{scroll-snap-type:y proximity}
[data-pane-snap] .pane-row{scroll-snap-align:start;scroll-margin-top:${LINE}px}`;

async function open({ anchoring = true, reduced = false } = {}) {
  const css = CSS + (anchoring ? "" : "\n*{overflow-anchor:none}");
  const { page } = await openPage(browser, { html: shell(css), js });
  if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => window.t.mount());
  await page.waitForTimeout(100);
  return page;
}
const above = (page, px) => page.evaluate((px) => window.t.above(px), px);
const press = (page, id) => page.evaluate((id) => window.t.press(id), id);
const read = (page) =>
  page.evaluate(() => {
    const { at, card, above, snap } = window.t.at();
    const top = document.querySelector(`[data-event-id="${at}"]`)?.getBoundingClientRect().top;
    return { at, card, above, snap, top: Math.round(top) };
  });
const rest = async (page) => {
  let was = -1;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(250);
    const y = await page.evaluate(() => window.scrollY);
    if (y === was) return;
    was = y;
  }
};
async function holds(page, id) {
  await rest(page);
  const { at, card, top } = await read(page);
  assert.deepEqual({ at, card, top }, { at: id, card: id, top: LINE });
}

describe("a row at the line", { concurrency: 4 }, () => {
  for (const anchoring of [true, false]) {
    const where = anchoring ? "with scroll anchoring" : "without scroll anchoring";
    test(`the page grows and shrinks while the scroll to a pressed row runs, ${where}`, opts, async () => {
      for (const px of [560, 80]) {
        const page = await open({ anchoring });
        await press(page, "e6");
        await page.waitForTimeout(60);
        assert.notEqual((await read(page)).top, LINE, "the scroll is still running");
        await above(page, px);
        await holds(page, "e6");
        await page.close();
      }
    });
    test(`the page grows after the pressed row has come to the line, ${where}`, opts, async () => {
      const page = await open({ anchoring });
      await press(page, "e6");
      await holds(page, "e6");
      for (const px of [560, 200, 900]) {
        await above(page, px);
        await holds(page, "e6");
      }
      await page.close();
    });
  }

  test("a stepped, an oldest and a landed row are held the same way", opts, async () => {
    const page = await open({ anchoring: false });
    await page.evaluate(() => window.t.land("e9"));
    await above(page, 500);
    await holds(page, "e9");
    await page.evaluate(() => window.t.step(-1));
    await page.waitForTimeout(40);
    await above(page, 700);
    await holds(page, "e10");
    await page.evaluate(() => window.t.step("oldest"));
    await page.waitForTimeout(40);
    await above(page, 300);
    await holds(page, "e23");
    await page.close();
  });

  test("with reduced motion the row is at the line at once, and held", opts, async () => {
    const page = await open({ anchoring: false, reduced: true });
    await press(page, "e6");
    await above(page, 700);
    await holds(page, "e6");
    await page.close();
  });

  test("the reader's scroll takes over: a wheel, a key, and one no event tells of", opts, async () => {
    const moves = {
      wheel: async (page) => {
        await page.mouse.move(100, 400);
        await page.mouse.wheel(0, -200);
      },
      key: (page) => page.keyboard.press("PageUp"),
      scrollbar: (page) => page.evaluate(() => window.scrollBy({ top: -200, behavior: "instant" })),
    };
    for (const [name, move] of Object.entries(moves)) {
      const page = await open({ anchoring: false });
      await press(page, "e8");
      await holds(page, "e8");
      await move(page);
      await rest(page);
      const got = await read(page);
      assert.notEqual(got.at, "e8", name);
      assert.equal(got.card, got.at, name);
      // What is laid out later does not bring the pressed row back.
      await above(page, 340);
      await rest(page);
      assert.notEqual((await read(page)).at, "e8", name);
      await page.close();
    }
  });

  test("a wheel during the scroll lets the row go", opts, async () => {
    const page = await open({ anchoring: false });
    await press(page, "e8");
    await page.waitForTimeout(40);
    await page.evaluate(() => document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: -50 })));
    await above(page, 560);
    await rest(page);
    assert.notEqual((await read(page)).at, "e8");
    await page.close();
  });

  test("the row before the place still ducks, and only the reader's scroll snaps", opts, async () => {
    const page = await open();
    await press(page, "e6");
    await holds(page, "e6");
    let got = await read(page);
    assert.deepEqual(got.above, ["e5"]);
    assert.equal(got.snap, false);
    await page.mouse.move(100, 400);
    await page.mouse.wheel(0, 70);
    await rest(page);
    got = await read(page);
    assert.equal(got.snap, true);
    assert.deepEqual([got.at, got.above, got.top], ["e7", ["e6"], LINE]);
    await page.close();
  });

  test("a filter that keeps the pressed row keeps it at the line; one that hides it lets it go", opts, async () => {
    const page = await open({ anchoring: false });
    await press(page, "e6");
    await holds(page, "e6");
    await page.evaluate(() => window.t.only(["e1", "e3", "e6", "e8", "e9"]));
    await holds(page, "e6");
    await page.evaluate(() => window.t.only(["e1", "e3", "e8", "e9"]));
    await rest(page);
    const y = await page.evaluate(() => window.scrollY);
    assert.notEqual((await read(page)).at, "e6");
    await page.evaluate(() => window.t.only(null));
    await rest(page);
    assert.ok(y > 0 && (await read(page)).at != null);
    await page.close();
  });
});
