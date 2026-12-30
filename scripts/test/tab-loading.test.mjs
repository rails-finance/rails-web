// An explorer tab that draws sections or a table waits behind a placeholder of that shape
// (components/shared/tab-loading.tsx): each page is drawn from invented figures
// (tab-loading.dom.tsx) beside its placeholder, and their cards, heading rows
// and rows must stand in the same places. Skipped without a launchable
// Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { bundle, launch, openPage, REPO, stylesheet } from "./dom-harness.mjs";

/** The first three of each kind, as [kind, left, top, width, height]. */
const places = (kinds) =>
  Object.entries(kinds).flatMap(([kind, selector]) =>
    [...document.querySelectorAll(selector)]
      .filter((e) => e.offsetHeight > (kind === "card" ? 60 : 0) && !e.parentElement.closest(".bg-raised"))
      .slice(0, 3)
      .map((e) => {
        const r = e.getBoundingClientRect();
        return [kind, r.left, r.top + scrollY, r.width, r.height].map((v) =>
          typeof v === "number" ? Math.round(v) : v,
        );
      }),
  );
const PAGE = {
  card: "main .bg-raised",
  head: "thead",
  row: "tbody > tr:not([data-row-group])",
};
const WAIT = { card: "[data-tab-card]", head: "[data-tab-head]", row: "[data-tab-row]" };

/** The tabs that list cards, which ListingRouteLoading draws. */
const LISTS = new Set(["stability-pool", "staking", "reserve-loans"]);
/** Every tab an explorer's shared loading file waits for. */
const tabs = ["ethereum", "sepolia"].flatMap((chain) => {
  const app = path.join(REPO, "app/(app)", chain);
  return readdirSync(app).flatMap((slug) => {
    const views = path.join(app, slug, "(views)");
    if (!existsSync(path.join(views, "loading.tsx"))) return [];
    return readdirSync(views)
      .filter(
        (tab) => existsSync(path.join(views, tab, "page.tsx")) && !existsSync(path.join(views, tab, "loading.tsx")),
      )
      .map((tab) => `/${chain}/${slug}/${tab}`);
  });
});

/** A line of text more or less, in a font of other widths, over the cards of a page. */
const TOP = 45;

test("a tab's placeholder stands where its page does", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(["../components", "../lib"]), bundle("tab-loading.dom.tsx")]);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const first = await openPage(browser, { html, js });
  const shaped = await first.page.evaluate((all) => all.filter((p) => window.probe.shaped(p)), tabs);
  assert.deepEqual(
    shaped,
    tabs.filter((p) => !LISTS.has(p.split("/").at(-1))),
    "every tab has its shape, or lists cards",
  );
  const frames = (query) =>
    first.page.evaluate((q) => {
      window.probe.wait("/ethereum/aave-v3/markets", q);
      return [...document.querySelector("[data-tab-loading]").querySelectorAll("[data-skel-placeholder]")].map(
        (e) => e.offsetHeight,
      );
    }, query);
  assert.deepEqual(await frames(""), [260, 260, 260], "Aave V3's markets, a frame each");
  const one = await frames("market=prime");
  assert.ok(one.length === 1 && one[0] > 400, `one market, one frame: ${one}`);
  for (const width of [390, 768, 1440]) {
    const { page, ctx } = await openPage(browser, { html, js, viewport: { width, height: 900 } });
    for (const at of await page.evaluate(() => window.probe.paths)) {
      const read = async (kind, kinds) => {
        await page.evaluate(([k, p]) => window.probe[k](p), [kind, at]);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.equal(over, 0, `${at} ${width}: ${kind} is as wide as the screen`);
        return page.evaluate(places, kinds);
      };
      const [real, held] = [await read("page", PAGE), await read("wait", WAIT)];
      if (process.env.TAB_PLACES) console.log(width, at, JSON.stringify({ real, held }));
      assert.deepEqual(
        held.map((p) => p[0]),
        real.map((p) => p[0]),
        `${at} ${width}: the same parts`,
      );
      for (const [i, [kind, left, top, , height]] of real.entries()) {
        const [, x, y, , tall] = held[i];
        assert.equal(x, left, `${at} ${width}: ${kind} ${i}'s left edge`);
        assert.ok(Math.abs(y - top) <= TOP, `${at} ${width}: ${kind} ${i} at ${y}, ${top} on the page`);
        assert.ok(Math.abs(tall - height) <= 40, `${at} ${width}: ${kind} ${i} is ${tall} tall, ${height} on the page`);
      }
    }
    await ctx.close();
  }
});

test("a mark that fails to load keeps its square, so its card's height holds", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(["../components", "../lib"]), bundle("tab-loading.dom.tsx")]);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const { page } = await openPage(browser, { html, js, viewport: { width: 390, height: 900 } });
  const size = await page.evaluate(async () => {
    window.probe.page("/ethereum/ebisu/branches");
    // A copy has no React handler, so it stays as the browser draws a failed image.
    const mark = document.querySelector("main .bg-raised img");
    const copy = mark.cloneNode();
    const failed = new Promise((done) => copy.addEventListener("error", done));
    copy.src = "/gone.png";
    mark.after(copy);
    await failed;
    const alone = [copy.offsetWidth, copy.offsetHeight];
    // A phone's row too tight for its words and the mark.
    const row = document.createElement("div");
    row.className = "flex items-center";
    row.style.width = "90px";
    row.innerHTML = '<span class="whitespace-nowrap">1,234,567.891234</span>';
    row.append(copy);
    document.body.append(row);
    return [...alone, copy.offsetWidth, copy.offsetHeight];
  });
  assert.deepEqual(size, [20, 20, 20, 20]);
});
