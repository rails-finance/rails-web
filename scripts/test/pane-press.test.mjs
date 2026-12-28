// A row a press, a step or a link brings to the line keeps the pane until the
// reader scrolls, however late the page above it is laid out
// (components/shared/pane-scroll.tsx). In Chromium, with its scroll anchoring
// and without, and in WebKit, which has none; each is skipped where it cannot
// start (REQUIRE_BROWSER=1 makes that a failure).
// Run: npm test
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

// Playwright's log of each browser goes to a file (DEBUG_FILE), read only when a browser closes
// under a test: its last lines say how the browser's process exited. A DEBUG of the caller's own wins.
const logDir = mkdtempSync(path.join(os.tmpdir(), "pane-press-"));
const browserLog = path.join(logDir, "browsers.log");
if (!process.env.DEBUG) Object.assign(process.env, { DEBUG: "pw:browser", DEBUG_FILE: browserLog });
/** The log's lines for the first browser of `engine`. */
function logOf(engine) {
  if (!existsSync(browserLog)) return "(no log: DEBUG was set by the caller, so it went to stderr)";
  const lines = readFileSync(browserLog, "utf8").split("\n");
  const launches = lines.flatMap((l, i) =>
    l.includes("<launching>") && l.includes(engine === "chromium" ? "chrom" : engine) ? [lines[i + 1]] : [],
  );
  const pid = launches[0]?.match(/pid=(\d+)/)?.[1];
  return lines.filter((l) => pid && l.includes(`pid=${pid}`) && !l.includes("CVDisplayLink")).join("\n");
}
const [chromium, webkit, js] = await Promise.all([launch(), launch("webkit"), bundle("pane-press.dom.tsx")]);
const first = { chromium, webkit };
const live = { ...first };
after(async () => {
  await Promise.all(Object.values(live).map((b) => b?.close()));
  rmSync(logDir, { recursive: true, force: true });
});

// A browser that closes under a test is relaunched once, and the tests it took down run again on the
// new one, each saying so. A failed assertion is never run again, nor a test whose browser is still
// open, nor one the relaunched browser fails.
const relaunch = {};
const closedUnder = (e, browser) =>
  !browser.isConnected() && /Target page, context or browser has been closed/.test(e?.message ?? "");
const held = (name, fn) => async (t) => {
  const used = live[name];
  try {
    return await fn(t);
  } catch (e) {
    if (used !== first[name] || !closedUnder(e, used)) throw e;
    relaunch[name] ??= (() => {
      t.diagnostic(`${name} closed under this test. Playwright's log of it:`);
      for (const line of logOf(name).split("\n")) t.diagnostic(line);
      return launch(name).then((b) => (live[name] = b));
    })();
    if (!(await relaunch[name])) throw e;
    t.diagnostic(`${name} closed under this test, and it ran again on ${name} relaunched`);
    return await fn(t);
  }
};

const LINE = 172;
const CSS = `body{margin:0}
[data-pane-strip]{position:sticky;top:0;height:100px;z-index:2}
[data-event-pane]{position:fixed;right:0;top:120px;width:300px;height:300px;z-index:3}
[data-pane-list]{padding-bottom:var(--pane-tail,0px)}
[data-pane-list]::before{content:"";display:block;height:72px}
.pane-row{height:90px}
[data-pane-snap]{scroll-snap-type:y proximity}
[data-pane-snap] .pane-row{scroll-snap-align:start;scroll-margin-top:${LINE}px}`;

async function openIn(browser, { anchoring = true, reduced = false, hasTouch = false } = {}) {
  const css = CSS + (anchoring ? "" : "\n*{overflow-anchor:none}");
  const { page } = await openPage(browser, { html: shell(css), js, hasTouch });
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
/** The page still, and the pane on the row at the line. */
const rest = async (page) => {
  let was = -1;
  let same = 0;
  for (let i = 0; i < 80 && same < 3; i++) {
    await page.waitForTimeout(100);
    const [y, on] = await page.evaluate(() => {
      const { at, card } = window.t.at();
      return [window.scrollY, card === (at ?? null)];
    });
    same = y === was && on ? same + 1 : 0;
    was = y;
  }
};
/** Presses a row and runs `then` with the scroll to it under way. */
const midScroll = (page, id, then, arg) =>
  page.evaluate(
    async ([id, then, arg, line]) => {
      const from = window.scrollY;
      window.t.press(id);
      const end = performance.now() + 2000;
      while (window.scrollY === from && performance.now() < end) await new Promise(requestAnimationFrame);
      const { top } = document.querySelector(`[data-event-id="${id}"]`).getBoundingClientRect();
      if (Math.abs(top - line) < 5) throw new Error("the scroll was over before the page could change");
      new Function("arg", then)(arg);
    },
    [id, then, arg, LINE],
  );
/** The list draws its later rows while the page is idle, in WebKit after half a
 *  second, and a press on a row not drawn yet does nothing. */
const drawn = (page, id) => page.waitForSelector(`[data-event-id="${id}"]`, { state: "attached" });
/** Presses e20 on the page `make` opens and, once the page is moving, has the
 *  reader scroll (`act`). Answers the page and where it stood when their first
 *  `type` event reached it. A scroll by then within `LEFT` of its end cannot
 *  show who won, so it is tried again on a new page. */
const LEFT = 1000;
async function interrupt(make, type, act) {
  const late = [];
  while (late.length < 6) {
    const page = await make();
    await drawn(page, "e20");
    await page.evaluate(
      ([type, line]) => {
        const met = () => {
          const { top } = document.querySelector('[data-event-id="e20"]').getBoundingClientRect();
          window.met = { y: window.scrollY, left: Math.round(top - line) };
        };
        window.addEventListener(type, met, { capture: true, once: true, passive: true });
        window.from = window.scrollY;
        window.t.press("e20");
      },
      [type, LINE],
    );
    await page.waitForFunction(() => window.scrollY > window.from);
    await act(page);
    const met = await (await page.waitForFunction(() => window.met)).jsonValue();
    if (met.left >= LEFT) return { page, from: met.y };
    late.push(met.left);
    await page.context().close();
  }
  throw new Error(`the scroll was over or nearly so at each ${type}: ${late.join(", ")} px left`);
}
async function holds(page, id) {
  await rest(page);
  const { at, card, top } = await read(page);
  assert.deepEqual({ at, card, top }, { at: id, card: id, top: LINE });
}

for (const [name, browser] of Object.entries(first)) {
  const opts = { skip: browser ? false : `${name} did not start` };
  const open = (o) => openIn(live[name], o);
  // How far the page can go after the reader's scroll has stopped the pane's.
  // WebKit draws one more frame of the scroll it breaks off, some 300px early on.
  const slack = name === "webkit" ? 500 : 200;
  const it = (title, o, fn) => test(title, o, held(name, fn));
  describe(`a row at the line, ${name}`, { concurrency: name === "webkit" ? 1 : 4 }, () => {
    for (const anchoring of name === "chromium" ? [true, false] : [false]) {
      const where = anchoring ? "with scroll anchoring" : "without scroll anchoring";
      it(`the page grows and shrinks while the scroll to a pressed row runs, ${where}`, opts, async () => {
        for (const px of [560, 80]) {
          const page = await open({ anchoring });
          await midScroll(page, "e6", "window.t.above(arg)", px);
          await holds(page, "e6");
          await page.context().close();
        }
      });
      it(`the page grows after the pressed row has come to the line, ${where}`, opts, async () => {
        const page = await open({ anchoring });
        await press(page, "e6");
        await holds(page, "e6");
        for (const px of [560, 200, 900]) {
          await above(page, px);
          await holds(page, "e6");
        }
        await page.context().close();
      });
    }

    it("a stepped, an oldest and a landed row are held the same way", opts, async () => {
      const page = await open({ anchoring: false });
      await page.evaluate(() => window.t.land("e9"));
      await above(page, 500);
      await holds(page, "e9");
      await page.evaluate(() => window.t.step(-1));
      await page.waitForTimeout(40);
      await above(page, 700);
      await holds(page, "e10");
      assert.deepEqual(await page.evaluate(() => window.t.ends()), [false, false]);
      await page.evaluate(() => window.t.step("oldest"));
      await page.waitForTimeout(40);
      await above(page, 300);
      await holds(page, "e23");
      // The scrubber's step back dims there.
      assert.deepEqual(await page.evaluate(() => window.t.ends()), [true, false]);
      await page.context().close();
    });

    it("with reduced motion the row is at the line at once, and held", opts, async () => {
      const page = await open({ anchoring: false, reduced: true });
      await press(page, "e6");
      await above(page, 700);
      await holds(page, "e6");
      await page.context().close();
    });

    it("the reader's scroll takes over: a wheel, a key, and one no event tells of", opts, async () => {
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
        await page.context().close();
      }
    });

    it("a wheel during the scroll lets the row go", opts, async () => {
      const page = await open({ anchoring: false });
      await midScroll(
        page,
        "e8",
        'document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true })); window.t.above(560)',
      );
      await rest(page);
      assert.notEqual((await read(page)).at, "e8");
      await page.context().close();
    });

    it("the row before the place still ducks, and only the reader's scroll snaps", opts, async () => {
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
      await page.context().close();
    });

    it("a filter that keeps the pressed row keeps it at the line; one that hides it lets it go", opts, async () => {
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
      await page.context().close();
    });

    it("a wheel during the scroll wins at once, over the list and over the pane", opts, async () => {
      for (const at of [
        [100, 400],
        [1200, 300],
      ]) {
        const make = async () => {
          const page = await open({ anchoring: false });
          await page.mouse.move(...at);
          return page;
        };
        const { page, from } = await interrupt(make, "wheel", async (page) => {
          for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -60);
        });
        await above(page, 560);
        await rest(page);
        const got = await read(page);
        const y = await page.evaluate(() => window.scrollY);
        assert.ok(y <= from + slack, `from ${from} to ${y}`);
        assert.notEqual(got.at, "e20");
        assert.equal(got.card, got.at);
        await page.context().close();
      }
    });

    it("a touch that scrolls during the scroll wins at once", opts, async () => {
      const make = () => open({ anchoring: false, hasTouch: true });
      const { page, from } = await interrupt(make, "touchmove", async (page) => {
        if (name === "chromium") {
          const cdp = await page.context().newCDPSession(page);
          const touch = (type, y) =>
            cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y == null ? [] : [{ x: 100, y }] });
          await touch("touchStart", 300);
          for (const y of [330, 360, 400, 440]) await touch("touchMove", y);
          await touch("touchEnd");
        } else {
          // Playwright drags no finger in WebKit: the events alone.
          await page.evaluate(() => {
            for (const type of ["touchstart", "touchmove", "touchend"])
              document.querySelector("[data-pane-list]").dispatchEvent(new Event(type, { bubbles: true }));
          });
        }
      });
      await above(page, 560);
      await rest(page);
      const y = await page.evaluate(() => window.scrollY);
      assert.ok(y <= from + slack, `from ${from} to ${y}`);
      assert.notEqual((await read(page)).at, "e20");
      await page.context().close();
    });

    it("a pressed row that a filter or a closing group removes mid-scroll is not scrolled to", opts, async () => {
      const page = await open({ anchoring: false });
      await midScroll(page, "e6", "window.t.only(arg)", ["e0", "e1", "e2", "e3", "e4", "e5", "e8", "e9", "e10"]);
      await rest(page);
      let got = await read(page);
      assert.ok(got.at && got.at === got.card && got.at !== "e6");
      const y = await page.evaluate(() => window.scrollY);
      await page.waitForTimeout(400);
      assert.equal(await page.evaluate(() => window.scrollY), y);
      await page.context().close();

      const group = await open({ anchoring: false });
      await press(group, "e6");
      await holds(group, "e6");
      await group.evaluate(() => window.t.close("e4", ["e5", "e6", "e7"]));
      await holds(group, "e4");
      await group.context().close();
    });

    it("typing in a field keeps the row", opts, async () => {
      const page = await open({ anchoring: false });
      await press(page, "e6");
      await holds(page, "e6");
      await page.evaluate(() => document.querySelector("input").focus({ preventScroll: true }));
      for (const key of ["a", "Space", "ArrowLeft", "ArrowUp"]) await page.keyboard.press(key);
      await above(page, 560);
      await holds(page, "e6");
      await page.context().close();
    });

    it("a list that goes during the scroll leaves nothing written and no frame waiting", opts, async () => {
      for (const go of ["unmount", "only"]) {
        const page = await open({ anchoring: false });
        await drawn(page, "e20");
        const waiting = await page.evaluate(async (go) => {
          const frames = new Map();
          let n = 1e6;
          const cancel = window.cancelAnimationFrame.bind(window);
          window.requestAnimationFrame = (fn) => (frames.set(++n, fn), n);
          window.cancelAnimationFrame = (id) => void (frames.delete(id) || cancel(id));
          window.t.press("e20");
          // Past the wait that asks whether the scroll has ended.
          for (let i = 0; i < 40 && frames.size === 0; i++) await new Promise((r) => setTimeout(r, 50));
          const before = frames.size;
          window.t[go]([]);
          const after = frames.size;
          for (const fn of frames.values()) fn(performance.now());
          return [before > 0, after];
        }, go);
        assert.deepEqual(waiting, [true, 0], go);
        assert.deepEqual(await page.evaluate(() => window.t.written()), { marks: 0, at: null, card: null }, go);
        await page.context().close();
      }
    });

    it("the strip moves the place after a press, and during its scroll", opts, async () => {
      for (const during of [true, false]) {
        const page = await open({ anchoring: false });
        if (during) await midScroll(page, "e10", 'window.t.seek("e3")');
        else {
          await press(page, "e10");
          await holds(page, "e10");
          await page.evaluate(() => window.t.seek("e3"));
        }
        await holds(page, "e3");
        // What is laid out later does not bring the pressed row back.
        await above(page, 340);
        await rest(page);
        assert.notEqual((await read(page)).at, "e10");
        await page.context().close();
      }
    });
  });
}
