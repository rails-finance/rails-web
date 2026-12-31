// Opening a receipt scrolls to its figure where no copy of it is in view, and
// never to a copy on a card that is slid out of view: that slides the card in,
// and the pane's tab changes (provenance.tsx, `locateEntries`; ui-jobs 1378).
// In Chromium and WebKit, on the pane's cards with the page's styles.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [chromium, webkit, SCRIPT, css] = await Promise.all([
  launch(),
  launch("webkit"),
  bundle("receipt-scroll.dom.tsx"),
  stylesheet([
    "../components/shared/swipe-cards.tsx",
    "../components/shared/prov-inspector.tsx",
    "../components/shared/provenance.tsx",
  ]),
]);
after(() => Promise.all([chromium?.close(), webkit?.close()]));

const VIEW = { width: 1280, height: 800 };
const read = (page) =>
  page.evaluate(() => ({
    receipt: document.querySelector(".prov-inspect-pop") != null,
    tab: document.querySelector("[data-tab]").dataset.tab,
    slid: Math.round(document.querySelector("[data-swipe-cards]").scrollLeft),
    down: Math.round(scrollY),
  }));

for (const [name, engine] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
]) {
  const opts = { skip: engine ? false : `no ${name}` };
  /** The page with the figure at each place, and what a press on it leaves. */
  const press = async (hidden, listed) => {
    const { ctx, page } = await openPage(engine, { html: shell(css), js: SCRIPT, viewport: VIEW });
    await page.evaluate(([h, l]) => window.t.mount(h, l), [hidden, listed]);
    await page.waitForSelector("[data-prov-pickable]", { state: "attached" });
    const { slid, tab } = await read(page);
    assert.deepEqual([slid, tab], [0, "chart"], "Chart is open");
    const first = await page.$eval("[data-prov-pickable]", (e) => e.closest("[data-on]").dataset.on);
    assert.equal(first, "card", "the first copy is on the hidden card");
    assert.equal(await page.$eval('[data-on="card"]', (e) => e.closest("[inert]") != null), true);
    if (listed == null) await page.$eval('[data-on="card"] [data-prov-pickable]', (e) => e.click());
    else {
      const box = await page.$eval('[data-on="list"] [data-prov-pickable]', (e) => {
        const r = e.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + 4];
      });
      await page.mouse.click(...box);
    }
    await page.waitForSelector(".prov-inspect-pop");
    // Past the end of a smooth scroll.
    await page.waitForTimeout(900);
    const left = await read(page);
    const whole = await page.evaluate(() => {
      const r = document.querySelector('[data-on="list"] [data-prov-pickable]')?.getBoundingClientRect();
      return r != null && r.top >= 0 && r.bottom <= innerHeight + 1;
    });
    await ctx.close();
    return { ...left, whole };
  };

  test(`${name}: a figure at the window's edge scrolls into view, and the tab stays`, opts, async () => {
    // 12px of the figure show; the hidden card's copy is far below the window.
    const at = await press(1600, VIEW.height - 12);
    assert.deepEqual([at.receipt, at.tab, at.slid, at.whole], [true, "chart", 0, true], JSON.stringify(at));
    assert.ok(at.down > 0 && at.down < 32, `scrolled ${at.down}px`);
  });

  test(`${name}: a copy on the hidden card, level with the window, does not count as in view`, opts, async () => {
    const at = await press(300, VIEW.height - 12);
    assert.deepEqual([at.receipt, at.tab, at.slid, at.whole], [true, "chart", 0, true], JSON.stringify(at));
  });

  test(`${name}: a figure in view scrolls nothing`, opts, async () => {
    assert.deepEqual(await press(1600, 300), { receipt: true, tab: "chart", slid: 0, down: 0, whole: true });
  });

  test(`${name}: with every copy on the hidden card, the receipt opens and nothing scrolls`, opts, async () => {
    const at = await press(1600, null);
    assert.deepEqual([at.receipt, at.tab, at.slid, at.down], [true, "chart", 0, 0], JSON.stringify(at));
  });
}
