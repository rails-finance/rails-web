// A receipt opened on a figure in a modal layer (prov-inspector.tsx,
// `useReceiptDialog`; ui-jobs 1305), in Chromium and WebKit with the page's
// styles: the phone's event view, a phone sheet, the side panel filling the
// window, and a modal that declares nothing but `aria-modal`. The receipt is
// drawn in the layer and stays put while the layer is dragged, Tab stays in the
// layer, Escape closes the receipt and then the layer, a drag in the receipt
// moves nothing under it, and Back, a swipe and the drag to close work with a
// receipt open and without.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [chromium, webkit, SCRIPT, css] = await Promise.all([
  launch(),
  launch("webkit"),
  bundle("receipt-in-layers.dom.tsx"),
  stylesheet([
    "../components/shared/event-view.tsx",
    "../components/shared/mobile-sheet.tsx",
    "../components/shared/pane-full.tsx",
    "../components/shared/prov-inspector.tsx",
    "../components/shared/provenance.tsx",
  ]),
]);
after(() => Promise.all([chromium?.close(), webkit?.close()]));

const RECEIPT = ".prov-inspect-pop";
const PHONE = { width: 390, height: 780 };
const LAYERS = {
  view: { layer: '[data-event-view="open"]', viewport: PHONE },
  sheet: { layer: '[role="dialog"][aria-label="A sheet"]', viewport: PHONE },
  live: { layer: '[role="dialog"][aria-label="A sheet"]:not([aria-modal])', viewport: PHONE },
  full: { layer: "[data-pane-full]", viewport: { width: 1280, height: 800 } },
  new: { layer: "[data-new]", viewport: PHONE },
};

const settle = (page, ms = 60) => page.waitForTimeout(ms);
const press = async (page, key) => {
  await page.keyboard.press(key);
  await settle(page);
};
const open = async (engine, name, js = SCRIPT) => {
  const { layer, viewport } = LAYERS[name];
  const { ctx, page } = await openPage(engine, { html: shell(css), js, viewport });
  await page.evaluate((n) => window.t.mount(n), name);
  await page.focus("[data-open]");
  await press(page, "Enter");
  await page.waitForSelector(layer);
  await settle(page, 400);
  return { ctx, page, layer, figure: `${layer} [data-prov-pickable]` };
};
const openReceipt = async (page, figure) => {
  await page.focus(figure);
  await press(page, "Enter");
  await page.waitForSelector(RECEIPT);
};
/** Where the receipt is, whether it is the thing on top there, and what has the focus. */
const read = (page, layer) =>
  page.evaluate(
    ([RECEIPT, layer]) => {
      const el = document.querySelector(RECEIPT);
      const at = document.activeElement;
      const r = el?.getBoundingClientRect();
      const inside = (x, y) => el.contains(document.elementFromPoint(x, y));
      return {
        inLayer: el?.closest(layer) != null,
        box: r && [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
        whole:
          r != null &&
          r.top >= 0 &&
          r.bottom <= innerHeight + 1 &&
          inside(r.left + 12, r.top + 12) &&
          inside(r.right - 12, r.bottom - 12),
        focus:
          at === el ? "receipt" : at?.matches("[data-prov-pickable]") ? "figure" : at?.closest(layer) ? "layer" : "out",
        layer: document.querySelector(layer) != null,
        shift: document.querySelector(layer)?.getBoundingClientRect().top ?? null,
      };
    },
    [RECEIPT, layer],
  );
/** The place among the layer's stops, by the page's order, each Tab lands on:
 *  once round from the first, and once back. */
const walk = async (page, layer, press) => {
  const at = () =>
    page.evaluate((layer) => {
      const el = document.querySelector(layer);
      const stops = [...el.querySelectorAll("button, [href], input, [tabindex]")].filter(
        (f) =>
          !f.disabled && f.tabIndex >= 0 && f.getClientRects().length && getComputedStyle(f).visibility !== "hidden",
      );
      return [stops.length, stops.indexOf(document.activeElement)];
    }, layer);
  await page.focus(".prov-inspect-pop");
  // On from the receipt to the layer's first stop.
  const [count] = await at();
  for (let i = 0; i <= count && (await at())[1] !== 0; i++) await press(page, "Tab");
  const forward = [(await at())[1]];
  for (let i = 0; i < count; i++) forward.push((await press(page, "Tab"), (await at())[1]));
  const back = [];
  for (let i = 0; i < count; i++) back.push((await press(page, "Shift+Tab"), (await at())[1]));
  return { count, forward, back };
};
/** A finger down on `on`, moved by each step, and lifted unless `hold`. */
const drag = (page, on, steps, hold = false) =>
  page.evaluate(
    ([on, steps, hold]) => {
      const el = document.querySelector(on);
      const r = el.getBoundingClientRect();
      const from = { clientX: r.left + r.width / 2, clientY: Math.min(r.top + r.height / 2, innerHeight - 20) };
      let refused = false;
      const send = (type, [dx, dy]) => {
        const t = { clientX: from.clientX + dx, clientY: from.clientY + dy };
        const e = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
          touches: type === "touchend" ? [] : [t],
          changedTouches: [t],
        });
        el.dispatchEvent(e);
        refused ||= e.defaultPrevented;
      };
      send("touchstart", [0, 0]);
      for (const s of steps) send("touchmove", s);
      if (!hold) send("touchend", steps.at(-1));
      return refused;
    },
    [on, steps, hold],
  );

for (const [engineName, engine] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
]) {
  const opts = { skip: engine ? false : `no ${engineName}` };
  for (const name of Object.keys(LAYERS))
    test(
      `${engineName}, ${name}: the receipt is in the layer, whole, and Tab and Escape go round it`,
      opts,
      async () => {
        const { ctx, page, layer, figure } = await open(engine, name);
        await openReceipt(page, figure);
        const at = await read(page, layer);
        assert.deepEqual([at.inLayer, at.whole, at.focus], [true, true, "receipt"], JSON.stringify(at));
        // Round a modal, every stop once, in order and back. A live sheet leaves
        // Tab to the browser, which goes on out of it.
        if (name !== "live") {
          const { count, forward, back } = await walk(page, layer, press);
          assert.ok(count > 3, `${count} stops`);
          const all = [...Array(count).keys()];
          assert.deepEqual(forward, [...all, 0]);
          assert.deepEqual(back, [...all].reverse());
        } else if (engineName === "Chromium") {
          await press(page, "Tab");
          assert.equal((await read(page, layer)).focus, "layer", "the receipt's first control");
          let out = false;
          for (let i = 0; i < 20 && !out; i++) {
            await press(page, "Tab");
            out = (await read(page, layer)).focus === "out";
          }
          assert.ok(out, "Tab leaves a sheet the page stays in use behind");
        }
        // The class modal opens over the receipt.
        await page.focus(`${RECEIPT} .prov-rrow-dots`);
        await press(page, "Enter");
        const over = await page.evaluate(() => {
          const m = document.querySelector('[aria-modal="true"][data-prov-chrome]');
          const r = m.querySelector("button").getBoundingClientRect();
          return m.contains(document.activeElement) && m.contains(document.elementFromPoint(r.left + 5, r.top + 5));
        });
        assert.equal(over, true, "the class modal is on top and has the focus");
        await press(page, "Escape");
        await press(page, "Escape");
        const shut = await read(page, layer);
        assert.deepEqual([shut.box, shut.focus, shut.layer], [undefined, "figure", true]);
        if (name !== "new") {
          await press(page, "Escape");
          await settle(page, 700);
          assert.equal((await read(page, layer)).layer, false);
        }
        await ctx.close();
      },
    );

  test(
    `${engineName}: dragged, the event view moves and the receipt does not; let go, it goes back`,
    opts,
    async () => {
      const { ctx, page, layer, figure } = await open(engine, "view");
      await openReceipt(page, figure);
      const was = await read(page, layer);
      await drag(
        page,
        "[data-event-view-head]",
        [
          [0, 20],
          [0, 60],
        ],
        true,
      );
      const held = await read(page, layer);
      assert.equal(held.shift, was.shift + 60);
      assert.deepEqual([held.box, held.whole], [was.box, true]);
      await page.evaluate(() =>
        document.querySelector("[data-event-view-head]").dispatchEvent(new Event("touchcancel", { bubbles: true })),
      );
      await settle(page, 400);
      assert.deepEqual([(await read(page, layer)).shift, (await read(page, layer)).box], [was.shift, was.box]);
      await ctx.close();
    },
  );

  test(
    `${engineName}: a drag in the receipt scrolls it, and neither moves nor closes the event view`,
    opts,
    async () => {
      const { ctx, page, layer, figure } = await open(engine, "view");
      await openReceipt(page, figure);
      const was = await read(page, layer);
      for (const by of [
        [0, 200],
        [-200, 0],
      ]) {
        assert.equal(
          await drag(page, `${RECEIPT} .prov-inspect-body`, [[by[0] / 4, by[1] / 4], by]),
          false,
          "not refused, so it scrolls",
        );
        await settle(page);
        assert.deepEqual(await read(page, layer), was);
      }
      assert.match(await page.innerText("[data-event-view-head]"), /Event 1/);
      await ctx.close();
    },
  );

  for (const receipt of [true, false])
    test(
      `${engineName}: with ${receipt ? "a" : "no"} receipt open, a swipe, the drag down and Back work`,
      opts,
      async () => {
        const { ctx, page, layer, figure } = await open(engine, "view");
        const gone = async () => {
          const at = await page.evaluate(() => [
            document.querySelector(".prov-inspect-pop") != null,
            window.t.pinned(),
          ]);
          assert.deepEqual(at, [false, false], "no receipt is left behind");
        };
        await page.click("[data-tab]");
        await page.evaluate(() => (document.querySelector("[data-event-view-scroll]").scrollTop = 90));
        if (receipt) await openReceipt(page, figure);
        assert.equal(await page.$eval("[data-event-view-scroll]", (e) => e.scrollTop), 90, "the scroll is kept");
        await drag(page, `${layer} [data-figure]`, [
          [-40, 0],
          [-200, 0],
        ]);
        await settle(page, 400);
        assert.match(await page.innerText("[data-event-view-head]"), /Event 2/);
        assert.equal(await page.getAttribute("[data-tab]", "data-tab"), "debt");
        assert.equal(await page.$eval("[data-event-view-scroll]", (e) => e.scrollTop), 90);
        await gone();
        if (receipt) await openReceipt(page, figure);
        await page.evaluate(() => history.back());
        await page.waitForSelector('[data-event-view="shut"]', { state: "attached" });
        await settle(page);
        await gone();
        await page.click("[data-open]");
        await page.waitForSelector(layer);
        await settle(page, 400);
        if (receipt) await openReceipt(page, figure);
        // Only a drag from the top of the scroll closes the view.
        await page.evaluate(() => (document.querySelector("[data-event-view-scroll]").scrollTop = 0));
        await drag(page, "[data-event-view-head]", [
          [0, 40],
          [0, 260],
        ]);
        await page.waitForSelector('[data-event-view="shut"]', { state: "attached" });
        await settle(page);
        await gone();
        await ctx.close();
      },
    );

  for (const receipt of [true, false])
    test(
      `${engineName}: with ${receipt ? "a" : "no"} receipt open, a sheet's handle and Back close it`,
      opts,
      async () => {
        const { ctx, page, layer, figure } = await open(engine, "sheet");
        const handle = async (dy, lift) => {
          const b = await page.locator("[data-sheet-handle]").boundingBox();
          await page.mouse.move(b.x + b.width / 2, b.y + 8);
          await page.mouse.down();
          await page.mouse.move(b.x + b.width / 2, b.y + 8 + dy, { steps: 4 });
          if (lift) await page.mouse.up();
          await settle(page);
        };
        if (receipt) {
          await openReceipt(page, figure);
          // The receipt, a sheet itself, may cover the handle: the drag is the sheet's own then.
          const was = await read(page, layer);
          await page.evaluate((s) => (document.querySelector(s).style.translate = "0 50px"), layer);
          assert.deepEqual((await read(page, layer)).box, was.box);
          await page.evaluate((s) => (document.querySelector(s).style.translate = ""), layer);
        } else {
          await handle(40, true);
          await settle(page, 400);
          assert.equal((await read(page, layer)).layer, true, "a short drag goes back");
          await handle(120, true);
          await page.waitForSelector(layer, { state: "detached" });
          await page.click("[data-open]");
          await page.waitForSelector(layer);
          await settle(page, 400);
        }
        await page.evaluate(() => history.back());
        await page.waitForSelector(layer, { state: "detached" });
        await settle(page);
        assert.equal(await page.evaluate(() => window.t.pinned()), false);
        await ctx.close();
      },
    );

  test(`${engineName}: the side panel filled by Back or its button with a receipt open`, opts, async () => {
    const { ctx, page, layer, figure } = await open(engine, "full");
    await openReceipt(page, figure);
    await page.evaluate(() => history.back());
    await page.waitForSelector(layer, { state: "detached" });
    await settle(page);
    // The figure still stands on the page, so its receipt does too, drawn over it.
    assert.deepEqual(
      await page.evaluate(() => {
        const el = document.querySelector(".prov-inspect-pop");
        return [el.parentElement === document.body, el.getClientRects().length > 0, el.hasAttribute("popover")];
      }),
      [true, true, false],
    );
    await press(page, "Escape");
    assert.equal(await page.$(RECEIPT), null);
    await ctx.close();
  });

  // Safari before 17: a layer that slides would take the receipt with it.
  test(`${engineName}: without a top layer, a sliding layer's receipt is drawn on the page, whole`, opts, async () => {
    const { ctx, page, layer, figure } = await open(
      engine,
      "new",
      `delete HTMLElement.prototype.showPopover;${SCRIPT}`,
    );
    await openReceipt(page, figure);
    const at = await read(page, layer);
    assert.deepEqual([at.inLayer, at.whole], [false, true]);
    await ctx.close();
  });
}
