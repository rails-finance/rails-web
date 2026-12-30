// A receipt opened from a figure in a tip's bubble (lib/shared/tip-receipt.ts,
// reveal-tip.tsx). The rule's parts with stand-in nodes; then, in a browser
// (dom-harness.mjs, tip-receipt.dom.tsx), a first view's tip with a figure:
// the receipt opens from it and stays while the reader presses, focuses and
// scrolls in it, Escape and its close give the figure its focus back, a press
// elsewhere closes receipt and tip together, a phone opens the receipt as a
// sheet, a tip with no figures behaves as before, and a token's popover closes
// on Escape before the inspector turns off.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RECEIPT_CHROME_SELECTOR, staysWithReceipt, tipHoldsReceipt } from "../../lib/shared/tip-receipt.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const anchor = { name: "the figure's Prov" };
const bubble = (...inside) => ({ contains: (n) => inside.includes(n) });
const at = (inChrome) => ({ closest: (sel) => (sel === RECEIPT_CHROME_SELECTOR && inChrome ? {} : null) });

test("only an interactive tip whose bubble holds the receipt's anchor holds the receipt", () => {
  assert.equal(tipHoldsReceipt({ interactive: true, bubble: bubble(anchor), anchor }), true);
  assert.equal(tipHoldsReceipt({ interactive: false, bubble: bubble(anchor), anchor }), false);
  assert.equal(tipHoldsReceipt({ interactive: true, bubble: bubble(), anchor }), false);
  assert.equal(tipHoldsReceipt({ interactive: true, bubble: null, anchor }), false);
  assert.equal(tipHoldsReceipt({ interactive: true, bubble: bubble(anchor), anchor: null }), false);
});

test("a press or focus in the held receipt keeps the tip; anywhere else, or with none held, does not", () => {
  assert.equal(staysWithReceipt(true, at(true)), true);
  assert.equal(staysWithReceipt(true, null), true);
  assert.equal(staysWithReceipt(true, at(false)), false);
  assert.equal(staysWithReceipt(false, at(true)), false);
  assert.equal(staysWithReceipt(false, null), false);
});

/** globals.css's rules for the receipt's popover and its phone sheet. */
function popoverRules() {
  const css = readFileSync(path.join(REPO, "app/globals.css"), "utf8");
  return [".prov-inspect-pop {", ".prov-inspect-sheet {"]
    .map((open) => {
      const i = css.indexOf(`\n${open}`);
      if (i < 0) throw new Error(`globals.css has no ${open}`);
      return css.slice(i, css.indexOf("}", i) + 1);
    })
    .join("\n");
}

const TIP = '[data-row="figured"] [data-reveal-tip]';
const BUBBLE = '[data-row="figured"] [role="tooltip"]';
const FIGURE = `${BUBBLE} [data-prov-pickable]`;
const RECEIPT = "[data-prov-chrome]";

async function state(page) {
  return page.evaluate(
    ([BUBBLE, FIGURE, RECEIPT]) => {
      const fig = document.querySelector(FIGURE);
      return {
        tip: document.querySelector(BUBBLE) != null,
        receipt: document.querySelector(RECEIPT) != null,
        pinned: window.probe.pinned(),
        focusOnFigure: fig != null && document.activeElement === fig,
      };
    },
    [BUBBLE, FIGURE, RECEIPT],
  );
}

/** Two frames: the store's change rendered, and the focus handed back. */
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function openReceipt(page) {
  await page.evaluate(() => window.probe.arm());
  if (!(await page.$(BUBBLE))) await page.click(`${TIP} > span[aria-hidden]`);
  await page.click(FIGURE);
  await settle(page);
}

// Skipped without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
test("in a browser, a figure's receipt opens from a tip and the tip keeps it", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("tip-receipt.dom.tsx");
    const html = `<!doctype html><html><head><style>${popoverRules()}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;

    await t.test("a press on the figure opens its receipt and leaves the tip open", async () => {
      const { ctx, page } = await openPage(browser, { html, js });
      await openReceipt(page);
      assert.deepEqual(await state(page), { tip: true, receipt: true, pinned: true, focusOnFigure: true });
      // A press on the receipt's text, and focus moving into the receipt, are the tip's.
      await page.click(`${RECEIPT} .prov-inspect-label`);
      await page.focus(`${RECEIPT} .prov-inspect-close`);
      await settle(page);
      const s = await state(page);
      assert.equal(s.tip, true);
      assert.equal(s.receipt, true);
      // Its close gives the figure the focus back, the tip still open.
      await page.click(`${RECEIPT} .prov-inspect-close`);
      await settle(page);
      assert.deepEqual(await state(page), { tip: true, receipt: false, pinned: false, focusOnFigure: true });
      await ctx.close();
    });

    await t.test("by keyboard: Enter opens the receipt, Escape closes it first, then the tip", async () => {
      const { ctx, page } = await openPage(browser, { html, js });
      await page.evaluate(() => window.probe.arm());
      await page.focus(TIP);
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      assert.equal((await state(page)).focusOnFigure, true, "Tab moves from the tip to its figure");
      await page.keyboard.press("Enter");
      await settle(page);
      assert.deepEqual(await state(page), { tip: true, receipt: true, pinned: true, focusOnFigure: true });
      await page.keyboard.press("Escape");
      await settle(page);
      assert.deepEqual(await state(page), { tip: true, receipt: false, pinned: false, focusOnFigure: true });
      await page.keyboard.press("Escape");
      await settle(page);
      assert.equal((await state(page)).tip, false);
      await ctx.close();
    });

    await t.test("a press elsewhere closes the receipt and the tip together", async () => {
      const { ctx, page } = await openPage(browser, { html, js });
      await openReceipt(page);
      await page.click('[data-row="elsewhere"]');
      await settle(page);
      const s = await state(page);
      assert.equal(s.receipt, false);
      assert.equal(s.pinned, false);
      assert.equal(s.tip, false);
      await ctx.close();
    });

    await t.test("on desktop the receipt follows its figure through a press in it and a scroll", async () => {
      const { ctx, page } = await openPage(browser, { html, js });
      await openReceipt(page);
      const gap = () =>
        page.evaluate(
          ([FIGURE, RECEIPT]) => {
            const f = document.querySelector(FIGURE).getBoundingClientRect();
            const r = document.querySelector(RECEIPT).getBoundingClientRect();
            return Math.round(r.top - f.bottom);
          },
          [FIGURE, RECEIPT],
        );
      const before = await gap();
      // A press on the receipt first: the figure it anchors to must still be there.
      await page.click(`${RECEIPT} .prov-inspect-label`);
      await page.mouse.move(640, 100);
      await page.mouse.wheel(0, 120);
      await page.waitForFunction(() => window.scrollY > 0);
      await settle(page);
      const s = await state(page);
      assert.equal(s.tip, true);
      assert.equal(s.receipt, true);
      assert.equal(await gap(), before, "the receipt stays anchored under the figure");
      await ctx.close();
    });

    await t.test("at 390px the receipt opens as a sheet and a press in it keeps the tip", async () => {
      const { ctx, page } = await openPage(browser, { html, js, viewport: { width: 390, height: 800 } });
      await openReceipt(page);
      assert.equal(await page.$eval(RECEIPT, (el) => el.classList.contains("prov-inspect-sheet")), true);
      await page.click(`${RECEIPT} .prov-inspect-label`);
      await settle(page);
      let s = await state(page);
      assert.equal(s.tip, true);
      assert.equal(s.receipt, true);
      await page.click('[data-row="elsewhere"]');
      await settle(page);
      s = await state(page);
      assert.equal(s.tip, false);
      assert.equal(s.receipt, false);
      await ctx.close();
    });

    await t.test("a tip with no figures takes no press in its bubble and closes as before", async () => {
      const { ctx, page } = await openPage(browser, { html, js });
      const plain = '[data-row="plain"] [data-reveal-tip]';
      await page.click(`${plain} > span[aria-hidden]`);
      const cls = await page.$eval(`${plain} [role="tooltip"]`, (el) => el.className);
      assert.match(cls, /pointer-events-none/);
      await page.click('[data-row="elsewhere"]');
      assert.equal(await page.$(`${plain} [role="tooltip"]`), null);
      await page.click(`${plain} > span[aria-hidden]`);
      await page.keyboard.press("Escape");
      assert.equal(await page.$(`${plain} [role="tooltip"]`), null);
      await ctx.close();
    });

    await t.test("Escape closes a receipt opened from a token's popover, then the popover", async () => {
      const { ctx, page } = await openPage(browser, { html, js });
      const panel = page.locator("[data-asset-popover-panel]");
      const stands = async () => ({
        receipt: (await page.$(RECEIPT)) != null,
        popover: (await panel.count()) > 0,
        armed: await page.evaluate(() => window.probe.armed()),
      });
      await page.evaluate(() => window.probe.arm());
      await page.click('[data-row="token"] [data-asset-popover]');
      await panel.locator("[data-prov-pickable]").first().click();
      await settle(page);
      assert.deepEqual(await stands(), { receipt: true, popover: true, armed: true });
      await page.keyboard.press("Escape");
      await settle(page);
      assert.deepEqual(await stands(), { receipt: false, popover: true, armed: true });
      await page.keyboard.press("Escape");
      await settle(page);
      assert.deepEqual(await stands(), { receipt: false, popover: false, armed: true });
      await ctx.close();
    });

    await t.test("Escape closes a token's popover first, and then turns the inspector off", async () => {
      const { ctx, page } = await openPage(browser, { html, js });
      const panel = page.locator("[data-asset-popover-panel]");
      await page.evaluate(() => window.probe.arm());
      await page.click('[data-row="token"] [data-asset-popover]');
      await panel.waitFor();
      await page.keyboard.press("Escape");
      await settle(page);
      assert.equal(await panel.count(), 0, "the popover is closed");
      assert.equal(await page.evaluate(() => window.probe.armed()), true, "the inspector is still on");
      await page.keyboard.press("Escape");
      assert.equal(await page.evaluate(() => window.probe.armed()), false, "the inspector is off");
      await ctx.close();
    });
  } finally {
    await browser.close();
  }
});
