// A route's pop-up open on one transaction's map (ui-jobs 954): the route
// rises above the sheet as a drawn copy, and every hook a verifier reads
// stays once, on the drawing under the sheet. A route opens from its count,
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
  "data-rail-count",
  "data-rail-mark",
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

test("a raised count's press switches the open pop-up to its route, and Escape returns focus to its name", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html, js: await bundle("rail-map-popup.dom.tsx") });
    await page.waitForSelector("[data-rail-sheet]");
    // Route A's pop-up open.
    await page.locator('[data-rail-opener~="surplus:wsteth"]').first().dispatchEvent("click");
    await page.waitForSelector('[data-rail-popup="route:surplus:wsteth"]');
    // A press on B's count above the sheet lands on its press area under it.
    const b = "earn:wsteth";
    const box = await page.locator(`[data-rail-over-count="${b}"] rect`).first().boundingBox();
    assert.ok(box, "B's count above the sheet");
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

// The map's hover rules from globals.css, with the page canvas's colour.
const anchorHtml = html.replace(
  "<head></head>",
  `<head><style>:root{--surface-raised:#FFFFFF;--background:#FAFAFA;--focus-ring:rgba(59, 130, 246, 0.4)}${railHoverRules()}</style></head>`,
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

// A control's answer to hover and keyboard focus (ui-jobs 958, 960, 961): a
// count's pill fills in its ink, a station's ring thickens a step, and
// nothing else on the map changes.
const look = (page) =>
  page.evaluate(() => {
    const css = (sel, k) => getComputedStyle(document.querySelector(sel))[k];
    return {
      count: css('[data-rail-count="bootstrap"] [data-rail-pill-shape]', "fill"),
      ring: css('[data-rail-station="curve"] [data-rail-ring]', "strokeWidth"),
      // Every piece of the drawing whose opacity is not 1.
      dimmed: [...document.querySelectorAll("[data-rail-svg] *")].filter((el) => getComputedStyle(el).opacity !== "1")
        .length,
    };
  });

test("hover: Bootstrap's count's pill fills in its ink, from its count or its circle, a station's ring thickens, nothing dims, and it clears on leave (ui-jobs 958, 960, 961)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-anchor.dom.tsx") });
    await page.waitForSelector('[data-rail-count="bootstrap"]');
    const rest = await look(page);
    // At rest the pill is the canvas's colour; under the pointer its ink.
    const ink = await page.evaluate(() =>
      getComputedStyle(document.querySelector('[data-rail-count="bootstrap"] [data-rail-pill]')).getPropertyValue(
        "--rail-pill-ink",
      ),
    );
    assert.ok(ink.trim(), "the pill carries its route's ink");
    assert.equal(rest.count, "rgb(250, 250, 250)", "at rest the pill is the canvas's colour");
    assert.equal(rest.ring, "3px");
    await page.hover('[data-rail-count="bootstrap"]');
    const count = await look(page);
    assert.notEqual(count.count, rest.count, "under the pointer it fills in its ink");
    const text = await page.evaluate(
      () => getComputedStyle(document.querySelector('[data-rail-count="bootstrap"] [data-rail-pill-text]')).fill,
    );
    assert.equal(text, "rgb(250, 250, 250)", "its figures in the canvas's colour");
    assert.equal(count.ring, "3px", "the station is untouched");
    assert.equal(count.dimmed, rest.dimmed, "no opacity changes");
    // The circle under it is part of the count's press area (ui-jobs 960):
    // the pointer there gives the count's answer.
    await page.mouse.move(2, 2);
    const c = await page.locator('[data-rail-marks="bootstrap"] [data-rail-mark]').first().boundingBox();
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    assert.equal((await look(page)).count, count.count, "the marker's circle: the count's answer");
    await page.hover('[data-rail-station="curve"] circle');
    const station = await look(page);
    assert.equal(station.ring, "4px", "the ring a step thicker");
    assert.equal(station.count, rest.count, "the count back at rest");
    assert.equal(station.dimmed, rest.dimmed, "no opacity changes");
    await page.mouse.move(2, 2);
    assert.deepEqual(await look(page), rest, "it clears on leave");
  } finally {
    await browser.close();
  }
});

test("keyboard focus gives the hover's look (ui-jobs 958)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-anchor.dom.tsx") });
    await page.waitForSelector('[data-rail-count="bootstrap"]');
    await page.hover('[data-rail-count="bootstrap"]');
    const hovered = (await look(page)).count;
    await page.mouse.move(2, 2);
    const tabTo = async (attr, id) => {
      for (let i = 0; i < 80; i++) {
        await page.keyboard.press("Tab");
        if (await page.evaluate(([a, v]) => document.activeElement?.getAttribute(a) === v, [attr, id])) return;
      }
      assert.fail(`${attr}=${id} takes focus by Tab`);
    };
    await tabTo("data-rail-opener", "bootstrap");
    assert.equal((await look(page)).count, hovered, "the filled pill under focus");
    // And a ring about the count and its marker, as a map button's (ui-jobs 960).
    const ring = () =>
      page.evaluate(
        () => getComputedStyle(document.querySelector('[data-rail-opener="bootstrap"] [data-rail-count-ring]')).stroke,
      );
    assert.equal(await ring(), "rgba(59, 130, 246, 0.4)", "the focus ring");
    await tabTo("data-rail-station", "curve");
    assert.equal(await ring(), "rgba(0, 0, 0, 0)", "no ring once focus leaves");
    const at = await look(page);
    assert.equal(at.ring, "4px", "the ring under focus");
    assert.equal(at.count, "rgb(250, 250, 250)", "the count at rest once focus leaves");
  } finally {
    await browser.close();
  }
});

test("a route's pop-up mirrors its markers: a section each with its glyph and count, the router's share, the timeline (ui-jobs 960)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-anchor.dom.tsx") });
    await page.waitForSelector('[data-rail-opener~="peg-swap:usdp"]');
    await page.locator('[data-rail-opener~="peg-swap:usdp"]').first().dispatchEvent("click");
    await page.waitForSelector('[data-rail-popup="route:peg-swap:usdp"]');
    const pop = await page.evaluate(() => {
      const p = document.querySelector("[data-rail-popup]");
      return {
        sections: [...p.querySelectorAll("[data-rail-popup-section]")].map((s) => ({
          kind: s.getAttribute("data-rail-popup-section"),
          head: s.querySelector("p").textContent,
          pill: s.querySelector("p [data-rail-pill]")?.textContent,
          glyph: s.querySelector("[data-rail-glyph]")?.getAttribute("aria-hidden"),
          fill: s.querySelector("[data-rail-glyph] circle")?.getAttribute("fill"),
          flows: [...s.querySelectorAll("[data-map-flow]")].map((f) => ({
            words: f.getAttribute("data-map-flow"),
            assets: [...f.querySelectorAll("[data-map-symbol]")].map((x) => x.textContent),
          })),
        })),
        router: p.querySelector("[data-rail-popup-router]")?.textContent,
        link: p.querySelector("[data-rail-popup-timeline]")?.textContent,
        text: p.textContent,
        surface: [p.style.background, p.style.borderColor],
      };
    });
    // A swap's two legs stay in its section: a mint sent pETH and received
    // USDp, a redemption the other way.
    assert.deepEqual(pop.sections, [
      {
        kind: "to",
        head: "Swaps that minted USDp1",
        pill: "1",
        glyph: "true",
        fill: "var(--rail-market-usdp-mark)",
        flows: [
          { words: "sent", assets: ["pETH"] },
          { words: "received", assets: ["USDp"] },
        ],
      },
      {
        kind: "from",
        head: "Swaps that redeemed USDp2",
        pill: "2",
        glyph: "true",
        fill: "var(--rail-market-usdp-mark)",
        flows: [
          { words: "sent", assets: ["USDp"] },
          { words: "received", assets: ["pETH"] },
        ],
      },
    ]);
    assert.equal(pop.router, "All via Swap router");
    assert.equal(pop.link, "Open in the timeline →");
    // The app's tooltip surface, which lifts off the map's canvas.
    assert.deepEqual(pop.surface, ["var(--rb-tooltip-bg)", "var(--rb-tooltip-border)"]);
    // Said once: no count line over the sections, and no "tx".
    assert.doesNotMatch(pop.text, /transactions|\btx\b/);
  } finally {
    await browser.close();
  }
});

test("under the sheet, a route with no opener hands focus back to the map when its pop-up closes (ui-jobs 960)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html, js: await bundle("rail-map-popup.dom.tsx") });
    await page.waitForSelector("[data-rail-sheet]");
    // Earn's name is its opener under the sheet; with that taken away it has
    // none, as a route with no name or station.
    const b = "earn:wsteth";
    await page.evaluate((id) => {
      for (const el of document.querySelectorAll(`[data-rail-opener~="${id}"]`)) el.removeAttribute("data-rail-opener");
    }, b);
    assert.equal(await page.locator(`[data-rail-opener~="${b}"]`).count(), 0, "no opener");
    // A press on its circle above the sheet lands on its press area under it.
    const c = await page.locator(`[data-rail-over-marks="${b}"] circle`).first().boundingBox();
    assert.ok(c, "its marker above the sheet");
    await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
    await page.waitForSelector(`[data-rail-popup="route:${b}"]`);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("[data-rail-popup]"));
    await page.waitForFunction(() => document.activeElement !== document.querySelector("[data-rail-popup]"));
    assert.equal(
      await page.evaluate(() => document.activeElement?.hasAttribute("data-rail-svg")),
      true,
      "focus is on the map, not the document",
    );
  } finally {
    await browser.close();
  }
});

test("a map pop-up's amounts sit one to a row: the pools' three tokens sent and two LP tokens received (ui-jobs 961)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-anchor.dom.tsx") });
    await page.waitForSelector('[data-rail-opener~="pools"]');
    await page.locator('[data-rail-opener~="pools"]').first().dispatchEvent("click");
    await page.waitForSelector('[data-rail-popup="route:pools"]');
    const flows = await page.evaluate(() =>
      [...document.querySelectorAll("[data-rail-popup] [data-map-flow]")].map((f) => ({
        words: f.getAttribute("data-map-flow"),
        tops: [...f.querySelectorAll("[data-map-amount]")].map((a) => Math.round(a.getBoundingClientRect().top)),
      })),
    );
    const two = flows.filter((f) => f.tops.length > 1);
    assert.ok(two.length >= 2, `a sent and a received line with two amounts: ${JSON.stringify(flows)}`);
    for (const f of two)
      for (let i = 1; i < f.tops.length; i++)
        assert.ok(f.tops[i] > f.tops[i - 1], `${f.words}: amount ${i} on its own row (${f.tops})`);
  } finally {
    await browser.close();
  }
});
