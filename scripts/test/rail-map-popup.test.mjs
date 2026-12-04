// A pop-up open on one transaction's map (ui-jobs 954): its route rises
// above the sheet as a drawn copy, and every hook a verifier reads stays
// once. A route opens from its count, or where it has none its station
// says its state, never its stretch, and a pop-up opens beside what was
// pressed (ui-jobs 957, 961). In Chromium through dom-harness.mjs; skipped where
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

test("a headed route's station pop-up open under the sheet: the route rises, each hook stays once", async (t) => {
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
    // Not in this transaction, it opens from its station (ui-jobs 961),
    // whose pop-up raises it.
    await page.locator(`[data-rail-opener~="${route}"]`).first().dispatchEvent("click");
    await page.waitForSelector(`[data-rail-popup="station:coll-surplus"]`);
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

test("the transaction's count above the sheet is its route's control: a press switches the open pop-up to it, and Escape returns focus to it (ui-jobs 961)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html, js: await bundle("rail-map-popup.dom.tsx") });
    await page.waitForSelector("[data-rail-sheet]");
    // A station's pop-up open.
    await page.locator('[data-rail-opener~="surplus:wsteth"]').first().dispatchEvent("click");
    await page.waitForSelector('[data-rail-popup="station:coll-surplus"]');
    // A press on Earn's count, above the sheet.
    const b = "earn:wsteth";
    const count = page.locator(`[data-rail-count="${b}"]`).first();
    assert.equal(await count.evaluate((el) => !!el.closest("[data-rail-over]")), false, "outside the drawn layer");
    const box = await count.boundingBox();
    assert.ok(box, "Earn's count above the sheet");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForSelector(`[data-rail-popup="route:${b}"]`);
    assert.equal(await page.locator('[data-rail-popup="station:coll-surplus"]').count(), 0, "the station's gave way");
    // Its modal shows this transaction's amounts in the sections' layout.
    assert.ok((await page.locator("[data-rail-modal] [data-rail-popup-section] [data-map-amount]").count()) > 0);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("[data-rail-popup]"));
    await page.waitForFunction((id) => document.activeElement?.getAttribute("data-rail-opener") === id, b);
    assert.equal(
      await page.evaluate(() => document.activeElement?.hasAttribute("data-rail-count")),
      true,
      "the opener is Earn's count",
    );
  } finally {
    await browser.close();
  }
});

test("a used route's station pop-up describes its mechanism alone: no route line, contract link or status (ui-jobs 961)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html, js: await bundle("rail-map-anchor.dom.tsx") });
    await page.waitForSelector('[data-rail-station="curve"]');
    assert.equal(await page.locator('[data-rail-station="curve"][data-rail-opener]').count(), 0, "not an opener");
    await page.locator('[data-rail-station="curve"]').dispatchEvent("click");
    await page.waitForSelector('[data-rail-popup="station:curve"]');
    const pop = await page.evaluate(() => {
      const p = document.querySelector("[data-rail-popup]");
      return {
        text: p.innerText,
        links: p.querySelectorAll("a").length,
        routes: p.querySelectorAll("[data-rail-popup-route]").length,
      };
    });
    assert.match(pop.text, /Mints pETH for WETH and burns it back for WETH from its reserve\./);
    assert.doesNotMatch(pop.text, /transactions|Swap router|Mint & burn|↗/);
    assert.deepEqual([pop.links, pop.routes], [0, 0]);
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

test("a route's count opens its modal: a section per direction with its glyph and count's pill, the router's share, the timeline (ui-jobs 960, 961)", async (t) => {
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
    // The app's modal surface (ui-jobs 961).
    assert.equal(pop.surface[0], "var(--surface-overlay)");
    // Said once: no count line over the sections, and no "tx".
    assert.doesNotMatch(pop.text, /transactions|\btx\b/);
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

test("the route modal: opened from the count, a modal dialog over the page, Tab held inside it, and Escape or Close returns focus to the count (ui-jobs 961)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-anchor.dom.tsx") });
    const id = "peg-swap:usdp";
    await page.waitForSelector(`[data-rail-opener="${id}"][data-rail-count]`, { state: "attached" });
    // From the keyboard: Tab to the count, Enter.
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Tab");
      if (await page.evaluate((x) => document.activeElement?.getAttribute("data-rail-opener") === x, id)) break;
    }
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute("data-rail-count")), true, "the count");
    await page.keyboard.press("Enter");
    await page.waitForSelector(`[data-rail-modal] [data-rail-popup="route:${id}"]`);
    const modal = await page.evaluate(() => {
      const d = document.querySelector("[data-rail-popup]");
      return {
        modal: d.getAttribute("aria-modal"),
        role: d.getAttribute("role"),
        label: d.getAttribute("aria-label"),
        inMap: !!d.closest("[data-rail-map]"),
        focused: d.contains(document.activeElement),
        sections: [...d.querySelectorAll("[data-rail-popup-section]")].map((x) =>
          x.getAttribute("data-rail-popup-section"),
        ),
        router: d.querySelector("[data-rail-popup-router]")?.textContent,
        anatomy: d.getAttribute("data-anatomy"),
      };
    });
    assert.deepEqual(modal, {
      modal: "true",
      role: "dialog",
      label: "Peg swap · USDp market",
      inMap: false,
      focused: true,
      sections: ["to", "from"],
      router: "All via Swap router",
      anatomy: "O13.11",
    });
    // Tab and Shift+Tab stay inside it.
    for (const key of ["Tab", "Tab", "Tab", "Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab"]) {
      await page.keyboard.press(key);
      assert.equal(
        await page.evaluate(() => document.querySelector("[data-rail-popup]").contains(document.activeElement)),
        true,
        `${key}: focus stays in the modal`,
      );
    }
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("[data-rail-modal]"));
    await page.waitForFunction((x) => document.activeElement?.getAttribute("data-rail-opener") === x, id);
    // Close does the same, from the pointer.
    await page.locator(`[data-rail-opener="${id}"]`).dispatchEvent("click");
    await page.waitForSelector("[data-rail-modal]");
    await page.locator('[data-rail-modal] button[aria-label="Close"]').click();
    await page.waitForFunction(() => !document.querySelector("[data-rail-modal]"));
    await page.waitForFunction((x) => document.activeElement?.getAttribute("data-rail-opener") === x, id);
  } finally {
    await browser.close();
  }
});
