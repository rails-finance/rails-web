// reachRow and readBack (scripts/verify/lib/reach-row.mjs) in a real browser, on a small
// page that stands in for a timeline: a gap that reads forty rows a press and
// a closed group. Nothing leaves the page.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { reachRow, readBack } from "../verify/lib/reach-row.mjs";

/** Rows 61 to 100, a group of 11 to 15 inside the first forty, the rest under
 *  a gap; `fails` answers every read with a failure. */
const PAGE = (fails) => `<div data-timeline-rows-drawn="1" data-timeline-rows-loaded="1"></div><div id="list"></div>
<script>
  let lo = 61;
  window.reads = 0;
  const row = (n) => '<div data-event-id="e' + n + '"></div>';
  const draw = (failed) => {
    let html = "";
    for (let n = 100; n >= lo; n--) {
      if (n > 15 || n < 11) html += row(n);
      if (n === 15)
        html += '<div data-group-frame="closed"><button data-group-pill="closed" data-group-lo="11" data-group-hi="15" onclick="openIt(this)">5</button></div>';
    }
    if (lo > 1)
      html += '<div data-timeline-gap="1-' + (lo - 1) + '" data-timeline-gap-status="' + (failed ? "failed" : "idle") + '"><button data-timeline-gap-read onclick="read()">Load more</button></div>';
    list.innerHTML = html;
  };
  const read = () => setTimeout(() => { reads++; ${fails ? "draw(true)" : "lo = Math.max(1, lo - 40); draw()"}; }, 20);
  const openIt = (pill) => {
    const frame = pill.parentElement;
    frame.setAttribute("data-group-frame", "open");
    frame.innerHTML = '<div data-group-members="5" data-group-members-drawn="5">' + [15, 14, 13, 12, 11].map(row).join("") + "</div>";
  };
  draw();
</script>`;

test("an older row is read into the list, a grouped one out of its group, and a failed read is told", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const open = async (fails) => {
    const page = await browser.newPage();
    await page.setContent(PAGE(fails));
    return page;
  };
  const page = await open(false);
  assert.equal(await reachRow(page, "e80", 80), true);
  assert.equal(await page.evaluate(() => reads), 0, "a row in the list reads nothing");
  assert.equal(await reachRow(page, "e30", 30), true);
  assert.equal(await page.evaluate(() => reads), 1, "it stops at the read that holds the row");
  assert.equal(await reachRow(page, "e13", 13), true);
  assert.equal(await page.locator('[data-group-frame="open"]').count(), 1);
  assert.equal(await reachRow(page, "e999", 999), false);
  assert.equal(await reachRow(await open(true), "e30", 30), false);
});

/** The page, but for a gap that goes as soon as it has been looked at once: the
 *  page's read lands then, and brings `rows` in. */
const goneOnceSeen = (page, rows) => {
  let gone = false;
  const land = async (seen) => {
    if (!seen || gone) return;
    gone = true;
    await page.evaluate((rows) => {
      document.querySelector("[data-timeline-gap]").remove();
      for (const n of rows) list.insertAdjacentHTML("beforeend", row(n));
    }, rows);
  };
  const after = (target, name, seen) =>
    new Proxy(target, {
      get(t, key) {
        const own = t[key];
        if (typeof own !== "function") return own;
        return async (...args) => {
          const got = await own.apply(t, args);
          if (key === name) await land(seen(got));
          return got;
        };
      },
    });
  return new Proxy(page, {
    get(t, key) {
      if (key === "evaluate") return after(t, "evaluate", (got) => got?.lies).evaluate;
      if (key === "locator")
        return (sel) => {
          const found = t.locator(sel);
          return sel === "[data-timeline-gap]" ? { last: () => after(found.last(), "count", (n) => n > 0) } : found;
        };
      return typeof t[key] === "function" ? t[key].bind(t) : t[key];
    },
  });
};

test("reading back takes a gap that has gone as read, and looks for the row again", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const open = async () => {
    const page = await browser.newPage();
    page.setDefaultTimeout(2000);
    await page.setContent(PAGE(false));
    return page;
  };
  const drawn = (page, n) => async () => (await page.locator(`[data-event-id="e${n}"]`).count()) > 0;

  const plain = await open();
  assert.deepEqual(await readBack(plain, drawn(plain, 30)), { found: true, reads: 1, why: null });

  const there = await open();
  const got = await readBack(goneOnceSeen(there, [30]), drawn(there, 30));
  assert.equal(got.found, true);
  assert.equal(await there.evaluate(() => reads), 0, "a gap that has gone is not pressed");

  const missing = await open();
  const not = await readBack(goneOnceSeen(missing, [30]), drawn(missing, 7));
  assert.equal(not.found, false);
  assert.equal(not.why, "the list holds the whole history");
});
