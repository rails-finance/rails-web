// A route's pop-up open on one transaction's map (ui-jobs 954): the route
// rises above the sheet as a drawn copy, and every hook a verifier reads
// stays once, on the drawing under the sheet. A route opens from its pill,
// name or station, never its stretch, and a pop-up opens beside what was
// pressed (ui-jobs 957). In Chromium through dom-harness.mjs; skipped where
// Chromium cannot start.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, railHoverRules } from "./dom-harness.mjs";

const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
const HOOKS = [
  "data-rail-track-head",
  "data-rail-bridge",
  "data-rail-route",
  "data-rail-lane",
  "data-rail-station",
  "data-rail-pill",
  "data-rail-holder-face",
];

test("a headed route's pop-up open under the sheet: the route rises, each hook stays once", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html, js: await bundle("rail-map-popup.dom.tsx") });
    await page.waitForSelector("[data-rail-sheet]");
    const route = "surplus:wsteth";
    const headed = await page.locator(`[data-rail-route="${route}"] [data-rail-track-head]`).count();
    assert.ok(headed > 0, "Collateral surplus carries a head");
    const before = Object.fromEntries(
      await Promise.all(HOOKS.map(async (k) => [k, await page.locator(`[${k}]`).count()])),
    );
    await page.locator(`[data-rail-opener~="${route}"]`).first().dispatchEvent("click");
    await page.waitForSelector(`[data-rail-popup="route:${route}"]`);
    assert.equal(
      (await page.locator(`[data-rail-over] [data-rail-over-route="${route}"]`).count()) > 0,
      true,
      "the route rises",
    );
    // The pop-up adds its card's O13 key; nothing above the sheet carries one.
    assert.equal(
      await page.locator("[data-rail-over] [data-anatomy]").count(),
      0,
      "data-anatomy: none above the sheet",
    );
    for (const k of HOOKS) {
      assert.equal(await page.locator(`[data-rail-over] [${k}]`).count(), 0, `${k}: none above the sheet`);
      assert.equal(await page.locator(`[${k}]`).count(), before[k], `${k}: as many as with the pop-up shut`);
    }
  } finally {
    await browser.close();
  }
});

test("a raised pill's press switches the open pop-up to its route, and Escape returns focus to its name", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html, js: await bundle("rail-map-popup.dom.tsx") });
    await page.waitForSelector("[data-rail-sheet]");
    // Route A's pop-up open.
    await page.locator('[data-rail-opener~="surplus:wsteth"]').first().dispatchEvent("click");
    await page.waitForSelector('[data-rail-popup="route:surplus:wsteth"]');
    // A press on B's pill above the sheet lands on its press area under it.
    const b = "earn:wsteth";
    const box = await page.locator(`[data-rail-over-pill="${b}"] rect`).last().boundingBox();
    assert.ok(box, "B's pill above the sheet");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForSelector(`[data-rail-popup="route:${b}"]`);
    assert.equal(await page.locator('[data-rail-popup="route:surplus:wsteth"]').count(), 0, "A's pop-up gave way");
    // Escape: focus returns to B's name under the sheet, which takes the keyboard.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("[data-rail-popup]"));
    await page.waitForFunction((id) => document.activeElement?.getAttribute("data-rail-opener") === id, b);
    assert.equal(
      await page.evaluate(() => document.activeElement?.hasAttribute("data-rail-route-name")),
      true,
      "the opener is B's name",
    );
  } finally {
    await browser.close();
  }
});

// The map's hover and trace rules from globals.css, with the panel's colour.
const anchorHtml = html.replace(
  "<head></head>",
  `<head><style>:root{--surface-raised:#FFFFFF}${railHoverRules()}</style></head>`,
);
test("Bootstrap's station opens its pop-up beside it, and no stretch takes a press (ui-jobs 957)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-anchor.dom.tsx") });
    await page.waitForSelector('[data-rail-station="bootstrap"]');
    // No stretch carries a role, a tab stop or a pointer cursor.
    const live = await page.evaluate(
      () =>
        [...document.querySelectorAll("[data-rail-route] *")].filter(
          (el) =>
            el.hasAttribute("role") || el.hasAttribute("tabindex") || /cursor/.test(el.getAttribute("style") ?? ""),
        ).length,
    );
    assert.equal(live, 0, "no stretch is a control");
    await page.locator('[data-rail-station="bootstrap"]').click();
    await page.waitForSelector('[data-rail-popup="station:bootstrap"]');
    const at = await page.evaluate(() => {
      const pop = document.querySelector("[data-rail-popup]");
      const o = pop.parentElement.getBoundingClientRect();
      const s = document.querySelector('[data-rail-station="bootstrap"]').getBoundingClientRect();
      const r = document.querySelector('[data-rail-route="bootstrap"]').getBoundingClientRect();
      return {
        left: parseFloat(pop.style.left),
        top: parseFloat(pop.style.top),
        station: { left: s.left - o.left, bottom: s.bottom - o.top },
        route: { bottom: r.bottom - o.top },
      };
    });
    // Its top 6 below the station's box, its left at the station's.
    assert.ok(Math.abs(at.top - (at.station.bottom + 6)) < 1, `top ${at.top} by the station ${at.station.bottom}`);
    assert.ok(Math.abs(at.left - at.station.left) < 1, `left ${at.left} at the station ${at.station.left}`);
    assert.ok(Math.abs(at.top - (at.route.bottom + 6)) > 50, "not at the route's box");
  } finally {
    await browser.close();
  }
});

test("the parked Swap router opens its pop-up above it, inside the map (ui-jobs 957)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-anchor.dom.tsx") });
    await page.waitForSelector('[data-rail-router="parked"]');
    await page.locator('[data-rail-router="parked"]').click();
    await page.waitForSelector('[data-rail-popup="router:router"]');
    const at = await page.evaluate(() => {
      const pop = document.querySelector("[data-rail-popup]");
      const o = pop.parentElement.getBoundingClientRect();
      const r = document.querySelector('[data-rail-router="parked"]').getBoundingClientRect();
      return {
        top: parseFloat(pop.style.top),
        h: pop.offsetHeight,
        routerTop: r.top - o.top,
        routerLeft: r.left - o.left,
        left: parseFloat(pop.style.left),
      };
    });
    assert.ok(at.top >= 8, `inside the map's top: ${at.top}`);
    assert.ok(
      Math.abs(at.top + at.h - (at.routerTop - 6)) < 1,
      `its foot 6 above the router: ${at.top + at.h} by ${at.routerTop}`,
    );
    assert.ok(Math.abs(at.left - Math.max(8, at.routerLeft)) < 1, `left at the router's: ${at.left}`);
  } finally {
    await browser.close();
  }
});

test("a station that opens an untouched route says its status once (ui-jobs 957)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-anchor.dom.tsx") });
    await page.waitForSelector('[data-rail-station="floor-loan"][data-rail-opener="floor-loan"]');
    await page.locator('[data-rail-station="floor-loan"]').click();
    await page.waitForSelector('[data-rail-popup="station:floor-loan"]');
    const text = await page.locator("[data-rail-popup]").innerText();
    assert.match(text, /This address did not use this route\./);
    assert.doesNotMatch(text, /not touched/, "no status line over the sentence");
    assert.equal(text.match(/Floor Loan/g)?.length, 1, "the route's name once, in the title");
  } finally {
    await browser.close();
  }
});

// The trace (ui-jobs 958): after a pause on a control, what it belongs to
// stays lit and the rest of the drawing dims to half; leaving ends it.
const TRACE_WAIT = 400;
/** The svg's direct children that dim: everything but the loop, the
 *  wallet's face, the zones and the defs. */
const traceState = (page) =>
  page.evaluate(() => {
    const svg = document.querySelector("[data-rail-svg]");
    const kids = [...svg.children].filter(
      (el) =>
        !["defs", "style"].includes(el.tagName.toLowerCase()) &&
        !el.matches("[data-rail-zone], [data-rail-loop], [data-rail-holder]"),
    );
    const op = (el) => Number(getComputedStyle(el).opacity);
    const describe = (el) =>
      [
        "data-rail-route",
        "data-rail-station",
        "data-rail-lane",
        "data-rail-pill",
        "data-rail-router",
        "data-rail-route-name",
        "data-rail-junction",
      ]
        .filter((a) => el.hasAttribute(a) || el.querySelector(`[${a}]`))
        .map((a) => `${a}=${el.getAttribute(a) ?? el.querySelector(`[${a}]`).getAttribute(a)}`)[0] ?? el.tagName;
    return {
      trace: svg.getAttribute("data-rail-trace"),
      lit: kids.filter((el) => el.hasAttribute("data-rail-lit")).map(describe),
      litOpacity: kids.filter((el) => el.hasAttribute("data-rail-lit")).map(op),
      dimOpacity: kids.filter((el) => !el.hasAttribute("data-rail-lit")).map(op),
    };
  });

test("hover traces: Bootstrap's pill, the Bonding curve's station and the Swap router; it ends on leave (ui-jobs 958)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-anchor.dom.tsx") });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForSelector('[data-rail-pill="bootstrap"]');
    const cases = [
      [
        '[data-rail-pill="bootstrap"]',
        "route:bootstrap",
        ["data-rail-route=bootstrap", "data-rail-station=bootstrap", "data-rail-pill=bootstrap"],
      ],
      [
        '[data-rail-station="curve"] circle',
        "station:curve",
        [
          "data-rail-route=mint-burn",
          "data-rail-station=curve",
          "data-rail-station=fee-router",
          "data-rail-lane=fees",
          "data-rail-lane=burn-rebuy",
        ],
      ],
      [
        '[data-rail-router="parked"]',
        "router",
        [
          "data-rail-router=parked",
          "data-rail-route=mint-burn",
          "data-rail-route=peg-swap:usdp",
          "data-rail-route=convert",
          "data-rail-station=curve",
          "data-rail-station=polar",
        ],
      ],
    ];
    for (const [sel, key, want] of cases) {
      await page.hover(sel);
      // Not before the pause.
      assert.equal((await traceState(page)).trace, null, `${key}: no trace at once`);
      await page.waitForFunction(
        (k) => document.querySelector("[data-rail-svg]").getAttribute("data-rail-trace") === k,
        key,
        { timeout: TRACE_WAIT * 5 },
      );
      const st = await traceState(page);
      for (const w of want) assert.ok(st.lit.includes(w), `${key}: ${w} lit (${st.lit.join(", ")})`);
      assert.ok(!st.lit.includes("data-rail-route=lock"), `${key}: vePOLAR's Lock dims`);
      assert.ok(
        st.litOpacity.every((o) => o === 1),
        `${key}: what is lit keeps its opacity`,
      );
      assert.ok(
        st.dimOpacity.length > 10 && st.dimOpacity.every((o) => o === 0.5),
        `${key}: the rest at half (${st.dimOpacity.join(",")})`,
      );
      // Leaving ends it at once.
      await page.mouse.move(2, 2);
      const off = await traceState(page);
      assert.equal(off.trace, null, `${key}: ends on leave`);
      assert.ok(
        off.dimOpacity.every((o) => o === 1),
        `${key}: nothing dims after`,
      );
    }
    // The pill answers the pointer: its face takes its line's tint.
    await page.hover('[data-rail-pill="bootstrap"]');
    const fill = await page.evaluate(
      () => getComputedStyle(document.querySelector('[data-rail-pill="bootstrap"] [data-rail-pill-face]')).fill,
    );
    assert.notEqual(fill, "rgb(255, 255, 255)", `the pill's tint: ${fill}`);
  } finally {
    await browser.close();
  }
});

test("keyboard focus traces as hover does, and blur ends it; an open pop-up holds the map (ui-jobs 958)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-anchor.dom.tsx") });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForSelector('[data-rail-station="curve"]');
    // Tab onto the controls until the Bonding curve's station has focus.
    let at = null;
    for (let i = 0; i < 60 && at !== "curve"; i++) {
      await page.keyboard.press("Tab");
      at = await page.evaluate(() => document.activeElement?.getAttribute("data-rail-station"));
    }
    assert.equal(at, "curve", "the station takes focus by Tab");
    await page.waitForFunction(
      () => document.querySelector("[data-rail-svg]").getAttribute("data-rail-trace") === "station:curve",
    );
    const st = await traceState(page);
    assert.ok(st.lit.includes("data-rail-lane=fees"), "a flow ending there lit");
    // The station's ring thickens a step under focus.
    const ring = await page.evaluate(
      () => getComputedStyle(document.querySelector('[data-rail-station="curve"] [data-rail-ring]')).strokeWidth,
    );
    assert.equal(ring, "4px");
    // Enter opens its pop-up: the trace ends and hover traces nothing while open.
    await page.keyboard.press("Enter");
    await page.waitForSelector('[data-rail-popup="station:curve"]');
    assert.equal((await traceState(page)).trace, null, "the pop-up ends the trace");
    await page.hover('[data-rail-pill="bootstrap"]', { force: true });
    await page.waitForTimeout(TRACE_WAIT);
    assert.equal((await traceState(page)).trace, null, "no trace while a pop-up is open");
    // Escape hands focus back to the station; Tab away blurs it and ends its trace.
    await page.mouse.move(2, 2);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("[data-rail-popup]"));
    await page.keyboard.press("Tab");
    await page.waitForFunction(() => document.activeElement?.getAttribute("data-rail-station") !== "curve");
    const next = await page.evaluate(() => document.activeElement?.getAttribute("data-rail-trace-key"));
    const after = await traceState(page);
    assert.notEqual(after.trace, "station:curve", "blur ends the station's trace");
    if (!next) assert.equal(after.trace, null);
  } finally {
    await browser.close();
  }
});

test("one transaction's map traces nothing under the pointer (ui-jobs 958)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html, js: await bundle("rail-map-popup.dom.tsx") });
    await page.waitForSelector("[data-rail-sheet]");
    const name = page.locator('[data-rail-opener~="earn:wsteth"]').first();
    await name.hover({ force: true });
    await page.waitForTimeout(TRACE_WAIT);
    assert.equal(
      await page.evaluate(() => document.querySelector("[data-rail-svg]").getAttribute("data-rail-trace")),
      null,
    );
  } finally {
    await browser.close();
  }
});
