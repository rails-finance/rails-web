// The overview's info bar is one height before its prices land and after
// (components/shared/latest-prices.tsx), so the timeline under it holds still:
// a bar while they are read, the button once the read has ended without them.
// The button overhangs its line and covers nothing beside it, on a phone's
// wrapped rows too.
// Skipped without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { REPO, bundle, launch, openPage, stylesheet } from "./dom-harness.mjs";

const measure = () => {
  const foot = document.querySelector("[data-first-view-foot]");
  const button = foot.querySelector("button[aria-haspopup]")?.getBoundingClientRect();
  // The block and each price the button's box covers, past a rounding.
  const covered = [...foot.querySelectorAll(".tabular-nums, [data-latest-price]")].filter((el) => {
    const r = el.getBoundingClientRect();
    if (!button || el.closest("button")) return false;
    const across = Math.min(r.right, button.right) - Math.max(r.left, button.left);
    const down = Math.min(r.bottom, button.bottom) - Math.max(r.top, button.top);
    return across > 0.5 && down > 0.5;
  });
  return {
    height: foot.getBoundingClientRect().height,
    below: document.getElementById("below").getBoundingClientRect().top,
    pending: foot.querySelectorAll("[data-first-view-pending]").length,
    button: foot.querySelectorAll("button[aria-haspopup]").length,
    prices: foot.querySelectorAll("[data-latest-price]").length,
    covered: covered.map((el) => el.textContent),
  };
};

test("the info bar keeps its height when the prices land", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(["../components/shared"]), bundle("price-line.dom.tsx")]);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const { page } = await openPage(browser, { html, js, viewport: { width: 390, height: 844 } });
  const states = await page.evaluate(() => window.probe.states);
  for (const width of [280, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const block of [24_000_000, null]) {
      const seen = {};
      for (const s of states) {
        await page.evaluate(([s, b]) => window.probe.render(s, b), [s, block]);
        // The icons are refused here: each shows its name, on two lines, until
        // its letter takes its place.
        await page.waitForFunction(() => !document.querySelector("[data-first-view-foot] img"));
        seen[s] = await page.evaluate(measure);
      }
      const where = `at ${width}px, ${block ? "with" : "without"} a block`;
      const before = seen.pending;
      assert.equal(before.height, 28, `one text line in the bar's padding, ${where}`);
      // A phone's second line of prices is the row wrapping, not the control.
      for (const s of states.filter((s) => width > 390 || !["three", "five"].includes(s))) {
        assert.equal(seen[s].height, before.height, `the bar's height, ${s}, ${where}`);
        assert.equal(seen[s].below, before.below, `what stands under the overview, ${s}, ${where}`);
      }
      for (const s of states) assert.deepEqual(seen[s].covered, [], `what the button covers, ${s}, ${where}`);
      const drawn = Object.fromEntries(states.map((s) => [s, [seen[s].pending, seen[s].button, seen[s].prices]]));
      assert.deepEqual(drawn, {
        pending: [1, 0, 0],
        one: [0, 0, 1],
        two: [0, 0, 2],
        three: [0, 0, 3],
        five: [0, 1, 3],
        none: [0, 1, 0],
        named: [0, 0, 2],
        reason: [0, 1, 1],
        closed: [0, 1, 1],
      });
    }
  }
});

// Each value's box, the rows they stand on, and the gaps along each row. The
// button's glyph stands 6px inside its box.
const rows = () => {
  const foot = document.querySelector("[data-first-view-foot]");
  const values = foot.querySelectorAll(
    "[data-anatomy=H6], [data-latest-price], button[aria-haspopup], [data-anatomy=C8] > *",
  );
  const out = [];
  for (const el of values) {
    const r = el.getBoundingClientRect();
    const button = el.matches("[aria-haspopup]");
    const mid = (r.top + r.bottom) / 2;
    const name = button ? "arrow" : el.dataset.latestPrice ? "price" : el.dataset.anatomy === "H6" ? "read" : "count";
    const row = out.at(-1);
    if (row && Math.abs(row.mid - mid) < 2) {
      row.names.push(name);
      row.gaps.push(Math.round(r.left + (button ? 6 : 0) - row.right));
      row.right = r.right;
    } else out.push({ mid, names: [name], gaps: [], right: r.right });
  }
  return {
    rows: out.map(({ names, gaps }) => ({ names, gaps })),
    corner: getComputedStyle(foot).borderRadius,
    broken: [...values].filter((el) => el.getBoundingClientRect().height > 30).length,
    wide: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
};

/** The arrow's press area, and the values a press at whose corners or middle lands on the arrow. */
const pressArea = () => {
  const foot = document.querySelector("[data-first-view-foot]");
  const button = foot.querySelector("button[aria-haspopup]");
  const box = button.getBoundingClientRect();
  const s = getComputedStyle(button, "::after");
  const taken = [...foot.querySelectorAll("[data-anatomy=H6] > *, [data-latest-price], [data-anatomy=C8] > *")].filter(
    (el) => {
      const r = el.getBoundingClientRect();
      const across = [r.left + 1, (r.left + r.right) / 2, r.right - 1];
      const down = [r.top + 1, (r.top + r.bottom) / 2, r.bottom - 1];
      return across.some((x) => down.some((y) => button.contains(document.elementFromPoint(x, y))));
    },
  );
  return {
    width: box.width - parseFloat(s.left) - parseFloat(s.right),
    height: box.height - parseFloat(s.top) - parseFloat(s.bottom),
    taken: taken.map((el) => el.textContent),
  };
};

test("on a phone the info bar's values are one row, one gap apart, that wraps where they do not fit", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([
    stylesheet(["../components/shared", "../components/wallet"]),
    bundle("price-line.dom.tsx"),
  ]);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css} body{margin:0;padding:0 16px}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const { page } = await openPage(browser, { html, js, viewport: { width: 390, height: 844 } });
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const state of ["one", "two", "three", "five", "closed"]) {
      await page.evaluate((s) => window.probe.render(s, 24_000_000, true), state);
      await page.waitForFunction(() => !document.querySelector("[data-first-view-foot] img"));
      // The age, then the block's number, then its time.
      for (const reading of ["age", "block", "time"]) {
        const got = await page.evaluate(rows);
        const where = `${state}, ${reading}, at ${width}px`;
        assert.equal(got.corner, "6px", where);
        assert.equal(got.broken, 0, `no value breaks, ${where}`);
        assert.equal(got.wide, false, `no sideways scroll, ${where}`);
        for (const r of got.rows) {
          assert.ok(
            r.gaps.every((g) => g === 12),
            `one gap, ${where}: ${JSON.stringify(got.rows)}`,
          );
          assert.notEqual(r.names[0], "arrow", `the arrow stays with the prices, ${where}`);
        }
        assert.ok(got.rows.length <= 2, `two rows at most, ${where}`);
        if (state === "one" && reading === "age")
          assert.deepEqual(got.rows[0].names, ["read", "price", "count", "count"], where);
        await page.locator("[data-anatomy=H6]").click();
      }
    }
    // A finger's area on the arrow, clear of every value beside, above and below it.
    for (const state of ["five", "closed"])
      for (let press = 0; press < 3; press++) {
        await page.evaluate((s) => window.probe.render(s, 24_000_000, true), state);
        const area = await page.evaluate(pressArea);
        const where = `${state}, press ${press}, at ${width}px`;
        assert.ok(area.width >= 44 && area.height >= 44, `${JSON.stringify(area)}, ${where}`);
        assert.deepEqual(area.taken, [], where);
        await page.locator("[data-anatomy=H6]").click();
      }
    // The prices' panel hangs from the bar, inside the screen.
    await page.evaluate(() => window.probe.render("five", 24_000_000, true));
    await page.locator("button[aria-haspopup]").click();
    const panel = await page.locator("[data-first-view-foot] [role=menu]").boundingBox();
    const bar = await page.locator("[data-first-view-foot]").boundingBox();
    assert.ok(panel.x >= 0 && panel.x + panel.width <= width, `the panel is on the screen at ${width}px`);
    assert.ok(panel.y >= bar.y + bar.height, `the panel covers none of the bar at ${width}px`);
    await page.keyboard.press("Escape");
  }
});

test("the reading a browser keeps stands from the first paint, so the prices do not move as the page loads", async (t) => {
  const layout = readFileSync(path.join(REPO, "app/layout.tsx"), "utf8");
  const script = layout.match(/"(\(function\(\)\{try\{var d=document\.documentElement\.dataset;[^"]*)"/)?.[1];
  assert.ok(script, "the layout's script that runs before the first paint");
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([
    stylesheet(["../components/shared", "../components/wallet"]),
    bundle("price-line.dom.tsx"),
  ]);
  // The icons are refused here, and the server's markup has no script to put a
  // letter in their place: their names, on two lines, take no room.
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css} img{font-size:0}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const { page } = await openPage(browser, { html, js, viewport: { width: 390, height: 844 } });
  const at = () =>
    page.evaluate(() => ({
      read: document.querySelector("[data-anatomy=H6]").innerText.trim(),
      price: document.querySelector("[data-latest-price]").getBoundingClientRect().left,
      height: document.querySelector("[data-first-view-foot]").getBoundingClientRect().height,
    }));
  for (const [kept, says] of [
    [null, /^1 min$/],
    ["block", /^24,000,000$/],
    ["time", /UTC$/],
  ]) {
    await page.evaluate(
      ([k, run]) => {
        delete document.documentElement.dataset.recency;
        if (k) localStorage.setItem("rails.recency-reading", k);
        else localStorage.removeItem("rails.recency-reading");
        (0, eval)(run);
        window.probe.serve("one", 24_000_000);
      },
      [kept, script],
    );
    const served = await at();
    assert.match(served.read, says, `the server's markup with ${kept ?? "nothing"} kept`);
    await page.evaluate(() => {
      window.probe.clear();
      window.probe.render("one", 24_000_000, true);
    });
    assert.deepEqual(await at(), served, `with ${kept ?? "nothing"} kept`);
  }
});
