// A phone never scrolls a positions table sideways, and cuts no word of a row:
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
          count: cell("transactions")?.checkVisibility() ? cell("transactions").innerText : null,
          cutId: [...document.querySelectorAll("tbody [data-position-tag]")]
            .filter((e) => /^\S{4,6}…\S{4}$/.test(e.innerText) && e.scrollWidth > e.clientWidth)
            .map((e) => e.innerText),
          redemptions: cell("redemptions")?.checkVisibility() ? cell("redemptions").innerText : null,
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
