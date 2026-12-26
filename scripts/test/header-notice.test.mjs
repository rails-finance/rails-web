// A notice over the page's heading shows and takes a press, on a phone and beside
// a pane (components/shared/header-band.tsx): the fixed heading stands in its place
// under the notice, and has a ground of its own only once the page passes under it.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("header-notice.dom.tsx"),
  stylesheet([
    "../components/shared/header-band.tsx",
    "../lib/shared/ui-grammar.ts",
    "../scripts/test/header-notice.dom.tsx",
  ]),
]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

const look = (page) =>
  page.evaluate(() => {
    const top = (s) => Math.round(document.querySelector(s)?.getBoundingClientRect().top ?? NaN);
    const a = document.querySelector("[data-work-in-progress] a")?.getBoundingClientRect();
    const band = document.querySelector('[data-header-band="fixed"]');
    return {
      group: top("[data-header-stage]"),
      place: top("[data-header-spacer]"),
      ground: getComputedStyle(band, "::before").backgroundColor,
      pressed: a ? document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2)?.tagName : null,
    };
  });

const CLEAR = "rgba(0, 0, 0, 0)";
for (const width of [1440, 768, 390])
  for (const notice of [true, false])
    test(`${width}px, ${notice ? "a notice" : "no notice"} over the heading`, opts, async () => {
      const { ctx, page } = await openPage(browser, {
        html: shell(css),
        js: `window.how = ${JSON.stringify({ notice })};\n${js}`,
        viewport: { width, height: 800 },
      });
      await page.locator('[data-header-band="fixed"]').waitFor();
      await page.waitForTimeout(400);
      const top = await look(page);
      assert.equal(top.group, top.place, "the heading is out of its place in the page");
      assert.equal(top.ground, CLEAR);
      assert.equal(top.pressed, notice ? "A" : null);
      await page.evaluate(() => scrollTo(0, 300));
      await page.waitForSelector("[data-header-compact]");
      await page.waitForTimeout(400);
      const down = await look(page);
      assert.equal(down.group, width < 768 ? 12 : await page.evaluate(() => window.stuckTop));
      assert.notEqual(down.ground, CLEAR);
      await ctx.close();
    });
