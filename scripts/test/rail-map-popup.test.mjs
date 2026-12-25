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
/** Scrolls to the first map and waits for it to stand still. The page's
 *  heading band (components/shared/header-band.tsx) closes its padding in the
 *  frame after a scroll. In the app's styles the band is fixed and the map
 *  does not move; with no stylesheet it is in the flow and the map moves up
 *  19px, so a press that scrolls to its target can end off it. */
const toMap = (page) =>
  page.evaluate(async () => {
    document.querySelector("[data-rail-svg]").scrollIntoView();
    // The band is placed in the first frame; the second is after it.
    for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r));
  });
async function openAnchorPage(browser) {
  const opened = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-anchor.dom.tsx") });
  await opened.page.waitForSelector("[data-rail-svg]");
  await toMap(opened.page);
  return opened;
}

test("Bootstrap's station opens its pop-up beside it, and no stretch takes a press (ui-jobs 957)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openAnchorPage(browser);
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

test("a route out of the map: a press on its arrow opens its pop-up, and keyboard focus rings the arrow (ui-jobs 967)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openAnchorPage(browser);
    const sel = '[data-rail-station="other-addresses"]';
    await page.waitForSelector(`${sel} [data-rail-arrow]`);
    const ring = () =>
      page.evaluate((s) => getComputedStyle(document.querySelector(`${s} [data-rail-arrow-ring]`)).stroke, sel);
    assert.equal(await ring(), "none", "no ring at rest");
    // Unstyled, the heading's protocol row can push the map below the fold.
    await page.locator(`${sel} [data-rail-arrow]`).scrollIntoViewIfNeeded();
    const box = await page.locator(`${sel} [data-rail-arrow]`).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForSelector('[data-rail-popup="station:other-addresses"]');
    await page.mouse.move(2, 2);
    await page.mouse.click(2, 2);
    await page.waitForFunction(() => !document.querySelector("[data-rail-popup]"));
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Tab");
      if (await page.evaluate(() => document.activeElement?.getAttribute("data-rail-station") === "other-addresses"))
        break;
    }
    assert.equal(
      await page.evaluate(() => document.activeElement?.getAttribute("aria-label")?.startsWith("open other addresses")),
      true,
      "the arrow's station takes focus by Tab, named as before",
    );
    assert.equal(await ring(), "rgba(59, 130, 246, 0.4)", "the focus ring");
  } finally {
    await browser.close();
  }
});

test("the parked Swap router opens its pop-up above it, inside the map (ui-jobs 957)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openAnchorPage(browser);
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
    const { page } = await openAnchorPage(browser);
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

/** Two animation frames, for a hover to land after the pointer moves. */
const frames = (page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

test("hover: Bootstrap's count's pill fills in its ink, from its count or its circle, a station's ring thickens, nothing dims, and it clears on leave (ui-jobs 958, 960, 961)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openAnchorPage(browser);
    await page.waitForSelector('[data-rail-count="bootstrap"]');
    // The map scrolled into view and left to settle before any pointer
    // move, so a hover's scroll cannot shift the map under the pointer; and
    // every read follows a move and two frames, the frame Chromium applies a
    // hover on.
    await page.locator('[data-rail-count="bootstrap"]').scrollIntoViewIfNeeded();
    await frames(page);
    await page.mouse.move(2, 2);
    await frames(page);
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
    await frames(page);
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
    await frames(page);
    const c = await page.locator('[data-rail-marks="bootstrap"] [data-rail-mark]').first().boundingBox();
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await frames(page);
    assert.equal((await look(page)).count, count.count, "the marker's circle: the count's answer");
    await page.hover('[data-rail-station="curve"] circle');
    await frames(page);
    const station = await look(page);
    assert.equal(station.ring, "4px", "the ring a step thicker");
    assert.equal(station.count, rest.count, "the count back at rest");
    assert.equal(station.dimmed, rest.dimmed, "no opacity changes");
    await page.mouse.move(2, 2);
    await frames(page);
    assert.deepEqual(await look(page), rest, "it clears on leave");
  } finally {
    await browser.close();
  }
});

test("keyboard focus gives the hover's look (ui-jobs 958)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openAnchorPage(browser);
    await page.waitForSelector('[data-rail-count="bootstrap"]');
    // The pill sits below the fold: scroll it in and let it settle first, as
    // the hover test does, so the hover's look is read after its transition.
    await page.locator('[data-rail-count="bootstrap"]').scrollIntoViewIfNeeded();
    await frames(page);
    await page.hover('[data-rail-count="bootstrap"]');
    await frames(page);
    const hovered = (await look(page)).count;
    await page.mouse.move(2, 2);
    await frames(page);
    const tabTo = async (attr, id) => {
      for (let i = 0; i < 80; i++) {
        await page.keyboard.press("Tab");
        if (await page.evaluate(([a, v]) => document.activeElement?.getAttribute(a) === v, [attr, id])) return;
      }
      assert.fail(`${attr}=${id} takes focus by Tab`);
    };
    await tabTo("data-rail-opener", "bootstrap");
    await frames(page);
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

test("a route's count opens its modal: its drawing by the title, a section per direction with its filled count, each amount's timeline arrow, the router's share, the timeline (ui-jobs 960, 961)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openAnchorPage(browser);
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
          // Filled in the route's ink, its figures in the canvas's colour.
          filled: [
            s.querySelector("p [data-rail-pill]")?.style.background,
            s.querySelector("p [data-rail-pill]")?.style.color,
          ],
          glyph: s.querySelectorAll("p svg").length,
          flows: [...s.querySelectorAll("[data-map-flow]")].map((f) => ({
            words: f.getAttribute("data-map-flow"),
            assets: [...f.querySelectorAll("[data-map-symbol]")].map((x) => x.textContent),
            // The timeline's flank arrow: left of the icon toward the
            // address, right of it toward the protocol.
            arrows: [...f.querySelectorAll("[data-map-way]")].map(
              (w) =>
                `${w.getAttribute("data-map-way")}:${w.querySelector("[data-spine-pointer]")?.getAttribute("data-spine-pointer")}`,
            ),
          })),
        })),
        router: p.querySelector("[data-rail-popup-router]")?.textContent,
        art: (() => {
          const a = p.querySelector("[data-rail-route-art]");
          const h = p.querySelector("h2");
          return (
            a && {
              id: a.getAttribute("data-rail-route-art"),
              hidden: a.getAttribute("aria-hidden"),
              mark: !!a.querySelector("circle[fill='var(--rail-market-usdp-mark)']"),
              beforeTitle: a.nextElementSibling === h,
            }
          );
        })(),
        link: p.querySelector("[data-rail-popup-timeline]")?.textContent,
        links: p.querySelectorAll("a[href]").length,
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
        filled: ["var(--rail-market-usdp-ink)", "var(--background)"],
        glyph: 0,
        flows: [
          { words: "sent", assets: ["pETH"], arrows: ["to:right"] },
          { words: "received", assets: ["USDp"], arrows: ["from:left"] },
        ],
      },
      {
        kind: "from",
        head: "Swaps that redeemed USDp2",
        pill: "2",
        filled: ["var(--rail-market-usdp-ink)", "var(--background)"],
        glyph: 0,
        flows: [
          { words: "sent", assets: ["USDp"], arrows: ["to:right"] },
          { words: "received", assets: ["pETH"], arrows: ["from:left"] },
        ],
      },
    ]);
    // Both ways in each section: the labels stay (ui-jobs 961).
    assert.match(pop.text, /Sent.*Received.*Sent.*Received/);
    assert.equal(pop.router, "All via Swap router");
    // The route drawn beside the title, its marker on its line (ui-jobs 961).
    assert.deepEqual(pop.art, { id: "peg-swap:usdp", hidden: "true", mark: true, beforeTitle: true });
    assert.doesNotMatch(pop.text, /Both ways in one transaction/);
    assert.equal(pop.link, "Open in the timeline →");
    assert.equal(pop.links, 1, "the timeline link alone");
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
    const { page } = await openAnchorPage(browser);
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
    const { page } = await openAnchorPage(browser);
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
    // With a receipt pinned, a backdrop press closes the receipt alone; the
    // next closes the modal (ui-jobs 961).
    await page.locator(`[data-rail-opener="${id}"]`).dispatchEvent("click");
    await page.waitForSelector("[data-rail-modal]");
    await page.evaluate(() => {
      const p = window.__prov;
      p.__getPin = p.getPin;
      p.getPin = () => ({});
    });
    await page.locator("[data-rail-modal]").dispatchEvent("pointerdown");
    await page.locator("[data-rail-modal]").dispatchEvent("click");
    await page.waitForTimeout(150);
    assert.equal(await page.locator("[data-rail-modal]").count(), 1, "a pinned receipt keeps the modal open");
    await page.evaluate(() => {
      const p = window.__prov;
      p.getPin = p.__getPin;
    });
    await page.locator("[data-rail-modal]").dispatchEvent("pointerdown");
    await page.locator("[data-rail-modal]").dispatchEvent("click");
    await page.waitForFunction(() => !document.querySelector("[data-rail-modal]"));
  } finally {
    await browser.close();
  }
});

test("the key's modal: the (i) button under the map opens it, a modal dialog over the page, Tab held inside it, and Escape or Close returns focus to the button (ui-jobs 961)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openAnchorPage(browser);
    await page.waitForSelector("[data-rail-key-open]");
    // Nothing of the key under the map until the button opens it.
    assert.equal(await page.locator("[data-rail-key]").count(), 0, "no key on the page");
    const button = await page.evaluate(() => {
      const b = document.querySelector("[data-rail-key-open]");
      const r = b.getBoundingClientRect();
      const map = document.querySelector("[data-rail-scroll]").getBoundingClientRect();
      return {
        tag: b.tagName,
        label: b.getAttribute("aria-label"),
        popup: b.getAttribute("aria-haspopup"),
        expanded: b.getAttribute("aria-expanded"),
        // The harness loads no Tailwind: the classes stand for the look,
        // a 28 hit area at the row's right with the map buttons' ring.
        ring: /focus-visible:ring-\[1\.5px\] focus-visible:ring-\[var\(--focus-ring\)\]/.test(b.className),
        size: /\bh-7 w-7\b/.test(b.className),
        right: /\bml-auto\b/.test(b.className),
        under: r.top >= map.bottom,
        subtitleBefore: !!b.previousElementSibling?.hasAttribute("data-rail-subtitle"),
      };
    });
    assert.deepEqual(button, {
      tag: "BUTTON",
      label: "Open the map’s key",
      popup: "dialog",
      expanded: "false",
      ring: true,
      size: true,
      under: true,
      right: true,
      subtitleBefore: true,
    });
    // From the keyboard: focus the button, Enter.
    await page.focus("[data-rail-key-open]");
    await page.keyboard.press("Enter");
    await page.waitForSelector('[data-rail-modal] [data-rail-popup="key"]');
    const modal = await page.evaluate(() => {
      const d = document.querySelector('[data-rail-popup="key"]');
      return {
        modal: d.getAttribute("aria-modal"),
        role: d.getAttribute("role"),
        label: d.getAttribute("aria-label"),
        heading: d.querySelector("h2")?.textContent,
        inMap: !!d.closest("[data-rail-map]"),
        focused: d.contains(document.activeElement),
        key: !!d.querySelector('[data-rail-key][data-anatomy="O13.4"]'),
        arrow: d.querySelector("[data-rail-key-arrow]")?.textContent,
        expanded: document.querySelector("[data-rail-key-open]").getAttribute("aria-expanded"),
        controls: document.querySelector("[data-rail-key-open]").getAttribute("aria-controls") === d.id,
      };
    });
    assert.deepEqual(modal, {
      modal: "true",
      role: "dialog",
      label: "Key",
      heading: "Key",
      inMap: false,
      focused: true,
      key: true,
      arrow: "Leaves the map",
      expanded: "true",
      controls: true,
    });
    for (const key of ["Tab", "Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab"]) {
      await page.keyboard.press(key);
      assert.equal(
        await page.evaluate(() => document.querySelector('[data-rail-popup="key"]').contains(document.activeElement)),
        true,
        `${key}: focus stays in the modal`,
      );
    }
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("[data-rail-modal]"));
    await page.waitForFunction(() => document.activeElement?.hasAttribute("data-rail-key-open"));
    // Close does the same, from the pointer; so does the backdrop.
    await page.locator("[data-rail-key-open]").click();
    await page.waitForSelector("[data-rail-modal]");
    await page.locator('[data-rail-modal] button[aria-label="Close"]').click();
    await page.waitForFunction(() => !document.querySelector("[data-rail-modal]"));
    await page.waitForFunction(() => document.activeElement?.hasAttribute("data-rail-key-open"));
    await page.locator("[data-rail-key-open]").click();
    await page.waitForSelector("[data-rail-modal]");
    // A press on the backdrop (the modal's root, outside the card).
    await page.locator("[data-rail-modal]").dispatchEvent("click");
    await page.waitForFunction(() => !document.querySelector("[data-rail-modal]"));
    await page.waitForFunction(() => document.activeElement?.hasAttribute("data-rail-key-open"));
  } finally {
    await browser.close();
  }
});

test("the key's entries follow the view: one for each kind of marker the map draws, the dimmed or faded entry on a transaction's map, the not-counted words (ui-jobs 954, 960, 961)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-key.dom.tsx") });
    await page.waitForSelector("[data-rail-svg]");
    await toMap(page);
    await page.waitForSelector('[data-case="earnNoSummary"] [data-rail-key-open]');
    const keys = {};
    for (const name of ["c513", "txZap", "sample", "earnSheet", "earnNoSummary"]) {
      await page.locator(`[data-case="${name}"] [data-rail-key-open]`).click();
      await page.waitForSelector('[data-rail-popup="key"]');
      keys[name] = await page.evaluate((n) => {
        const map = document.querySelector(`[data-case="${n}"] [data-rail-svg]`).outerHTML;
        return { map, key: document.querySelector('[data-rail-popup="key"] [data-rail-key]').outerHTML };
      }, name);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector("[data-rail-modal]"));
    }
    // One entry for each kind of marker the map draws, and none for one it
    // does not (ui-jobs 960, 961).
    for (const name of ["c513", "sample"]) {
      const { map, key } = keys[name];
      const drawn = new Set([...map.matchAll(/data-rail-mark="([a-z]+)"/g)].map((m) => m[1]));
      // The router's glyph is listed where a drawn route's pop-up names its share.
      if (
        /data-rail-opener="[^"]*"[^>]*aria-label="[^"]*via Swap router|aria-label="[^"]*via Swap router"[^>]*data-rail-opener/.test(
          map,
        )
      )
        drawn.add("router");
      const listed = new Set([...key.matchAll(/data-rail-key-mark="([a-z]+)"/g)].map((m) => m[1]));
      assert.ok(drawn.size > 0, `${name}: markers drawn`);
      assert.deepEqual([...listed].sort(), [...drawn].sort(), name);
      if (drawn.has("to")) assert.match(key, />One way, to the station</);
      if (drawn.has("from")) assert.match(key, />One way, back to this address</);
      if (drawn.has("both")) assert.match(key, />Both ways</);
      if (drawn.has("router")) assert.match(key, />Via Swap router</);
    }
    // c513's overview: a not-counted flow has its entry.
    assert.match(keys.c513.key, /data-rail-key-flow-not-counted=""/);
    assert.match(keys.c513.key, /Flow not counted: Rails can’t see whether this address touched it/);
    assert.match(keys.c513.key, /Not counted: Rails can’t see this route/);
    // The address's whole map under a sheet (ui-jobs 954): the key names the
    // dimming and keeps Not touched for what the address never used.
    assert.match(keys.txZap.key, /data-rail-key-dimmed="">.*Dimmed: the rest of the map<\/li>/);
    assert.doesNotMatch(keys.txZap.key, /data-rail-key-faded=""/);
    assert.match(keys.txZap.key, /data-rail-key-not-counted=""/);
    assert.match(keys.txZap.key, /Flow not counted: Rails can’t see whether this transaction touched it/);
    assert.match(keys.txZap.key, /Not touched</);
    // Under a sheet, "Protocol flow, touched in this transaction" only where
    // a flow is above it.
    for (const name of ["txZap", "earnSheet"]) {
      const { map, key } = keys[name];
      assert.match(map, /data-rail-sheet=""/, name);
      assert.match(key, /data-rail-key-dimmed=""/, name);
      assert.equal(
        /Protocol flow, touched in this transaction</.test(key),
        map.includes("data-rail-over-lane="),
        `${name}: the entry iff a flow is raised`,
      );
    }
    // The Liquity V2 overview's swatches and its bundles' and stub's words.
    assert.match(keys.sample.key, /A branch’s box opens its map/);
    assert.match(keys.sample.key, /WETH: Borrow, Earn, Surplus claim/);
    assert.doesNotMatch(keys.sample.key, /rETH: Borrow, Earn, Surplus claim/, "a gathered branch has no swatch");
    assert.match(keys.sample.key, /Interchange: a branch’s routes leave together/);
    assert.match(keys.sample.key, /Gathered branches; \+ shows them/);
    assert.match(keys.sample.key, /Not counted: Rails can’t see this route/);
    // Without the address's summary, no sheet: the faded entry.
    assert.match(keys.earnNoSummary.key, /data-rail-key-faded=""/);
    assert.doesNotMatch(keys.earnNoSummary.key, /data-rail-key-dimmed=""/);
  } finally {
    await browser.close();
  }
});

test("a route's modal says each way once and links one page: no Sent or Received under a heading that says the way, and the timeline alone where the route has one (ui-jobs 961)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-key.dom.tsx") });
    await page.waitForSelector("[data-rail-svg]");
    await toMap(page);
    const read = async (route) => {
      await page.locator(`[data-case="sample"] [data-rail-opener~="${route}"][data-rail-count]`).dispatchEvent("click");
      await page.waitForSelector(`[data-rail-popup="route:${route}"]`);
      const pop = await page.evaluate(() => {
        const p = document.querySelector("[data-rail-popup]");
        return {
          sections: [...p.querySelectorAll("[data-rail-popup-section]")].map((s) => ({
            kind: s.getAttribute("data-rail-popup-section"),
            flows: [...s.querySelectorAll("[data-map-flow]")].map((f) => ({
              words: f.getAttribute("data-map-flow"),
              text: f.textContent,
              amounts: f.querySelectorAll("[data-map-amount]").length,
            })),
          })),
          links: [...p.querySelectorAll("a[href]")].map((a) => a.textContent),
          timeline: !!p.querySelector("[data-rail-popup-timeline]"),
        };
      });
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector("[data-rail-modal]"));
      return pop;
    };
    // Earn · wstETH: "To the wstETH Stability Pool" over what was sent,
    // "From …" over what came back, with no label beside them.
    const earn = await read("earn:wsteth");
    assert.ok(earn.sections.length > 0, JSON.stringify(earn));
    for (const s of earn.sections) {
      assert.deepEqual(
        s.flows.map((f) => f.words),
        [s.kind === "to" ? "sent" : "received"],
        `${s.kind}: one way`,
      );
      for (const f of s.flows) {
        assert.doesNotMatch(f.text, /Sent|Received/, `${s.kind}: the heading says the way`);
        assert.ok(f.amounts > 0, `${s.kind}: its amounts`);
      }
    }
    assert.equal(earn.timeline, true);
    assert.deepEqual(earn.links, ["Open in the timeline →"]);
    // A route with no timeline link keeps its places.
    const borrow = await read("borrow:weth");
    if (!borrow.timeline) {
      assert.ok(borrow.links.length > 0, "its places");
      assert.ok(!borrow.links.includes("Open in the timeline →"));
    } else assert.deepEqual(borrow.links, ["Open in the timeline →"]);
  } finally {
    await browser.close();
  }
});

test("the rate mark (ui-jobs 964, 965): on the overview a drawing inside the zone, its press the zone's; in the branch's panel its modal titled with its branch, its sections, the delegate's words, Escape back to the mark; the key lists the mark and its badge", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-key.dom.tsx") });
    await page.waitForSelector("[data-rail-svg]");
    await toMap(page);
    await page.waitForSelector('[data-case="sample"] [data-rail-station-mark="setting"]');
    // The overview: the mark, its station and the flows' words inside a
    // group's zone take no focus, press or words of their own.
    for (const c of ["sample", "delegated"]) {
      const inert = await page.evaluate((c) => {
        const root = document.querySelector(`[data-case="${c}"] [data-rail-view="overview"]`);
        const els = [
          root.querySelector('[data-rail-mark-id="rate:weth"]'),
          root.querySelector('[data-rail-station="troves:weth"]'),
        ];
        return els.map((el) => ({
          tab: el.getAttribute("tabindex"),
          aria: el.getAttribute("aria-label"),
          hidden: el.getAttribute("aria-hidden"),
          events: getComputedStyle(el).pointerEvents,
        }));
      }, c);
      for (const e of inert) assert.deepEqual(e, { tab: null, aria: null, hidden: "true", events: "none" }, c);
    }
    // A press on the mark lands on the zone's link.
    const hit = await page.evaluate(() => {
      const m = document.querySelector('[data-case="sample"] [data-rail-mark-id="rate:weth"] circle');
      m.scrollIntoView({ block: "center" });
      const q = m.getBoundingClientRect();
      const el = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2);
      return el?.closest("[data-rail-open-market]")?.getAttribute("data-rail-open-market");
    });
    assert.equal(hit, "weth");
    await page.locator('[data-case="sample"] [data-rail-key-open]').click();
    await page.waitForSelector('[data-rail-popup="key"]');
    assert.equal(await page.locator('[data-rail-popup="key"] [data-rail-key-station-mark="percent"]').count(), 1);
    assert.equal(await page.locator('[data-rail-popup="key"] [data-rail-key-station-mark="footpath"]').count(), 0);
    assert.equal(await page.locator('[data-rail-popup="key"] [data-rail-key-station-mark="party"]').count(), 0);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("[data-rail-modal]"));
    await page.locator('[data-case="delegated"] [data-rail-key-open]').click();
    await page.waitForSelector('[data-rail-popup="key"]');
    const keyParty = page.locator('[data-rail-popup="key"] [data-rail-key-station-mark="party"]');
    assert.equal(await keyParty.count(), 1);
    assert.equal(
      (await keyParty.textContent()).trim(),
      "Person badge: a batch manager sets this rate; the batch manager’s line is on the branch map",
    );
    assert.equal(await page.locator('[data-rail-popup="key"] [data-rail-key-station-mark="footpath"]').count(), 0);

    // The delegated WETH branch in its panel: the mark opens its modal.
    const { page: p2 } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-panel.dom.tsx") });
    await p2.waitForSelector('[data-rail-panel] [data-rail-mark-id="rate:weth"]');
    const mark = p2.locator('[data-rail-panel] [data-rail-mark-id="rate:weth"]');
    assert.match(
      await mark.getAttribute("aria-label"),
      /^open interest rate, WETH branch: \d+ changes?; A batch manager sets the rate of these Troves until their owner leaves the batch\.$/,
    );
    await mark.focus();
    await p2.keyboard.press("Enter");
    await p2.waitForSelector('[data-rail-popup="mark:rate:weth"] [data-rail-popup-party="delegate:weth"]');
    const pop = await p2.evaluate(() => {
      const p = document.querySelector('[data-rail-popup="mark:rate:weth"]');
      return {
        title: p.querySelector("h2")?.textContent,
        sections: [...p.querySelectorAll("[data-rail-popup-section]")].map((s) => s.querySelector("span").textContent),
        party: p.querySelector("[data-rail-popup-party] p").textContent,
        links: [...p.querySelectorAll("a")].map((a) => a.textContent),
      };
    });
    assert.equal(pop.title, "Interest rate · WETH branch");
    assert.ok(pop.sections.includes("Batch joins"), JSON.stringify(pop.sections));
    assert.equal(pop.party, "A batch manager sets the rate of these Troves until their owner leaves the batch.");
    assert.ok(!pop.links.some((l) => /map →/.test(l)), "no link to the map it is on");
    await p2.keyboard.press("Escape");
    await p2.waitForFunction(() => !document.querySelector("[data-rail-modal]"));
    assert.equal(
      await p2.evaluate(() => document.activeElement?.getAttribute("data-rail-mark-id")),
      "rate:weth",
      "focus back on the mark",
    );
    assert.ok(await p2.locator("[data-rail-panel]").count(), "the panel stays open");
    // And a station inside the zone opens its pop-up there.
    await p2.locator('[data-rail-panel] [data-rail-station="coll-surplus"]').focus();
    await p2.keyboard.press("Enter");
    await p2.waitForSelector("[data-rail-popup]");
  } finally {
    await browser.close();
  }
});

// A zoneless family's gathered stub opens in place: its "+" draws the
// gathered branch's stations, and its "−" gathers them again.
test("the gathered stub on Liquity V2's overview: + draws the gathered branch, − gathers it again", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html: anchorHtml, js: await bundle("rail-map-stub.dom.tsx") });
    await page.waitForSelector('[data-rail-stub][data-rail-gathered="reth"]');
    assert.equal(await page.locator('[data-rail-station$=":reth"]').count(), 0, "gathered: no rETH station");
    await page.locator("[data-rail-stub-expand]").click();
    await page.waitForSelector("[data-rail-stub-open]");
    assert.ok((await page.locator('[data-rail-station$=":reth"]').count()) > 0, "opened: rETH's stations drawn");
    assert.equal(await page.locator("[data-rail-gathered]").count(), 0);
    await page.locator("[data-rail-stub-open]").click();
    await page.waitForSelector('[data-rail-stub][data-rail-gathered="reth"]');
    assert.equal(await page.locator('[data-rail-station$=":reth"]').count(), 0, "gathered again");
  } finally {
    await browser.close();
  }
});
