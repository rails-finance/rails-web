// A reload near the foot of a position page comes back to its place (ui-jobs
// 1279): the page is shorter for a moment while its text goes in, and
// `usePageWait` puts the scroll back as it shows the page. A reader who has
// moved, or who came by a link, is left where they are. In WebKit: Chromium puts
// the scroll back unasked. Skipped without a launchable WebKit, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage } from "./dom-harness.mjs";

const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;

test("a reload keeps its place at the foot of a position page", async (t) => {
  const browser = await launch("webkit");
  if (!browser) return t.skip("WebKit does not start here");
  t.after(() => browser.close());
  const js = await bundle("reload-place.dom.tsx");
  const run = async (how) => {
    const { page, ctx } = await openPage(browser, { html, js, viewport: { width: 390, height: 800 } });
    await page.evaluate((how) => {
      const { probe } = window;
      if (how === "link") {
        document.body.style.minHeight = "2300px";
        scrollTo(0, 1500);
        document.body.style.minHeight = "";
        return probe.draw();
      }
      probe.serve();
      scrollTo(0, 1500);
      probe.takeOver();
      if (how === "moved") setTimeout(() => dispatchEvent(new Event("wheel")), 60);
      if (how === "dragged")
        for (const [i, y] of [1100, 1050, 1000].entries()) setTimeout(() => scrollTo(0, y), 20 + 25 * i);
    }, how);
    await page.waitForFunction(
      () => document.querySelector("#root > div") && !document.querySelector("[data-waiting]"),
    );
    const y = await page.evaluate(() => scrollY);
    await ctx.close();
    return y;
  };
  assert.equal(await run("reload"), 1500, "a reload");
  assert.equal(await run("moved"), 1200, "a reader who moved while the page was held back");
  assert.equal(await run("dragged"), 1000, "a reader who dragged the scroll bar meanwhile");
  assert.equal(await run("link"), 1200, "a page reached by a link");
});
