// A phone never scrolls a positions table sideways, and cuts no word of a row:
// every family's table (positions-table-phone.dom.tsx) is drawn in a browser
// with the app's stylesheet at 360 and 390 and measured. Skipped without a
// launchable Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { bundle, launch, openPage, REPO } from "./dom-harness.mjs";

/** app/globals.css with the utilities the table's files use. */
async function stylesheet() {
  const require = createRequire(path.join(REPO, "package.json"));
  const tailwind = require("@tailwindcss/postcss");
  const postcss = createRequire(require.resolve("@tailwindcss/postcss"))("postcss");
  const from = path.join(REPO, "app/globals.css");
  const sources = `@source "../components/shared";`;
  const css = readFileSync(from, "utf8").replace(
    '@import "tailwindcss";',
    `@import "tailwindcss" source(none);\n${sources}`,
  );
  return (await postcss([tailwind()]).process(css, { from })).css;
}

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

test("every positions table fits a phone, with its longest names", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(), bundle("positions-table-phone.dom.tsx")]);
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
});
