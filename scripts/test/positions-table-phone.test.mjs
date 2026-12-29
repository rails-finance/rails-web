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
  // What a dollar column holds, and the room it takes past its padding.
  const spare = ["supplied-usd", "debt-usd"].flatMap((col) => {
    const cells = [...frame.querySelectorAll(`td[data-phone-col=${col}]`)];
    if (!cells.length) return [];
    const { paddingLeft, paddingRight } = getComputedStyle(cells[0]);
    const most = Math.max(
      ...cells.flatMap((c) =>
        [...c.children].map((e) => {
          const was = e.style.width;
          e.style.width = "max-content";
          const w = e.getBoundingClientRect().width;
          e.style.width = was;
          return w;
        }),
      ),
    );
    return [
      Math.round(cells[0].getBoundingClientRect().width - most - parseFloat(paddingLeft) - parseFloat(paddingRight)),
    ];
  });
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
    // An amount's heading stands over its dollars too.
    cells: lefts([...row.children].filter((e) => !e.dataset.phoneCol?.endsWith("-usd"))),
    labels: lefts(frame.querySelectorAll("thead th")),
    spans: [...frame.querySelectorAll("thead th[colspan][data-phone-col]")].map((e) => {
      const usd = row.querySelector(`[data-phone-col=${e.dataset.phoneCol}-usd]`);
      return Math.round(e.getBoundingClientRect().right - usd.getBoundingClientRect().right);
    }),
    spare,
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
        assert.ok(
          s.spans.every((d) => d === 0),
          `${name} ${width}: an amount's heading ends with its dollars`,
        );
        assert.ok(
          s.spare.every((d) => d <= 1),
          `${name} ${width}: a dollar column as wide as its figures, ${s.spare}`,
        );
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

test("a phone's headings stand over their columns before any script runs", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(["../components/shared"]), bundle("positions-table-phone.dom.tsx")]);
  const html = (body) =>
    `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;
  const viewport = { width: 390, height: 844 };
  const { page } = await openPage(browser, {
    html: html(`<div id="root"></div><script src="/bundle.js"></script>`),
    js,
    viewport,
  });
  const served = await page.evaluate(() => window.probe.markup("aave-v3"));
  const still = (await openPage(browser, { html: html(served), viewport })).page;
  const s = await still.evaluate(scrolled);
  assert.ok(s.more > 0 && s.labels.length > 5);
  assert.deepEqual(s.labels, s.cells);
});

/** The headings drawn, by column, and the table's sideways place. */
const headings = () => ({
  at: document.querySelector("[data-dt-frame]").scrollLeft,
  over: document.documentElement.scrollWidth - innerWidth,
  sorted: window.probe.sorted,
  heads: [...document.querySelectorAll("[data-dt-frame] thead th")]
    .filter((e) => e.checkVisibility())
    .map((e) => ({
      col: e.dataset.phoneCol ?? e.innerText.trim(),
      width: e.getBoundingClientRect().width,
      sort: e.getAttribute("aria-sort"),
      press: e.querySelector("button")?.offsetHeight ?? 0,
      // An amount's press reaches over its dollars.
      wide: e.colSpan === 1 || !e.dataset.phoneCol || e.querySelector("button")?.offsetWidth > e.offsetWidth - 28,
      shows: e.querySelector("[data-heading-sort]")?.dataset.headingSort ?? null,
      arrow: e.querySelector("[data-heading-sort] > svg:last-child")?.getBoundingClientRect().width ?? 0,
    })),
});

test("a heading sorts by its column's figure, and nothing moves", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(["../components/shared"]), bundle("positions-table-phone.dom.tsx")]);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const { page } = await openPage(browser, { html, js, viewport: { width: 390, height: 844 } });
  const names = (await page.evaluate(() => window.probe.names)).filter((n) => !CARDS.has(n));
  for (const width of [390, 1024, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of names) {
      await page.evaluate((n) => window.probe.sort(n), name);
      await page.waitForFunction(() => document.querySelector("[data-wallet-label=name]"));
      const rest = await page.evaluate(headings);
      const buttons = page.locator("[data-dt-frame] thead th button:visible:not([data-heading-tip] *)");
      const sorts = rest.heads.filter((h) => h.press);
      assert.ok(sorts.length > 0, `${name} ${width}: no heading sorts`);
      assert.ok(rest.heads.every((h) => !h.sort));
      assert.ok(
        rest.heads.every((h) => !h.press || h.wide),
        `${name} ${width}: a press as wide as its columns`,
      );
      assert.ok(!rest.heads.some((h) => h.col.endsWith("-usd")), `${name} ${width}: dollars have no heading`);
      for (const h of rest.heads) {
        assert.equal(h.shows, h.press ? "none" : null, `${name} ${width}: ${h.col} at rest`);
        assert.equal(h.arrow, h.press ? 12 : 0, `${name} ${width}: ${h.col} has an arrow only where it sorts`);
      }
      assert.equal(rest.over, 0, `${name} ${width}: the page is as wide as the screen`);
      if (width === 390)
        assert.ok(
          sorts.every((h) => h.press === 44),
          `${name}: a heading as tall as a press`,
        );
      for (const [i, { col }] of sorts.entries()) {
        for (const order of ["desc", "asc"]) {
          await buttons.nth(i).scrollIntoViewIfNeeded();
          const { at } = await page.evaluate(headings);
          await buttons.nth(i).click();
          const now = await page.evaluate(headings);
          const place = `${name} ${width}: ${col} ${order}`;
          assert.equal(now.sorted.order, order, place);
          assert.equal(now.at, at, `${place}: the sideways place`);
          const marked = now.heads.filter((h) => h.sort);
          assert.equal(marked.length, 1, `${place}: one heading states the sort`);
          assert.equal(marked[0].col, col, place);
          assert.equal(marked[0].sort, `${order}ending`, place);
          assert.equal(marked[0].shows, order, `${place}: the heading shows it`);
          assert.deepEqual(
            now.heads.map((h) => h.width),
            rest.heads.map((h) => h.width),
            `${place}: no column moves`,
          );
        }
      }
    }
  }
});

test("a finger's press on a row answers, and a swipe or a scroll does not", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(["../components/shared"]), bundle("positions-table-phone.dom.tsx")]);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const { page } = await openPage(browser, { html, js, viewport: { width: 390, height: 844 } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const touch = (type, x, y) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x == null ? [] : [{ x, y }] });
  await page.evaluate(() => {
    window.probe.render("aave-v3");
    document.body.style.minHeight = "3000px";
    // The page a tap opens never comes.
    document.addEventListener("click", (e) => e.preventDefault());
    window.marks = 0;
    new MutationObserver((l) => {
      window.marks += l.filter((m) => m.target.hasAttribute("data-pressed")).length;
    }).observe(document.querySelector("tbody"), {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-pressed"],
    });
  });
  // The address: a cell with no press of its own.
  const X = 120;
  const pressed = () => page.locator("tr[data-pressed]").count();
  const at = await page.evaluate(() => {
    const row = document.querySelectorAll("tbody > tr")[1].getBoundingClientRect();
    return row.top + row.height / 2;
  });

  for (const [dx, dy] of [
    [-18, 0],
    [0, -18],
  ]) {
    await touch("touchStart", X, at);
    for (let i = 1; i <= 8; i++) await touch("touchMove", X + (dx * i) / 2, at + dy * i);
    await touch("touchEnd");
    await page.waitForTimeout(450);
    assert.equal(await page.evaluate(() => window.marks), 0, "a moving finger marks no row");
  }
  await page.evaluate(() => {
    document.querySelector("[data-dt-frame]").scrollLeft = 0;
    window.scrollTo(0, 0);
  });

  // A finger at rest: every cell shown takes the fill, the pinned one with them.
  await touch("touchStart", X, at);
  await page.waitForTimeout(200);
  const fills = await page.evaluate(() =>
    [...document.querySelector("tr[data-pressed]").children]
      .filter((e) => e.checkVisibility())
      .map((e) => getComputedStyle(e, "::before").backgroundColor),
  );
  assert.equal(new Set(fills).size, 1);
  assert.notEqual(fills[0], "rgba(0, 0, 0, 0)");
  // Lifted, it keeps the fill while the page is on its way.
  await touch("touchEnd");
  await page.waitForTimeout(800);
  assert.equal(await pressed(), 1, "the row waits for its page");
  // Brought back from the browser's memory, the page has no row filled.
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  assert.equal(await pressed(), 0);

  // A finger that rested and then moves is a scroll, and the row lets go.
  await touch("touchStart", X, at);
  await page.waitForTimeout(200);
  assert.equal(await pressed(), 1);
  for (let i = 1; i <= 4; i++) await touch("touchMove", X - i * 9, at);
  assert.equal(await pressed(), 0);
  await touch("touchEnd");
  await page.evaluate(() => (document.querySelector("[data-dt-frame]").scrollLeft = 0));

  // An asset's icon opens its words and no row.
  const icon = await page.evaluate(() => {
    const r = document
      .querySelectorAll("tbody > tr")[1]
      .querySelector("[data-phone-col=supplied] [data-reveal-tip]")
      .getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  });
  await touch("touchStart", ...icon);
  await touch("touchEnd");
  await page.waitForSelector("[data-reveal-tip-bubble]");
  assert.equal(await pressed(), 0);

  // A row is one link to a screen reader, and the arrow is not said.
  const said = await page.evaluate(() => {
    const row = document.querySelectorAll("tbody > tr")[1];
    return {
      links: [...row.querySelectorAll("a")].filter((a) => a.checkVisibility() && !a.closest("[aria-hidden]")).length,
      arrows: [...row.querySelectorAll("[data-row-opens]")].filter(
        (e) => e.checkVisibility() && e.closest("[aria-hidden]"),
      ).length,
    };
  });
  assert.deepEqual(said, { links: 1, arrows: 1 });
});
