// The line that says why a list's filter has no answer yet
// (components/shared/list-wait.tsx) has room of its own: it meets no control
// and no card, and the rows move once, as the wait begins. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, stylesheet } from "./dom-harness.mjs";

const [browser, webkit, js, css] = await Promise.all([
  launch(),
  launch("webkit"),
  bundle("list-wait.dom.tsx"),
  stylesheet(["../components", "../lib"]),
]);
test.after(() => Promise.all([browser?.close(), webkit?.close()]));
const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
const SLOW = { why: "slow" };
const BUSY = () => ({ why: "busy", until: Date.now() + 60_000 });
const QUEUED = { why: "queued", own: true };

async function open(on, { width, pane, notice = false }) {
  const { page, ctx } = await openPage(on, { html, js, viewport: { width, height: 900 } });
  await page.evaluate(([p, n]) => window.t.mount(p, n), [pane, notice]);
  await page.waitForSelector("[data-event-id]");
  await page.waitForTimeout(300);
  await page.evaluate(() => window.t.filter("borrow"));
  await page.waitForTimeout(700);
  return { page, ctx };
}
/** Each control and card the line's box meets, and each control over which it
 *  is the thing pressed. */
const met = (page) =>
  page.evaluate(() => {
    const line = document.querySelector("[data-wait-room]");
    const box = line.getBoundingClientRect();
    const others = [
      ...document.querySelectorAll("button, a, input, #notice, [data-event-id], [data-spine-list]"),
    ].filter((e) => !line.contains(e) && e.checkVisibility({ visibilityProperty: true }));
    const over = others.filter((e) => {
      const r = e.getBoundingClientRect();
      return (
        r.width && r.height && r.top < box.bottom && r.bottom > box.top && r.left < box.right && r.right > box.left
      );
    });
    const taken = others.filter((e) => {
      const r = e.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return top && line.contains(top);
    });
    return {
      over: over.map((e) => e.outerHTML.slice(0, 80)),
      taken: taken.length,
      controls: others.filter((e) => e.matches("button")).length,
      spills: line.scrollHeight > line.offsetHeight || line.scrollWidth > line.offsetWidth,
    };
  });
const cardTop = (page, id = "e38") =>
  page.evaluate((x) => document.querySelector(`[data-event-id="${x}"]`).getBoundingClientRect().top, id);

for (const pane of [true, false])
  for (const width of [360, 390, 768, 1280])
    test(
      `the wait's line meets nothing at ${width}, ${pane ? "beside a pane" : "with no pane"}`,
      { skip: !browser },
      async () => {
        for (const notice of [false, true]) {
          const { page, ctx } = await open(browser, { width, pane, notice });
          const was = await cardTop(page);
          await page.evaluate((w) => window.t.wait(w), SLOW);
          const moved = await cardTop(page);
          assert.ok(moved > was, "the rows make room");
          for (const [wait, wide] of [
            [SLOW, 0],
            [BUSY(), 0],
            [QUEUED, 0],
            // Three lines and more.
            [QUEUED, 150],
          ]) {
            await page.evaluate(
              ([w, px]) => {
                window.t.wait(w);
                document.querySelector("[data-wait-room]").style.width = px ? `${px}px` : "";
              },
              [wait, wide],
            );
            const at = await met(page);
            assert.deepEqual([at.over, at.taken, at.spills], [[], 0, false], `${wait.why} ${wide} ${notice}`);
            assert.ok(at.controls > 0);
            if (!wide) assert.equal(await cardTop(page), moved, `${wait.why}: the rows stand`);
          }
          await page.evaluate((w) => {
            document.querySelector("[data-wait-room]").style.width = "";
            window.t.wait(w);
          }, SLOW);
          await page.locator("[data-timeline-wait] button").click();
          assert.equal(await page.evaluate(() => window.t.presses()), 1);
          // The answer lands: the room stays until the filter changes.
          await page.evaluate(() => window.t.wait(null));
          assert.equal(await cardTop(page), moved);
          assert.equal(await page.locator("[data-timeline-wait] button").count(), 0);
          await page.evaluate(() => window.t.filter("borrow"));
          assert.equal(await page.locator("[data-wait-room]").count(), 0);
          await ctx.close();
        }
      },
    );

for (const [name, on] of [
  ["Chromium", browser],
  ["WebKit", webkit],
])
  for (const pane of [true, false])
    test(
      `${name}: a reader who scrolled keeps their rows as the wait begins, ${pane ? "beside a pane" : "with no pane"}`,
      { skip: !on },
      async () => {
        for (const by of [60, 900]) {
          const { page, ctx } = await open(on, { width: 390, pane });
          await page.mouse.move(200, 600);
          await page.mouse.wheel(0, by);
          await page.waitForTimeout(500);
          const id = await page.evaluate(
            () =>
              [...document.querySelectorAll("[data-event-id]")].find((e) => e.getBoundingClientRect().top > 300).dataset
                .eventId,
          );
          const was = await cardTop(page, id);
          await page.evaluate((w) => window.t.wait(w), SLOW);
          await page.waitForTimeout(400);
          assert.ok(Math.abs((await cardTop(page, id)) - was) <= 1, `${by}: ${was} to ${await cardTop(page, id)}`);
          await page.evaluate(() => window.t.wait(null));
          await page.waitForTimeout(400);
          assert.ok(Math.abs((await cardTop(page, id)) - was) <= 1, `${by}: after`);
          await ctx.close();
        }
      },
    );

const listTop = (page) => page.evaluate(() => document.querySelector("[data-spine-list]").getBoundingClientRect().top);

for (const width of [360, 390, 768, 1280])
  for (const [end, notice, tooLong] of [
    ["failed", "[data-pinned-read-failed]", false],
    [null, "[data-event-not-found]", false],
    // The longest notice.
    [null, "[data-event-not-found]", true],
  ])
    test(
      `an event's wait ends on its notice in the same room at ${width}: ${end ?? "not found"}${tooLong ? ", too long a history" : ""}`,
      { skip: !browser },
      async () => {
        const { page, ctx } = await openPage(browser, {
          html,
          js,
          viewport: { width, height: 900 },
          hasTouch: width < 600,
        });
        await page.evaluate((long) => window.t.mount(false, false, long), tooLong);
        await page.waitForTimeout(300);
        const was = await listTop(page);
        await page.evaluate((id) => window.t.land(id), `0x${"ab".repeat(32)}`);
        await page.waitForTimeout(100);
        await page.evaluate((w) => window.t.eventWait(w), SLOW);
        const moved = await listTop(page);
        assert.ok(moved > was);
        const first = await met(page);
        assert.deepEqual([first.over, first.taken, first.spills], [[], 0, false]);
        await page.evaluate((e) => {
          window.t.eventWait(null);
          window.t.endEvent(e);
        }, end);
        await page.waitForSelector(notice);
        assert.equal(await listTop(page), moved);
        const last = await met(page);
        assert.deepEqual([last.over, last.taken, last.spills], [[], 0, false]);
        // A filter's wait under the notice, which stands.
        await page.evaluate(() => window.t.filter("borrow"));
        await page.evaluate((w) => window.t.wait(w), SLOW);
        const under = await listTop(page);
        assert.ok(await page.locator(notice).isVisible());
        assert.ok(await page.locator("[data-timeline-wait] [data-read-wait]").isVisible());
        await page.evaluate(() => window.t.wait(null));
        assert.ok(await page.locator(notice).isVisible());
        assert.equal(await listTop(page), under);
        await ctx.close();
        if (tooLong) return;
        // The event's wait ends while a filter's goes on.
        const both = await open(browser, { width, pane: false });
        await both.page.evaluate((id) => window.t.land(id), `0x${"ab".repeat(32)}`);
        await both.page.waitForTimeout(100);
        await both.page.evaluate((w) => {
          window.t.eventWait(w);
          window.t.wait(w);
        }, SLOW);
        const at = await listTop(both.page);
        await both.page.evaluate((e) => {
          window.t.eventWait(null);
          window.t.endEvent(e);
        }, end);
        await both.page.waitForSelector(notice);
        assert.equal(await listTop(both.page), at);
        await both.page.evaluate(() => window.t.wait(null));
        assert.equal(await listTop(both.page), at);
        await both.ctx.close();
      },
    );

for (const [name, on] of [
  ["Chromium", browser],
  ["WebKit", webkit],
])
  test(`${name}: a filter's room goes with it, and a reader who scrolled keeps their rows`, { skip: !on }, async () => {
    const { page, ctx } = await open(on, { width: 390, pane: false });
    await page.evaluate((w) => window.t.wait(w), SLOW);
    await page.evaluate(() => window.t.wait(null));
    await page.mouse.move(200, 600);
    await page.mouse.wheel(0, 60);
    await page.waitForTimeout(500);
    const was = await listTop(page);
    await page.evaluate(() => window.t.filter("supply"));
    await page.waitForTimeout(400);
    assert.equal(await page.locator("[data-wait-room]").count(), 0);
    assert.ok(Math.abs((await listTop(page)) - was) <= 1, `${was} to ${await listTop(page)}`);
    // The first filter again, with nothing waited for.
    await page.evaluate(() => window.t.filter("supply"));
    await page.waitForTimeout(100);
    assert.equal(await page.locator("[data-wait-room]").count(), 0);
    await ctx.close();
  });

for (const width of [390, 1280])
  for (const eventPage of [false, true])
    test(
      `an event's own page keeps the wait's room once the event lands at ${width}${eventPage ? ", in page mode" : ""}`,
      { skip: !browser },
      async () => {
        const { page, ctx } = await openPage(browser, { html, js, viewport: { width, height: 900 } });
        await page.evaluate((mode) => window.t.mountPinned(mode), eventPage);
        await page.waitForTimeout(300);
        assert.equal(await page.locator("[data-wait-room]").count(), 0);
        await page.evaluate((w) => window.t.eventWait(w), SLOW);
        const under = () =>
          page.evaluate(() => {
            const room = document.querySelector("[data-wait-room]");
            return [
              room.nextElementSibling.getBoundingClientRect().top,
              room.nextElementSibling.getBoundingClientRect().top - room.getBoundingClientRect().bottom,
            ];
          });
        const [top, gap] = await under();
        assert.equal(gap, 12);
        assert.equal(await page.locator("[data-timeline-wait]").count(), 1);
        await page.evaluate(() => {
          window.t.eventWait(null);
          window.t.landPinned();
        });
        await page.waitForSelector('[data-event-id="e20"]');
        assert.equal(await page.locator("[data-timeline-wait]").count(), 0);
        assert.equal((await under())[0], top);
        assert.ok(Math.abs((await cardTop(page, "e20")) - top) < 1);
        await ctx.close();
      },
    );

test("typing, and a wheel over a scroller of its own, are no scroll of the page", { skip: !browser }, async () => {
  const { page, ctx } = await open(browser, { width: 390, pane: false });
  await page.evaluate(() => {
    const own = Object.assign(document.createElement("div"), { id: "own", innerHTML: "<p style='height:2000px'>x" });
    own.style.cssText = "height:100px;overflow-y:auto;overscroll-behavior:contain";
    document.body.prepend(own, Object.assign(document.createElement("input"), { id: "typed" }));
  });
  await page.locator("#typed").focus();
  await page.keyboard.type("a b");
  await page.evaluate(() => window.scrollTo(0, 40));
  await page.waitForTimeout(200);
  let was = await listTop(page);
  await page.evaluate((w) => window.t.wait(w), SLOW);
  assert.ok((await listTop(page)) > was + 10, "after typing the rows make room");
  await page.evaluate(() => {
    window.t.wait(null);
    window.t.filter("supply");
  });
  await page.locator("#own").hover();
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.scrollTo(0, 60));
  await page.waitForTimeout(200);
  was = await listTop(page);
  await page.evaluate((w) => window.t.wait(w), SLOW);
  assert.ok((await listTop(page)) > was + 10, "after the wheel the rows make room");
  // The page scrolling by itself soon after the same wheel.
  await page.evaluate(() => {
    window.t.wait(null);
    window.t.filter("borrow");
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator("#own").hover();
  const held = await page.evaluate(() => document.querySelector("#own").scrollTop);
  await page.mouse.wheel(0, 100);
  await page.waitForFunction((top) => document.querySelector("#own").scrollTop > top, held);
  await page.evaluate(() => window.scrollTo(0, 80));
  await page.waitForTimeout(100);
  was = await listTop(page);
  await page.evaluate((w) => window.t.wait(w), SLOW);
  assert.ok((await listTop(page)) > was + 10, "a wheel inside the scroller reaches for no page scroll");
  // The keyboard's own scroll.
  await page.evaluate(() => {
    window.t.wait(null);
    window.t.filter("supply");
    document.querySelector("button").focus({ preventScroll: true });
  });
  await page.keyboard.press("PageDown");
  await page.waitForTimeout(500);
  was = await listTop(page);
  await page.evaluate((w) => window.t.wait(w), SLOW);
  assert.ok(Math.abs((await listTop(page)) - was) <= 1, "after PageDown they stand");
  await ctx.close();
});

test("a page opened part-way down its rows keeps them as the first wait begins", { skip: !browser }, async () => {
  const { page, ctx } = await openPage(browser, { html, js, viewport: { width: 390, height: 900 } });
  await page.evaluate(() => window.t.mount(false, false));
  await page.waitForSelector("[data-event-id]");
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(300);
  const was = await listTop(page);
  assert.ok(was < 0);
  await page.evaluate((id) => window.t.land(id), `0x${"ab".repeat(32)}`);
  await page.waitForTimeout(100);
  const landed = await listTop(page);
  await page.evaluate((w) => window.t.eventWait(w), SLOW);
  assert.ok(Math.abs((await listTop(page)) - landed) <= 1);
  await ctx.close();
});

test("a filter that comes back before any press leaves the page as it opened", { skip: !browser }, async () => {
  for (const press of [false, true]) {
    const { page, ctx } = await openPage(browser, { html, js, viewport: { width: 390, height: 900 } });
    await page.evaluate(() => window.t.mount(false, false));
    await page.waitForSelector("[data-event-id]");
    // The browser's own hold on what is in view, off: WebKit has none.
    await page.addStyleTag({ content: "* { overflow-anchor: none; }" });
    if (press) await page.keyboard.press("Shift");
    await page.evaluate(() => window.t.filter("borrow"));
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(300);
    const was = await listTop(page);
    assert.ok(was < 0);
    await page.evaluate((w) => window.t.wait(w), SLOW);
    const moved = (await listTop(page)) - was;
    if (press) assert.ok(moved > 10, "a filter the reader chose makes room");
    else assert.ok(Math.abs(moved) <= 1, `the rows stand, moved ${moved}`);
    await ctx.close();
  }
});
