// On a phone a positions table is rows of one line that scroll sideways under
// a heading for every column (`phone`), save the ones on a paused chain, which
// never scroll and cut no word of a row (CARDS):
// every family's table (positions-table-phone.dom.tsx) is drawn in a browser
// with the app's stylesheet at 360 and 390 and measured. Skipped without a
// launchable Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { bundle, launch, openPage, REPO, stylesheet } from "./dom-harness.mjs";

const measure = () => {
  const table = document.querySelector("[data-positions-table]");
  const seen = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const all = [...table.querySelectorAll("*")].filter(seen);
  return {
    over: document.documentElement.scrollWidth - innerWidth,
    cut: all
      // An icon that did not load has a hidden name, and no words.
      .filter(
        (e) => e.innerText?.trim() && e.scrollWidth > e.clientWidth && getComputedStyle(e).overflowX !== "visible",
      )
      .map((e) => `${e.innerText} ${e.clientWidth}/${e.scrollWidth}`),
    past: all.filter((e) => e.getBoundingClientRect().right > innerWidth - 15).map((e) => e.innerText || e.tagName),
    rows: table.querySelectorAll("tbody > tr").length,
    text: table.querySelector("tbody").innerText,
  };
};

/** A table that scrolls, at its far end. */
const scrolled = async () => {
  const frame = document.querySelector("[data-dt-frame]");
  const row = frame.querySelector("tbody > tr");
  frame.scrollLeft = 1e5;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const lefts = (els) =>
    [...els]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 1)
      .map((r) => Math.round(r.left));
  const out = {
    more: frame.scrollLeft,
    heights: [...frame.querySelectorAll("tbody > tr")].map((r) => r.getBoundingClientRect().height),
    asOf: frame.querySelectorAll("[data-amount-as-of]").length,
    presses: [...frame.querySelectorAll("[data-phone-col] [data-reveal-tip]")].map((e) => e.offsetHeight),
    pinned: row.firstElementChild.getBoundingClientRect().left - frame.getBoundingClientRect().left,
    cells: lefts(row.children),
    labels: lefts(document.querySelectorAll("[data-dt-phone-label]")),
  };
  frame.scrollLeft = 0;
  return out;
};

/** The tables that stay cards under 640 (ui-jobs 1290). */
const CARDS = new Set(["morpho-base"]);

/** The amounts drawn that are not now's: both sides of two rows on Aave V4,
 *  their debts on Morpho. */
const AS_OF = { "aave-v4": 4, morpho: 2, "morpho, unread": 2 };

/** The families whose rows count redemptions, and of those the ones with an
 *  interest rate too: they have no room for the transaction count, and the
 *  redemptions wait for 1280. */
const FULL = new Set(["asymmetry", "ebisu", "liquity-v2", "liquity-v2, old price"]);
const REDEEMED = new Set(["asymmetry", "ebisu", "liquity-v1", "liquity-v2", "liquity-v2, old price"]);

test("every positions table fits a phone, with its longest names", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(["../components/shared"]), bundle("positions-table-phone.dom.tsx")]);
  const face = process.env.TABLE_FONT_CSS ?? "";
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}${face}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const { page } = await openPage(browser, { html, js, viewport: { width: 390, height: 844 } });
  const names = await page.evaluate(() => window.probe.names);

  // A family with a table has a case here.
  const dir = path.join(REPO, "components/protocol");
  const families = readdirSync(dir).filter((f) => existsSync(path.join(dir, f, "positions-table.tsx")));
  const alias = { compound: "compound-v3", liquity: "liquity-v2" };
  for (const f of families) assert.ok(names.includes(alias[f] ?? f), `${f} has a table and no case`);

  const wrong = [];
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of names) {
      await page.evaluate((n) => window.probe.render(n), name);
      await page.waitForFunction(() => document.querySelector("[data-wallet-label=name]"));
      const m = await page.evaluate(measure);
      if (process.env.TABLE_SHOTS) await page.screenshot({ path: `${process.env.TABLE_SHOTS}/${name}-${width}.png` });
      assert.equal(m.rows, 4);
      assert.match(m.text, /18 days/);
      if (!CARDS.has(name)) {
        const s = await page.evaluate(scrolled);
        assert.equal(m.over, 0, `${name} ${width}: the page is as wide as the screen`);
        assert.ok(s.more > 0, `${name} ${width}: the table has more to its right`);
        assert.deepEqual([...new Set(s.heights)], [44], `${name} ${width}: rows of one height`);
        assert.equal(s.asOf, AS_OF[name] ?? 0, `${name} ${width}: a clock beside an amount that is not now's`);
        assert.deepEqual([...new Set(s.presses)], [44], `${name} ${width}: a press as tall as the row`);
        assert.equal(s.pinned, 0, `${name} ${width}: the first column stays at the edge`);
        assert.deepEqual(s.labels, s.cells, `${name} ${width}: each heading stands over its column`);
        continue;
      }
      if (m.over > 0 || m.cut.length || m.past.length)
        wrong.push({ name, width, over: m.over, cut: m.cut, past: m.past.slice(0, 4) });
    }
  }
  assert.deepEqual(wrong, []);

  // Wider, the count joins from 1280 and the redemptions from 1024, the row
  // stays inside the page, and an ID's short form shows whole.
  for (const [width, counts] of [
    [1024, false],
    [1280, true],
  ]) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of names) {
      await page.evaluate((n) => window.probe.render(n), name);
      await page.waitForFunction(() => document.querySelector("[data-wallet-label=name]"));
      const m = await page.evaluate(() => {
        const cell = (col) => document.querySelector(`td[data-col="${col}"]`);
        return {
          over: document.querySelector("[data-positions-table] table").getBoundingClientRect().right - innerWidth + 16,
          tall: Math.max(...[...document.querySelectorAll("tbody > tr")].map((r) => r.offsetHeight)),
          count: cell("transactions")?.checkVisibility() ? cell("transactions").innerText.trim() : null,
          cutId: [...document.querySelectorAll("tbody [data-position-tag]")]
            .filter((e) => /^\S{4,6}…\S{4}$/.test(e.innerText) && e.scrollWidth > e.clientWidth)
            .map((e) => e.innerText),
          redemptions: cell("redemptions")?.checkVisibility() ? cell("redemptions").innerText.trim() : null,
        };
      });
      if (process.env.TABLE_SHOTS) await page.screenshot({ path: `${process.env.TABLE_SHOTS}/${name}-${width}.png` });
      assert.equal(m.count, counts && !FULL.has(name) ? "12,345" : null, `${name} at ${width}`);
      assert.equal(
        m.redemptions,
        REDEEMED.has(name) && (counts || !FULL.has(name)) ? "1,234" : null,
        `${name} at ${width}`,
      );
      if (m.over > 0 || m.tall > 72 || m.cutId.length) wrong.push({ name, width, ...m });
    }
  }
  assert.deepEqual(wrong, []);
});

/** After every paint: whether the heading's words show, and whether each stands
 *  over its column. */
const watch = () => {
  window.frames_ = [];
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    const words = document.querySelector(".dt-phone-words");
    const cells = document.querySelector("[data-dt-frame] tbody > tr")?.children;
    if (words?.checkVisibility() && cells) {
      const lefts = (list) => [...list].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect());
      const at = lefts(cells).filter((r) => r.width > 1);
      const placed = lefts(document.querySelectorAll("[data-dt-phone-label]")).every(
        (r, i) => Math.abs(r.left - at[i].left) < 1,
      );
      window.frames_.push({ shown: getComputedStyle(words).opacity === "1", placed });
    }
    requestAnimationFrame(() => port2.postMessage(0));
  };
  requestAnimationFrame(() => port2.postMessage(0));
};
const frames = (page) =>
  page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 200));
    return window.frames_.splice(0);
  });

test("a phone's headings show in place, or after a second where nothing places them", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(["../components/shared"]), bundle("positions-table-phone.dom.tsx")]);
  const html = (body) =>
    `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;
  const script = `<div id="root"></div><script src="/bundle.js"></script>`;
  const viewport = { width: 390, height: 844 };
  const { page } = await openPage(browser, { html: html(script), js, viewport });
  const served = `<div id="served">${await page.evaluate(() => window.probe.markup("aave-v3"))}</div>`;

  // No script: hidden at the row's height, then shown inside about a second.
  const still = (await openPage(browser, { html: html(served), viewport })).page;
  const words = () =>
    still.evaluate(() => {
      const e = document.querySelector(".dt-phone-words");
      return {
        opacity: getComputedStyle(e).opacity,
        tall: document.querySelector("[data-dt-phone-head]").offsetHeight,
        at: e.getAnimations()[0]?.currentTime ?? null,
        header: document.querySelectorAll("[data-positions-table] thead th").length > 5,
      };
    });
  const before = await words();
  if (before.at < 1000) assert.equal(before.opacity, "0", "hidden until placed");
  assert.equal(before.tall, 36);
  assert.ok(before.header, "a screen reader has the table's headings");
  await still.waitForTimeout(1100);
  assert.deepEqual(await words(), { opacity: "1", tall: 36, at: null, header: true });

  // The script takes the page over: shown from the frame they are placed in.
  const live = (await openPage(browser, { html: html(served + script), js, viewport })).page;
  await live.evaluate(watch);
  await frames(live);
  await live.evaluate(() => window.probe.hydrate("aave-v3"));
  const taken = await frames(live);
  assert.ok(taken.length > 3 && taken.at(-1).shown);
  assert.deepEqual(
    taken.filter((f) => f.shown && !f.placed),
    [],
    "never shown out of place",
  );

  // A filter's new rows, a table drawn again, and a turn of the phone: no frame without them.
  await page.evaluate(watch);
  const steps = {
    "the first table": () => page.evaluate(() => window.probe.render("aave-v3")),
    "fewer rows": () => page.evaluate(() => window.probe.render("aave-v3", 1)),
    "a table drawn again": () => page.evaluate(() => window.probe.redraw("aave-v3")),
    "a narrow phone turned": async () => {
      await page.setViewportSize({ width: 360, height: 568 });
      await page.setViewportSize({ width: 568, height: 360 });
    },
    "a turn past 640": () => page.setViewportSize({ width: 844, height: 390 }),
    "the turn back": () => page.setViewportSize(viewport),
  };
  for (const [name, act] of Object.entries(steps)) {
    await act();
    const seen = await frames(page);
    if (name !== "a turn past 640") assert.ok(seen.length > 3, `${name}: frames were drawn`);
    assert.deepEqual(
      seen.filter((f) => !f.shown || !f.placed),
      [],
      `${name}: shown and in place in every frame`,
    );
  }
});
