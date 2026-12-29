// The keyboard and a receipt in a Learn more panel (use-modal-focus.ts,
// prov-inspector.tsx; ui-jobs 1302), in a browser (dom-harness.mjs,
// learn-more-focus.dom.tsx): the panel takes the focus, Tab stays in it, and
// closing gives the link its focus back; a receipt opened on one of its figures
// is drawn in it and takes the focus; a panel opened from a phone sheet keeps
// Tab and Escape from the sheet.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const css = readFileSync(path.join(REPO, "app/globals.css"), "utf8");
const rule = (open) => {
  const i = css.indexOf(`\n${open}`);
  if (i < 0) throw new Error(`globals.css has no ${open}`);
  return css.slice(i, css.indexOf("}", i) + 1);
};

const PANEL = '[role="dialog"][aria-label="Past the liquidation line"]';
const FIGURE = `${PANEL} [data-prov-pickable]`;
const RECEIPT = ".prov-inspect-pop";
const LADDER = '[aria-modal="true"][data-prov-chrome]';
const link = (row) => `[data-row="${row}"] [data-learn-more-words]`;

/** Where the focus is, by the first of these that holds it. */
const focus = (page) =>
  page.evaluate(
    ([FIGURE, RECEIPT, LADDER, PANEL]) => {
      const at = document.activeElement;
      if (!at || at === document.body) return "nowhere";
      if (at.matches(FIGURE)) return "figure";
      if (at.closest(LADDER)) return "ladder";
      if (at.matches(RECEIPT)) return "receipt";
      if (at.closest(RECEIPT)) return "in receipt";
      if (at.matches(PANEL)) return "panel";
      if (at.closest(PANEL)) return "in panel";
      if (at.matches("[data-learn-more-words]")) return `link: ${at.closest("[data-row]").dataset.row}`;
      return at.textContent;
    },
    [FIGURE, RECEIPT, LADDER, PANEL],
  );

const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

const press = async (page, key) => {
  await page.keyboard.press(key);
  await settle(page);
};

// Skipped without the engine, a failure with REQUIRE_BROWSER=1. Safari's own
// Tab passes over buttons.
for (const engine of ["chromium", "webkit"])
  test(`in ${engine}, a Learn more panel holds the keyboard and its figures' receipts`, async (t) => {
    const { bundle, launch, openPage } = await import("./dom-harness.mjs");
    const browser = await launch(engine);
    if (!browser) return t.skip(`no ${engine} to launch`);
    try {
      const js = await bundle("learn-more-focus.dom.tsx");
      const html = `<!doctype html><html><head><style>.fixed{position:fixed}.inset-0{inset:0}.relative{position:relative}.pointer-events-none{pointer-events:none}${rule(".prov-inspect-pop {")}${rule(".prov-inspect-sheet {")}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;

      await t.test("the panel takes the focus, keeps Tab, and gives the link its focus back", async () => {
        const { ctx, page } = await openPage(browser, { html, js });
        await page.focus(link("page"));
        await press(page, "Enter");
        assert.equal(await focus(page), "panel");
        for (const key of ["Tab", "Shift+Tab"])
          for (let i = 0; i < 6; i++) {
            await press(page, key);
            assert.equal(await focus(page), "in panel", `${key} ${i + 1}`);
          }
        await press(page, "Escape");
        assert.equal(await page.$(PANEL), null);
        assert.equal(await focus(page), "link: page");
        await ctx.close();
      });

      for (const width of [1280, 390])
        await t.test(`a figure's receipt is drawn in the panel and read from there, at ${width}`, async () => {
          const { ctx, page } = await openPage(browser, { html, js, viewport: { width, height: 800 } });
          await page.evaluate(() => window.probe.arm());
          await page.focus(link("page"));
          await press(page, "Enter");
          await page.focus(FIGURE);
          await press(page, "Enter");
          assert.equal(await page.$$eval(`${PANEL} ${RECEIPT}`, (all) => all.length), 1);
          assert.equal(await focus(page), "receipt");
          for (let i = 0; i < 12; i++) {
            await press(page, "Tab");
            assert.match(await focus(page), /^(in receipt|in panel|figure)$/, `Tab ${i + 1}`);
          }
          // Its class modal stands over the panel and takes the keyboard in turn.
          await page.focus(`${RECEIPT} .prov-rrow-dots`);
          await press(page, "Enter");
          assert.equal(await focus(page), "ladder");
          for (let i = 0; i < 4; i++) {
            await press(page, "Tab");
            assert.equal(await focus(page), "ladder");
          }
          await press(page, "Escape");
          assert.equal(await focus(page), "in receipt");
          // Escape closes the receipt, then the panel.
          await press(page, "Escape");
          assert.equal(await page.$(RECEIPT), null);
          assert.equal(await focus(page), "figure");
          await press(page, "Escape");
          assert.equal(await page.$(PANEL), null);
          assert.equal(await focus(page), "link: page");
          await ctx.close();
        });

      // Safari before 17 has no `showPopover`.
      await t.test("without a top layer, the receipt is in the panel and over it", async () => {
        const { ctx, page } = await openPage(browser, { html, js: `delete HTMLElement.prototype.showPopover;${js}` });
        await page.evaluate(() => window.probe.arm());
        await page.click(link("page"));
        await page.click(FIGURE);
        await settle(page);
        const seen = await page.evaluate(
          ([RECEIPT, PANEL]) => {
            const el = document.querySelector(RECEIPT);
            const r = el.getBoundingClientRect();
            return [
              el.closest(PANEL) != null,
              el.contains(document.elementFromPoint(r.left + 12, r.top + 12)),
              document.activeElement === el,
            ];
          },
          [RECEIPT, PANEL],
        );
        assert.deepEqual(seen, [true, true, true]);
        await ctx.close();
      });

      await t.test("the panel closed with its receipt open takes the receipt with it", async () => {
        const { ctx, page } = await openPage(browser, { html, js });
        await page.evaluate(() => window.probe.arm());
        await page.click(link("page"));
        await page.click(FIGURE);
        await settle(page);
        await page.click(`${PANEL} > button[aria-label="Close"]`);
        await settle(page);
        assert.equal(await page.$(PANEL), null);
        assert.equal(await page.$(RECEIPT), null);
        assert.equal(await page.evaluate(() => window.probe.pinned()), false);
        await ctx.close();
      });

      await t.test("opened from a phone sheet, the panel keeps Tab and Escape from the sheet", async () => {
        const { ctx, page } = await openPage(browser, { html, js, viewport: { width: 390, height: 800 } });
        await page.click("[data-open-sheet]");
        await page.focus(link("sheet"));
        await press(page, "Enter");
        for (let i = 0; i < 5; i++) {
          await press(page, "Tab");
          assert.equal(await focus(page), "in panel", `Tab ${i + 1}`);
        }
        await press(page, "Escape");
        assert.equal(await page.$(PANEL), null);
        assert.ok(await page.$('[role="dialog"][aria-label="A sheet"]'));
        assert.equal(await focus(page), "link: sheet");
        await ctx.close();
      });
    } finally {
      await browser.close();
    }
  });
