import { chromium } from "./lib/browser.mjs";
import { shownRoute, pausedReason } from "./lib/shown-chains.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";
// Screenshots are a debugging aid, not an assertion. They used to hard-code an
// absolute path into one long-dead session's scratchpad directory, which throws
// ENOENT anywhere else — a guard must not die decorating its own output. Opt in
// with SHOT=/some/dir/name.png; each shot appends its own suffix. A path that
// cannot be written is reported and ignored, never a verdict.
async function shoot(target, suffix, opts) {
  if (!process.env.SHOT) return;
  const path = process.env.SHOT.replace(/(\.png)?$/i, `-${suffix}.png`);
  try {
    await target.screenshot({ path, ...opts });
  } catch (e) {
    console.log("  (screenshot skipped:", e.message, ")");
  }
}
const fails = [];
function check(cond, msg) {
  if (cond) console.log("  ok:", msg);
  else {
    console.log("  FAIL:", msg);
    fails.push(msg);
  }
}

const browser = await chromium.launch();

// The hamburger menu is retired: the roster lives in the ChainSwitcher panel
// (asserted by verify-polish-batch), and the site's own pages + socials live
// in the footers. This verifier holds the header to that shape — the burger
// locator stays so a resurrected hamburger turns the table red — and checks
// the footer really carries what the menu used to.
//
// THE CONTRACT (rails-ops TO-DO-ui-jobs 68, 498, 1140; the sticky site
// header): one site header (H2) at every width, on the app and the site pages
// alike, see-through at rest and on glass once stuck, and no brand rail. The
// Rails glyph (H15.1) stands at its top left and opens the wallet panel,
// which carries the search, the chooser and a Home link; H20 stands level with
// it at the top right in a sticky frame beside the header, the theme in its
// menu. Where the content has a sticky head (a position page's heading) that
// head pushes the header off the screen, and H20 stays until the timeline's
// strip takes the top; elsewhere both stay. The separate bookmarks button (H11) went on 1 Nov 2026: the glyph
// opens the wallet panel, where the bookmarks are listed, so its locator stays
// only to turn the table red if the button comes back.
const SITE_HEADER = "[data-site-header]";
/** The site header (H2, components/nav/site-header.tsx) on `path`: drawn at
 *  every width, sticky, carrying the Rails glyph and nothing else. */
async function chromeState(page, path) {
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  const header = page.locator(SITE_HEADER);
  const drawn = (await header.count()) === 1 && (await header.isVisible());
  check(drawn, `${path}: the site header is drawn (${drawn})`);
  if (!drawn) return;
  const burger = await header.locator('button[aria-label="Toggle menu"]').count();
  check(burger === 0, `${path}: no hamburger (${burger})`);
  // `:visible`, not a bare count: a control can be hidden by a breakpoint class
  // rather than dropped from the tree, so a DOM count would assert nothing.
  const cta = await header.locator('button[aria-label="Open an explorer"]:visible').count();
  const bookmarks = await header.locator('button[aria-label="Bookmarks"]:visible').count();
  const headerText = (await header.innerText()).replace(/\s+/g, " ");
  const pos = await header.evaluate((el) => getComputedStyle(el).position);
  check(cta === 0, `${path}: no explorer-cta (${cta})`);
  check(bookmarks === 0, `${path}: no bookmarks button, retired 1 Nov 2026 (${bookmarks})`);
  check(!/Coverage/.test(headerText), `${path}: no inline "Coverage" text in the header`);
  check(pos === "sticky", `${path}: the header is sticky (${pos})`);
}

/** Where the site header stands after the page is scrolled `y`: its box, and
 *  whether it wears its glass (`data-site-stuck` on <html>). */
async function headerAt(page, y) {
  await page.evaluate((y) => window.scrollTo(0, y), y);
  await page.waitForTimeout(300);
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const r = el?.getBoundingClientRect();
    return {
      top: r ? Math.round(r.top) : null,
      bottom: r ? Math.round(r.bottom) : null,
      glass: document.documentElement.hasAttribute("data-site-stuck"),
      // The glass's ground: none at rest, so the page shows through.
      ground: el ? getComputedStyle(el, "::before").backgroundColor : null,
    };
  }, SITE_HEADER);
}

// ── Chrome-state table (wide viewport) ──
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
console.log("[chrome states @1280]");
// Every app/(site) page stands in the page shell from md, as the app pages do
// (ui-jobs 498, 1140): no bar, the glyph and H20 drawn, no "Open an explorer"
// pill.
// A page on a paused chain (PAUSED_CHAINS) serves the paused page; skip it.
for (const p of [
  "/",
  "/coverage/ethereum",
  "/coverage/base",
  "/about",
  "/about/architecture",
  "/blog",
  "/pulse",
  "/privacy",
  "/terms",
].filter((p) => shownRoute(p) || console.log(pausedReason(`chrome state on ${p}`)))) {
  await chromeState(page, p);
  const siteGlyph = await page.locator('[data-brand-corner] button[data-search-launcher="corner"]:visible').count();
  const siteFace = await page.locator('[data-profile-corner] [data-anatomy="H20"]:visible').count();
  const pill = await page.locator('button[aria-label="Open an explorer"]:visible').count();
  check(siteGlyph === 1 && siteFace === 1, `${p}: the Rails glyph and H20 drawn (${siteGlyph}, ${siteFace})`);
  check(pill === 0, `${p}: no "Open an explorer" pill or grid glyph, ui-jobs 503 (${pill})`);
}

// ── The app surfaces from `md` up: no bar, no rail, the glyph and H20 at the corners ──
console.log("[app chrome @1280 on /ethereum/liquity-v2]");
await chromeState(page, "/ethereum/liquity-v2");
// The brand rail went with ui-jobs 1140.
const railGone = await page.locator('aside[aria-label="Rails"], aside[data-anatomy="H1"]').count();
check(railGone === 0, `no brand rail is drawn (${railGone})`);
const glyph = page.locator('[data-brand-corner] button[data-anatomy="H15.1"]:visible');
check((await glyph.count()) === 1, `the column's top left carries the Rails glyph (${await glyph.count()})`);
// The glyph is the panel's toggle, its mark on the content's left edge and
// level with H20; the chevron at its right shows on hover.
const corners = await page.evaluate(() => {
  const g = document.querySelector("[data-brand-corner] button")?.getBoundingClientRect();
  const f = document.querySelector("[data-profile-corner]")?.getBoundingClientRect();
  return {
    glyph: g ? [Math.round(g.left), Math.round(g.top)] : null,
    face: f ? Math.round(f.top) : null,
    name: document.querySelector("[data-brand-corner] button")?.getAttribute("aria-label") ?? null,
    mark: !!document.querySelector("[data-brand-corner] button svg"),
  };
});
console.log("   ", JSON.stringify(corners));
check(
  !!corners.glyph && corners.glyph[0] === 19 && corners.glyph[1] === 15 && corners.face === 15 && corners.mark,
  `the glyph stands at the top left, level with H20 (${JSON.stringify(corners)})`,
);
check(corners.name === "Open search and explorers", `the glyph is named for what it opens (${corners.name})`);
const chevronAt = () =>
  page.evaluate(() => getComputedStyle(document.querySelector("[data-brand-corner] .brand-chevron")).opacity);
const chevronRest = await chevronAt();
await glyph.hover();
await page.waitForTimeout(250);
const chevronHover = await chevronAt();
check(
  chevronRest === "0" && chevronHover === "1",
  `the chevron shows on hover only (${chevronRest} → ${chevronHover})`,
);
// The panel's top row: the glyph's close in its place, and Home.
const glyphBox = await glyph.boundingBox();
await glyph.click();
await page.waitForTimeout(500);
const panelTop = await page.evaluate(() => {
  const c = document.querySelector("[data-wallet-panel-close]")?.getBoundingClientRect();
  const h = document.querySelector("[data-wallet-panel-home]");
  return {
    close: c ? [Math.round(c.x), Math.round(c.y)] : null,
    home: h?.getAttribute("href") ?? null,
    theme: document.querySelectorAll("[data-search-launcher-panel] [data-theme-switch]").length,
  };
});
check(
  !!panelTop.close && panelTop.close[0] === Math.round(glyphBox.x) && panelTop.close[1] === Math.round(glyphBox.y),
  `the panel's close stands on the glyph's place (${JSON.stringify(panelTop.close)})`,
);
check(panelTop.home === "/", `the panel's top row links home (${panelTop.home})`);
check(panelTop.theme === 0, `the panel carries no theme switch (${panelTop.theme})`);
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
// The grid glyph (497) went with ui-jobs 503: the chooser is in the wallet panel.
const grid = await page.locator("button[data-chooser-trigger]").count();
check(grid === 0, `no grid glyph, ui-jobs 503 (${grid})`);
const bookmarksButton = await page.locator('button[aria-label="Bookmarks"]').count();
check(bookmarksButton === 0, `no bookmarks button, retired 1 Nov 2026 (${bookmarksButton})`);
const betaPill = await page.locator("[data-brand-corner] [data-beta-pill]").count();
check(betaPill === 0, `the glyph draws no beta pill, ui-jobs 1036 (${betaPill})`);
// The theme is in H20's menu (ui-jobs 1140): Light, Dark and Auto as radios,
// one checked; a choice applies and leaves the menu open.
await page.locator('[data-profile-corner] [data-anatomy="H20"]').click();
await page.waitForTimeout(400);
const themeRow = page.locator("[data-profile-menu] [data-theme-switch]");
const before = await themeRow.getAttribute("data-theme-current");
const choices = await themeRow
  .locator('[role="menuitemradio"]')
  .evaluateAll((bs) =>
    bs.map((b) => `${b.getAttribute("data-theme-choice")}:${b.getAttribute("aria-checked")}`).join(","),
  );
const other = before === "dark" ? "light" : "dark";
await themeRow.locator(`[data-theme-choice="${other}"]`).click();
await page.waitForTimeout(200);
const after = await themeRow.getAttribute("data-theme-current");
const stillOpen = await page.locator("[data-profile-menu]").count();
check(
  /^light:(true|false),dark:(true|false),system:(true|false)$/.test(choices) &&
    (choices.match(/:true/g) ?? []).length === 1,
  `H20's menu carries the theme as three radios, one checked (${choices})`,
);
check(after === other && stillOpen === 1, `a theme choice applies and the menu stays open (${before} → ${after})`);
// Leave the theme as the run found it.
await themeRow.locator(`[data-theme-choice="${before}"]`).click();
await page.keyboard.press("Escape");

// ── The protocol title row: size, case, tracking, and the chain's label on it ──
console.log("[protocol title row @1280 on /ethereum/liquity-v2]");
const title = await page.evaluate(() => {
  const link = document.querySelector("[data-rail-identity]");
  const span = link.querySelector("span");
  const icon = link.querySelector("svg, img");
  const cs = getComputedStyle(span);
  // The chain's label (ui-jobs 497) stands where the chooser did; the
  // chooser is the wallet panel's.
  const trigger = document.querySelector("[data-anatomy='H3'] [data-chain-label]");
  const lb = link.getBoundingClientRect();
  const tb = trigger?.getBoundingClientRect();
  return {
    fontSize: cs.fontSize,
    transform: cs.textTransform,
    tracking: cs.letterSpacing,
    text: span.textContent.trim(),
    icon: [Math.round(icon.getBoundingClientRect().width), Math.round(icon.getBoundingClientRect().height)],
    chooserOnRow: !!tb && Math.abs((tb.top + tb.bottom) / 2 - (lb.top + lb.bottom) / 2) < 24,
    chooserRight: tb ? Math.round(tb.right) : null,
    lines: link.getClientRects().length,
  };
});
console.log("   ", JSON.stringify(title));
check(title.fontSize === "20px", `the protocol title is 20px (${title.fontSize})`);
check(title.transform === "none", `the protocol title is not upper-cased by CSS (${title.transform})`);
check(
  title.tracking === "normal" || title.tracking === "0px",
  `the protocol title carries no tracking (${title.tracking})`,
);
check(title.text === "Liquity V2", `the protocol title reads as written, not shouted (${title.text})`);
check(title.icon[0] === 32 && title.icon[1] === 32, `the protocol glyph is 32px square (${title.icon.join("x")})`);
check(title.chooserOnRow, "the chain's label sits on the protocol title row");
// The row's one menu button is the explorer's sections trigger (ui-jobs 680,
// H5 in rail-header.tsx, `data-sections-trigger`); any other menu button, or
// the chooser's own hooks, would be a chooser drawn on the row.
const rowMenus = await page.evaluate(() => {
  const row = document.querySelector("[data-anatomy='H3']");
  const menus = [...(row?.querySelectorAll("button[aria-haspopup='menu']") ?? [])];
  return {
    sections: menus.filter((b) => b.hasAttribute("data-sections-trigger")).length,
    other: menus.filter((b) => !b.hasAttribute("data-sections-trigger")).length,
    chooser: row?.querySelectorAll("[data-chooser-trigger], [data-explorer-chooser]").length ?? 0,
  };
});
check(
  rowMenus.other === 0 && rowMenus.chooser === 0,
  `the title row draws no chooser; the wallet panel carries it (${JSON.stringify(rowMenus)})`,
);

// ── The profile control stays hard right in the site header ──
// One header at every width (ui-jobs 68, 498; the sticky site header).
console.log("[control cluster @390 on /blog]");
const narrow = await browser.newPage({ viewport: { width: 390, height: 800 } });
await narrow.goto(BASE + "/blog", { waitUntil: "networkidle" });
const geo = await narrow.evaluate(() => {
  const header = document.querySelector("[data-site-header]");
  const container = header.querySelector("div");
  const cluster = document.querySelector("[data-profile-corner]");
  const cr = cluster.getBoundingClientRect();
  const cc = container.getBoundingClientRect();
  return {
    clusterLeft: Math.round(cr.left),
    clusterRight: Math.round(cr.right),
    contRight: Math.round(cc.right),
    vw: window.innerWidth,
  };
});
console.log("   ", JSON.stringify(geo));
check(geo.clusterLeft > geo.vw * 0.5, `cluster sits in the right half (left=${geo.clusterLeft}, vw=${geo.vw})`);
check(
  Math.abs(geo.clusterRight - geo.contRight) <= 40,
  `cluster right edge hugs the container right (${geo.clusterRight} vs ${geo.contRight})`,
);
await narrow.close();

// ── The site header as the page scrolls (TO-DO-ui-jobs 1140, the sticky site header) ──
// Where nothing in the content sticks, the header stays: it rises
// --site-rise (8px) and then wears its glass. On a position page the heading
// is a sticky head below it, which pushes the header up off the screen. The fixture page reads no /api/.
const STICKY_PAGE = "/ethereum/compound-v2/0x1111111111111111111111111111111111111111?fixture=sample";
console.log("[the site header as the page scrolls]");
{
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  const rest = await headerAt(p, 0);
  const risen = await headerAt(p, 4);
  const stuck = await headerAt(p, 600);
  console.log("   ", JSON.stringify({ rest, risen, stuck }));
  check(
    rest.top === 0 && !rest.glass && /rgba\(0, 0, 0, 0\)|transparent/.test(rest.ground),
    `home: the header stands at the top with no glass, the page showing through (${JSON.stringify(rest)})`,
  );
  check(risen.top === -4 && !risen.glass, `home: scrolled 4px it rises with the page, no glass (${risen.top})`);
  check(
    stuck.top === -8 && stuck.glass && !/rgba\(0, 0, 0, 0\)/.test(stuck.ground),
    `home: scrolled 600px it stays, risen 8px, on its glass (${JSON.stringify(stuck)})`,
  );
  for (const width of [1280, 390]) {
    await p.setViewportSize({ width, height: 900 });
    await p.goto(BASE + STICKY_PAGE, { waitUntil: "load" });
    await p.waitForSelector("[data-sticky-head]", { state: "attached", timeout: 60000 }).catch(() => {});
    const run = await p.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--site-run").trim(),
    );
    const top = await headerAt(p, 0);
    const far = await headerAt(p, 3000);
    console.log("   ", width, JSON.stringify({ run, top, far }));
    check(/^\d+px$/.test(run), `position page @${width}: the header's run ends at the first sticky head (${run})`);
    check(top.top === 0, `position page @${width}: the header stands at the top at rest (${top.top})`);
    check(
      far.bottom != null && far.bottom <= 0,
      `position page @${width}: scrolled down, the sticky head below has pushed the header off (bottom ${far.bottom})`,
    );
  }
  await p.close();
}

// ── The position heading: three rows that stack (H13; Miles, 27 Dec 2026) ──
// The wallet row (the facehash, the address menu, its kind and tags), then
// the protocol's name and the position's under it, one h1, its share button
// at the end. As the page scrolls each row sticks under the one before it,
// at its size, the facehash going from 24px to 16px, until the timeline's
// strip pushes the three off together. The profile control stays over them
// and leaves with them. Nothing runs wider than the window at 320.
// The panel the heading opens is a row of the stack too, last and 0 high until
// it opens (anatomy H13.7), so it is read apart from the heading's own three.
const HEADING_ROWS = "[data-heading-stack] [data-stack-row]:not([data-heading-part])";
const PANEL_ROW = "[data-heading-stack] [data-stack-row][data-heading-part]";
const SELECTORS = { headingRows: HEADING_ROWS, panelRow: PANEL_ROW };
console.log("[the position heading and its stack]");
{
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  for (const width of [1280, 390, 320]) {
    await p.setViewportSize({ width, height: 900 });
    await p.goto(BASE + STICKY_PAGE, { waitUntil: "load" });
    await p.waitForSelector("[data-heading-what] [data-heading-protocol]", { timeout: 60000 }).catch(() => {});
    const read = () =>
      p.evaluate(({ headingRows, panelRow }) => {
        const box = (el) => {
          const r = el?.getBoundingClientRect();
          return r ? { top: Math.round(r.top), h: Math.round(r.height), right: Math.round(r.right) } : null;
        };
        const menus = [...document.querySelectorAll("[data-position-heading-menu] button")].filter(
          (b) => !b.closest('[inert], [aria-hidden="true"]'),
        );
        const share = menus[0];
        return {
          rows: [...document.querySelectorAll(headingRows)].map(box),
          panel: [...document.querySelectorAll(panelRow)].map(box),
          stack: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-stuck-h")),
          face: box(document.querySelector("[data-heading-face] :is(svg, img, a, span)"))?.h ?? null,
          profile: box(document.querySelector("[data-profile-corner]")),
          menus: menus.length,
          share: share && { ...box(share), name: share.getAttribute("aria-label") },
          protocol: document
            .querySelector("[data-heading-what] [data-heading-protocol]")
            ?.getAttribute("data-heading-protocol"),
          who: !!document.querySelector("[data-heading-who] [data-wallet-address-trigger]"),
          h1: document.querySelectorAll("main h1").length,
          wide: document.documentElement.scrollWidth - window.innerWidth,
          width: window.innerWidth,
        };
      }, SELECTORS);
    const rest = await read();
    // Past the heading, before the timeline's strip arrives.
    await p.evaluate((rows) => {
      const last = [...document.querySelectorAll(rows)].at(-1);
      if (last) window.scrollBy(0, last.getBoundingClientRect().bottom - 60);
    }, HEADING_ROWS);
    await p.waitForTimeout(600);
    const stuck = await read();
    await p.evaluate(() => window.scrollTo(0, 3000));
    await p.waitForTimeout(600);
    const gone = await read();
    const docked = await p.evaluate(() => document.documentElement.hasAttribute("data-pane-docked"));
    console.log("   ", width, JSON.stringify({ rest, stuck, gone: [...gone.rows, ...gone.panel], docked }));
    const at = `position heading @${width}`;
    check(rest.who, `${at}: the wallet row holds the address menu`);
    check(rest.protocol === "compound-v2", `${at}: the protocol line names the explorer (${rest.protocol})`);
    check(
      rest.menus === 1 && rest.share?.name === "Share and export",
      `${at}: one share button, named for what it does (${rest.menus}, ${rest.share?.name})`,
    );
    check(rest.h1 === 1, `${at}: one h1 (${rest.h1})`);
    check(rest.wide <= 0, `${at}: nothing wider than the window (${rest.wide}px over)`);
    check(rest.rows.length === 3, `${at}: three rows (${rest.rows.length})`);
    check(
      [rest, stuck].every((r) => r.panel.length === 1 && r.panel[0].h === 0),
      `${at}: one panel row, 0 high at rest and scrolled while closed (${JSON.stringify([rest.panel, stuck.panel])})`,
    );
    const [who, what, position] = stuck.rows;
    check(
      who?.top === 15 &&
        Math.abs(what?.top - (who.top + who.h)) <= 1 &&
        Math.abs(position?.top - (what.top + what.h)) <= 1 &&
        Math.abs(stuck.stack - (position.top + position.h + 10)) <= 1,
      `${at}: scrolled, the rows stand one under another from 15px, 10px of ground under them (${JSON.stringify(stuck.rows)}, ${stuck.stack})`,
    );
    check(
      stuck.rows.every((row, i) => row.h === rest.rows[i].h),
      `${at}: scrolled, each row keeps its height`,
    );
    check(
      rest.face === 24 && stuck.face === 16,
      `${at}: the facehash goes from 24px to 16px (${rest.face}, ${stuck.face})`,
    );
    check(
      stuck.menus === 1 && stuck.share.right <= stuck.width,
      `${at}: scrolled, the share button stands inside the window (${stuck.share?.right} of ${stuck.width})`,
    );
    check(
      stuck.profile?.top >= 0 && stuck.profile.top + stuck.profile.h <= stuck.stack,
      `${at}: scrolled, the profile control stays over the stack (${JSON.stringify(stuck.profile)})`,
    );
    check(
      docked &&
        [...gone.rows, ...gone.panel].every((row) => row.top + row.h <= 0) &&
        gone.profile.top + gone.profile.h <= 0,
      `${at}: the timeline's strip has pushed the stack and the profile control off (${JSON.stringify([...gone.rows, ...gone.panel, gone.profile])})`,
    );
  }
  await p.close();
}

// ── A page with no timeline strip: on a phone the heading scrolls away ──
// Nothing would push the stack off there, so below 768px the heading and the
// profile control scroll with the page, and no room is left under it; from
// 768px they stick (Miles, 27 Dec 2026). A sample with no events draws no strip.
const NO_STRIP_PAGE = `/ethereum/morpho/${"f1c7".repeat(16)}-0x${"3".repeat(40)}?fixture=supply`;
console.log("[the heading on a page with no strip]");
{
  const p = await browser.newPage({ viewport: { width: 390, height: 500 } });
  for (const width of [390, 768]) {
    await p.setViewportSize({ width, height: 500 });
    await p.goto(BASE + NO_STRIP_PAGE, { waitUntil: "load" });
    await p.waitForSelector("[data-heading-stack] [data-stack-row]", { timeout: 60000 }).catch(() => {});
    await p.evaluate(() => window.scrollTo(0, 300));
    await p.waitForTimeout(600);
    const got = await p.evaluate(({ headingRows, panelRow }) => {
      const foot = (el) => (el ? Math.round(el.getBoundingClientRect().bottom) : null);
      return {
        strip: !!document.querySelector("[data-pane-dock]"),
        scrolled: Math.round(window.scrollY),
        free: document.documentElement.hasAttribute("data-heading-free"),
        rows: [...document.querySelectorAll(headingRows)].map(foot),
        panel: [...document.querySelectorAll(panelRow)].map((el) => Math.round(el.getBoundingClientRect().height)),
        profile: foot(document.querySelector("[data-profile-corner]")),
        // What the page scrolls past its own foot.
        spare: document.documentElement.scrollHeight - Math.round(document.body.getBoundingClientRect().height),
      };
    }, SELECTORS);
    const at = `a page with no strip @${width}`;
    check(
      !got.strip && got.scrolled === 300 && got.rows.length === 3,
      `${at}: scrolled 300px (${JSON.stringify(got)})`,
    );
    check(got.panel.length === 1 && got.panel[0] === 0, `${at}: one panel row, 0 high while closed (${got.panel})`);
    if (width < 768) {
      check(got.free, `${at}: the heading does not stick`);
      check(
        got.rows.every((y) => y <= 0) && got.profile != null && got.profile <= 0,
        `${at}: the heading and the profile control have scrolled away (${got.rows}, ${got.profile})`,
      );
      check(got.spare <= 1, `${at}: no room is left under the page (${got.spare}px)`);
    } else
      check(
        !got.free && got.rows.every((y) => y > 0) && got.profile > 0,
        `${at}: the heading and the profile control stay (${got.rows}, ${got.profile})`,
      );
  }
  await p.close();
}

// ── What the heading opens stands over every row ──
// Each row is a layer of its own, so a menu opened from one could pass under the
// next. Every point of an open menu is the menu, at rest and stuck.
// The wallet page's heading is the same stack, larger at rest.
const WALLET_PAGE = `/wallet/0x${"2a".repeat(20)}?fixture=sample`;
console.log("[the wallet page's heading at rest and stuck @1000]");
{
  const p = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  await p.goto(BASE + WALLET_PAGE, { waitUntil: "load" });
  await p.waitForSelector("[data-heading-stack] [data-stack-row]", { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(1500);
  const read = () =>
    p.evaluate(() => {
      const face = [...document.querySelectorAll("[data-heading-face] svg")].find((e) => e.checkVisibility());
      const name = document.querySelector("[data-wallet-heading] h1");
      const mid = (e) => {
        const r = e.getBoundingClientRect();
        return Math.round(r.top + r.height / 2);
      };
      return {
        face: Math.round(face.getBoundingClientRect().width),
        name: Math.round(parseFloat(getComputedStyle(name).fontSize)),
        level: [face, name, document.querySelector("[data-profile-corner] button")].map(mid),
      };
    });
  const rest = await read();
  await p.evaluate(() => window.scrollTo(0, 400));
  await p.waitForTimeout(400);
  const stuck = await read();
  check(
    rest.face === 40 && rest.name === 20,
    `at rest the facehash is 40px and the name 20px (${JSON.stringify(rest)})`,
  );
  check(
    stuck.face === 16 && stuck.name === 13,
    `stuck, they are the position heading's, 16px and 13px (${JSON.stringify(stuck)})`,
  );
  check(
    Math.max(...stuck.level) - Math.min(...stuck.level) <= 1,
    `the facehash, the name and the user button stand level (${stuck.level.join(", ")})`,
  );
  await p.close();
}

console.log("[the heading's menus over its rows]");
{
  const p = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const ADDRESS = { "the address": "[data-wallet-address-trigger]" };
  const PROFILE = { "the profile control": "[data-profile-corner] button" };
  const PAGES = [
    [
      "a position page",
      NO_STRIP_PAGE,
      { ...ADDRESS, "the share button": "[data-position-heading-menu] button", ...PROFILE },
    ],
    ["the wallet page", WALLET_PAGE, { ...ADDRESS, "the share button": "[data-wallet-share]", ...PROFILE }],
    [
      "the wallet page, one protocol chosen",
      `${WALLET_PAGE}&protocol=liquity-v2`,
      { ...ADDRESS, "the protocol": "[data-wallet-protocol-menu] button" },
    ],
  ];
  for (const [which, href, openers] of PAGES)
    for (const width of [768, 1000, 1440])
      for (const y of [0, 200]) {
        await p.setViewportSize({ width, height: 800 });
        await p.goto(BASE + href, { waitUntil: "load" });
        await p.waitForSelector("[data-heading-stack] [data-stack-row]", { timeout: 60000 }).catch(() => {});
        await p.waitForTimeout(1500);
        await p.evaluate((to) => window.scrollTo(0, to), y);
        await p.waitForTimeout(400);
        for (const [name, opener] of Object.entries(openers)) {
          const box = await p.locator(opener).first().boundingBox();
          await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          await p.waitForTimeout(500);
          // The pointer on another row: a row under the pointer rises too.
          await p.mouse.move(60, y ? 55 : 140);
          await p.waitForTimeout(150);
          const got = await p.evaluate(() => {
            const open = [...document.querySelectorAll('[role="menu"], [data-profile-menu]')].find(
              (e) => e.offsetHeight,
            );
            if (!open) return null;
            const r = open.getBoundingClientRect();
            const under = [];
            for (let i = 1; i < 12; i++)
              for (let j = 1; j < 16; j++) {
                const at = [r.left + (r.width * i) / 12, r.top + (r.height * j) / 16];
                if (at[1] < innerHeight && !open.contains(document.elementFromPoint(...at)))
                  under.push(at.map(Math.round));
              }
            return under;
          });
          check(
            got != null && got.length === 0,
            `${which}, ${name}'s menu @${width}, scrolled ${y}px: every point of it is the menu (${got == null ? "not open" : `${got.length} covered${got.length ? `, first at ${got[0]}` : ""}`})`,
          );
          await p.keyboard.press("Escape");
          await p.waitForTimeout(400);
        }
      }
  await p.close();
}

// ── The panel closes behind the reader ──
console.log("[the heading's panel left by Tab, and a sheet by widening]");
{
  const p = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  await p.goto(BASE + WALLET_PAGE, { waitUntil: "load" });
  await p.waitForSelector("[data-heading-stack] [data-stack-row]", { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(1500);
  const opener = p.locator("[data-wallet-address-trigger]");
  const panel = p.locator("[data-address-panel]");
  await opener.focus();
  await p.keyboard.press("Enter");
  await p.waitForTimeout(500);
  const rows = await panel.locator('[role="menuitem"]').count();
  check(rows > 0, `Enter on the address opens its panel (${rows} rows)`);
  await panel.locator('[role="menuitem"]').last().focus();
  await p.keyboard.press("Tab");
  await p.waitForTimeout(500);
  check((await panel.count()) === 0, "Tab past the panel's last row closes it");

  const sheet = p.locator('[role="dialog"] [role="menu"]');
  await p.setViewportSize({ width: 760, height: 800 });
  await p.waitForTimeout(300);
  await opener.click();
  await p.waitForTimeout(500);
  const opened = await sheet.count();
  for (const width of [1000, 760]) {
    await p.setViewportSize({ width, height: 800 });
    await p.waitForTimeout(400);
  }
  check(
    opened === 1 && (await sheet.count()) === 0,
    `a sheet left open at 760px does not come back after 1000px (${opened} opened, ${await sheet.count()} after)`,
  );
  await p.close();
}

// ── The feedback button goes while the reader scrolls ──
console.log("[the feedback button @1000, scrolling]");
{
  const p = await browser.newPage({ viewport: { width: 1000, height: 500 } });
  await p.goto(BASE + WALLET_PAGE, { waitUntil: "load" });
  await p.waitForSelector("[data-feedback-button]", { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(1500);
  const shown = () =>
    p.evaluate(() => Number(getComputedStyle(document.querySelector("[data-feedback-button]")).opacity));
  await p.mouse.move(600, 300);
  for (const [way, by] of [
    ["down", 60],
    ["up", -60],
  ]) {
    await p.mouse.wheel(0, by);
    await p.waitForTimeout(350);
    await p.mouse.wheel(0, by);
    await p.waitForTimeout(350);
    const during = await shown();
    await p.waitForTimeout(1100);
    const after = await shown();
    check(
      during === 0 && after === 1,
      `it is out of sight while the page scrolls ${way} (${during}), and back once still (${after})`,
    );
  }
  await p.evaluate(() => window.scrollBy({ top: 120, behavior: "smooth" }));
  await p.waitForTimeout(250);
  check((await shown()) === 1, "it stays where the page scrolls by itself");
  await p.locator("[data-feedback-button]").focus();
  await p.mouse.wheel(0, -60);
  await p.waitForTimeout(350);
  check((await shown()) === 1, "it stays while it has focus");
  await p.close();
}

// ── A position view draws the wallet heading and no chooser (decision 0052) ──
// The chain switch stays on the home page, the listings, the info and markets
// pages. On a position page the heading's protocol line names the protocol as
// plain text, no link and no menu: the wallet's other
// positions are the address menu's, and the explorer is the wallet panel's.
// The Trove's page polls the head, so it is read on `load` and the heading's
// hook, never `networkidle`.
console.log("[position view: no chooser, the protocol line plain @1280]");
await page.goto(BASE + "/ethereum/liquity-v2", { waitUntil: "networkidle" });
const trovePath = await page.evaluate(() => {
  const a = [...document.querySelectorAll('a[href^="/ethereum/liquity-v2/trove/"]')][0];
  return a ? new URL(a.href).pathname : null;
});
if (!trovePath) {
  check(false, "found a trove link on the Liquity V2 listing to open a position view with");
} else {
  await page.goto(BASE + trovePath, { waitUntil: "load" });
  await page
    .waitForSelector("[data-position-wallet-row] [data-wallet-trail-protocol]", { timeout: 30000 })
    .catch(() => {});
  // Decision 0052: the wallet heading frames a position page. The chooser is
  // in the wallet panel (ui-jobs 503), whose glyph is drawn here once, at
  // the column's top left.
  const posTrigger = await page.locator("button[data-search-launcher]:visible").count();
  const posCorner = await page.locator("[data-brand-corner] button[data-search-launcher]:visible").count();
  check(
    posTrigger === 1 && posCorner === 1,
    `a position view draws the panel's glyph once, at the top left, at 1280 (${posTrigger}, ${posCorner})`,
  );
  const posName = await page
    .locator("[data-position-wallet-row] [data-wallet-trail-protocol]")
    .first()
    .evaluate((el) => ({ tag: el.tagName, links: el.querySelectorAll("a").length, text: el.textContent?.trim() }))
    .catch(() => null);
  check(
    !!posName && posName.tag !== "A" && posName.links === 0 && posName.text === "Liquity V2",
    `the heading names the protocol as plain text, no link (${JSON.stringify(posName)})`,
  );
  const posMenu = await page.locator("[data-position-wallet-row] [data-wallet-protocol-menu]").count();
  check(posMenu === 0, `the heading's protocol name opens no menu (${posMenu})`);
}

// ── Coverage reachability from an explorer ──
// The AppFooter's quiet Coverage link was retired deliberately (`7778cf09`,
// 2026-09-02, "trim the chrome around the list"). The chain switcher's panel
// carries the path now — CHAIN-AWARE, pointing at the coverage page whose
// matrix contains the explorer the reader is on.
//
// The chooser is in the wallet panel (ui-jobs 503), opened by the search's
// glyph: at the column's top left from `md`, in the bar below it. It lists every shown
// explorer in one list (ui-jobs 1040), so a chain's rows are counted by path.
// The chooser carries no coverage link (Miles, 5 Nov 2026): the count is of
// the chain's explorer rows, and of coverage links, which must be none.
async function chooserRows(target, slug) {
  await target.locator("button[data-search-launcher]:visible").click();
  await target.waitForSelector("[data-explorer-chooser]", { state: "visible", timeout: 5000 }).catch(() => {});
  const rows = await target
    .locator(`[data-explorer-chooser] a[data-switcher-explorer][href^="/${slug}/"]:visible`)
    .count();
  const coverage = await target.locator('[data-explorer-chooser] a[href^="/coverage/"]').count();
  return coverage === 0 ? rows : -coverage;
}
console.log("[chain switcher on /ethereum/liquity-v2]");
await page.goto(BASE + "/ethereum/liquity-v2", { waitUntil: "networkidle" });
const switcherCov = await chooserRows(page, "ethereum");
check(switcherCov >= 1, `chooser lists Ethereum's explorers, no coverage link, on an Ethereum rail (${switcherCov})`);
// Base is a launched chain (rails-ops decision 0030, 2026-09-23), so a Base
// rail gets the same chrome as an Ethereum one: the chain trigger names Base,
// the panel offers the /coverage/base door and lists the Base explorers, and
// there is no work-in-progress strip.
// /base/moonwell serves the paused page while Base is in PAUSED_CHAINS.
if (shownRoute("/base/moonwell")) {
  console.log("[chrome on /base/moonwell — Base is shown]");
  await page.goto(BASE + "/base/moonwell", { waitUntil: "networkidle" });
  const baseChainTrigger = await page.locator("button[data-search-launcher]:visible").count();
  check(baseChainTrigger === 1, `a Base rail draws the panel's glyph once (${baseChainTrigger})`);
  const baseLabel = await page.locator("[data-anatomy='H3'] [data-chain-label='base']").count();
  check(baseLabel === 1, `a Base rail names its chain on the title row (${baseLabel})`);
  const switcherCovBase = await chooserRows(page, "base");
  check(switcherCovBase >= 1, `chooser lists Base's explorers, no coverage link, on a Base rail (${switcherCovBase})`);
  const baseRows = await page.locator('[data-explorer-chooser] a[data-switcher-explorer][href^="/base/"]').count();
  check(baseRows >= 1, `the chooser lists the Base explorer rows (${baseRows})`);
  await page.keyboard.press("Escape");
  const wipStrip = await page.locator("[data-work-in-progress]").count();
  check(wipStrip === 0, `a launched rail carries no work-in-progress strip (${wipStrip})`);
  await shoot(page, "chain-switcher-coverage", { fullPage: false });
} else console.log(pausedReason("[chrome on /base/moonwell — Base]"));

// Marketing routes: SiteFooter carries Coverage and the Connect block.
console.log("[site footer on /blog]");
await page.goto(BASE + "/blog", { waitUntil: "networkidle" });
const siteFooter = page.locator("footer").last();
const siteCov = await siteFooter.locator('a[href="/coverage/ethereum"]').count();
check(siteCov >= 1, `site footer links /coverage/ethereum (${siteCov})`);
for (const [name, href] of [
  ["X", "https://x.com/rails_finance"],
  ["YouTube", "https://www.youtube.com/@rails_finance"],
  ["GitHub", "https://github.com/rails-finance/rails-web"],
  ["Telegram", "https://t.me/railsfinance"],
]) {
  const n = await siteFooter.locator(`a[href="${href}"]`).count();
  check(n >= 1, `site footer links ${name} (${n})`);
}

// ── Mobile (@390): same header shape, no sheet to open, footer still there ──
console.log("[mobile @390]");
const mob = await browser.newPage({ viewport: { width: 390, height: 800 } });
await mob.goto(BASE + "/ethereum/liquity-v2", { waitUntil: "networkidle" });
const mBurger = await mob.locator('header button[aria-label="Toggle menu"]').count();
check(mBurger === 0, `mobile header has no hamburger (${mBurger})`);
// Below `md` the bar is the Rails glyph at the left, which opens the panel
// (H15.1), and H20 at the right (rails-ops TO-DO-ui-jobs 67, 68, 507, 1140).
const mRail = await mob.locator('aside[aria-label="Rails"]').count();
check(mRail === 0, `mobile draws no brand rail (${mRail})`);
const mLauncher = await mob.locator('header button[data-anatomy="H15.1"]:visible').count();
check(mLauncher === 1, `mobile header keeps the panel's launcher (${mLauncher})`);
const mBookmarks = await mob.locator('header button[aria-label="Bookmarks"]').count();
check(mBookmarks === 0, `mobile header carries no bookmarks button, retired 1 Nov 2026 (${mBookmarks})`);
const mToggle = await mob.locator('header button[aria-label^="Switch to"]:visible').count();
check(mToggle === 0, `mobile header carries no theme toggle, it is in H20's menu (${mToggle})`);
const mSwitcherAll = await mob.locator("button[data-chooser-trigger]").count();
check(mSwitcherAll === 0, `mobile draws no grid glyph, ui-jobs 503 (${mSwitcherAll})`);
const mOrder = await mob.evaluate(() => {
  const c = document.querySelector('header button[data-search-launcher="corner"]');
  const f = document.querySelector('[data-profile-corner] [data-anatomy="H20"]');
  return !!c && !!f && c.getBoundingClientRect().right <= f.getBoundingClientRect().left && !!c.querySelector("svg");
});
check(mOrder, "mobile header: the Rails glyph at the left, H20 at the right (ui-jobs 1140)");
const mCentre = await mob.locator('header a[href="/"]').count();
check(mCentre === 0, `mobile header draws no centred home link; Home is in the panel (${mCentre})`);
const mPill = await mob.locator("header [data-beta-pill]").count();
check(mPill === 0, `mobile header draws no beta pill, retired in ui-jobs 1036 (${mPill})`);
// The phone header on home (ui-jobs 514, 1140): the glyph on the left, H20 on
// the right, no "Start here" (it is in H20's menu). The panel's top row closes
// it from the glyph's place.
const mHomePage = await browser.newPage({ viewport: { width: 390, height: 800 } });
await mHomePage.goto(BASE + "/", { waitUntil: "networkidle" });
const mStart = await mHomePage.locator('header[data-anatomy="H2"] a[href="/start"]').count();
check(mStart === 0, `home @390: the header carries no Start here (${mStart})`);
const mHomeBrand = await mHomePage.locator('header button[data-search-launcher="corner"] svg').count();
check(mHomeBrand >= 1, `home @390: the header's glyph draws the mark (${mHomeBrand})`);
const launcher = mHomePage.locator('header button[data-search-launcher="corner"]');
const lBox = await launcher.boundingBox();
await launcher.click();
await mHomePage.waitForTimeout(500);
// The panel carries Home and no theme switch (ui-jobs 1140).
const panelParts = await mHomePage.evaluate(() => ({
  home: document.querySelector("[data-wallet-panel-home]")?.getAttribute("href") ?? null,
  theme: document.querySelectorAll('[data-anatomy="H16"] [data-theme-switch]').length,
}));
check(
  panelParts.home === "/" && panelParts.theme === 0,
  `home @390: the wallet panel links home and carries no theme switch (${JSON.stringify(panelParts)})`,
);
const panelRow = await mHomePage.evaluate(() => {
  const c = document.querySelector("[data-wallet-panel-close]")?.getBoundingClientRect();
  return { x: c ? Math.round(c.x) : null, y: c ? Math.round(c.y) : null };
});
check(
  panelRow.x === Math.round(lBox.x) && panelRow.y === Math.round(lBox.y),
  `home @390: the panel's close stands on the toggle's place (${JSON.stringify(panelRow)} vs ${Math.round(lBox.x)},${Math.round(lBox.y)})`,
);
await mHomePage.mouse.click(lBox.x + lBox.width / 2, lBox.y + lBox.height / 2);
await mHomePage.waitForTimeout(500);
const panelShut = await mHomePage.evaluate(() => document.documentElement.hasAttribute("data-wallet-panel-open"));
check(!panelShut, "home @390: a second press on the launcher's place closes the panel");
// The profile control's menu (ui-jobs 504, 582, 586; Miles 13 Nov 2026,
// mockup): a menu button; with nothing saved, Start here first, then two
// sections, Saved views (its header a link with no toggle, the empty line
// under its hairline) and Advanced
// (closed until opened, the inspector switch inside), no other group, then the
// theme row (ui-jobs 1140); a full-width sheet at the foot of the screen (ui-jobs 507)
// below md; Escape closes it and returns focus.
const h20 = mHomePage.locator('[data-profile-corner] [data-anatomy="H20"]');
check((await h20.getAttribute("aria-haspopup")) === "menu", "H20 is a menu button");
await h20.click();
// The sheet rises over 220ms; read it where it settles.
await mHomePage.waitForTimeout(400);
const sheet = await mHomePage.evaluate(() => {
  const m = document.querySelector("[data-profile-menu]");
  const r = m?.getBoundingClientRect();
  return {
    role: m?.getAttribute("role"),
    width: r ? Math.round(r.width) : 0,
    bottom: r ? Math.round(r.bottom) : 0,
    sections: [...(m?.querySelectorAll("[data-profile-menu-section]") ?? [])]
      .map((e) => e.getAttribute("data-profile-menu-section"))
      .join(","),
    savedToggle: !!m?.querySelector("[data-profile-menu-bookmarks][aria-expanded]"),
    groups: [...(m?.querySelectorAll("[data-profile-menu-group]") ?? [])]
      .map((h) => `${h.getAttribute("data-profile-menu-group")}:${h.getAttribute("aria-expanded")}`)
      .join(","),
    themes: m?.querySelectorAll("[data-theme-switch]").length ?? -1,
    items: [...(m?.querySelectorAll('[role="menuitem"]') ?? [])]
      .slice(0, 3)
      .map((a) => a.getAttribute("href"))
      .join(","),
    empty: !!m?.querySelector('[data-profile-menu-section="saved"] [data-profile-menu-empty]'),
    shut: !m?.querySelector("[data-profile-menu-prov]"),
    start: !!m?.querySelector(':scope > a[data-profile-menu-start][href="/start"]'),
    scrim: !!document.querySelector("[data-profile-menu-scrim]"),
  };
});
check(
  sheet.role === "menu" &&
    sheet.width === 390 &&
    sheet.bottom === 800 &&
    sheet.sections === "saved,advanced" &&
    !sheet.savedToggle &&
    sheet.groups === "advanced:false" &&
    sheet.shut &&
    sheet.start &&
    sheet.scrim &&
    sheet.themes === 1 &&
    sheet.empty &&
    sheet.items === "/start,/saved-views,/saved-views",
  `home @390: H20 opens a full-width sheet at the screen's foot over a dim: Start here first, then the sections Saved views (no toggle, the empty line and its learn more) and Advanced (closed), no other group, then the theme (${JSON.stringify(sheet)})`,
);
// Advanced opens on a press and shows the inspector switch.
await mHomePage.locator('[data-profile-menu-group-toggle="advanced"]').click();
const advanced = await mHomePage.evaluate(() => ({
  open: document.querySelector('[data-profile-menu-group-toggle="advanced"]')?.getAttribute("aria-expanded"),
  manage: !!document.querySelector("[data-profile-menu] [data-profile-menu-prov]"),
}));
check(
  advanced.open === "true" && advanced.manage,
  `home @390: Advanced opens and shows the inspector switch (${JSON.stringify(advanced)})`,
);
// A press on the dim closes the sheet.
await mHomePage.waitForTimeout(300);
await mHomePage.mouse.click(195, 200);
const dimClosed = await mHomePage.evaluate(() => !document.querySelector("[data-profile-menu]"));
check(dimClosed, "home @390: a press on the dim closes the menu");
await h20.click();
await mHomePage.keyboard.press("Escape");
const h20Back = await mHomePage.evaluate(
  () =>
    !document.querySelector("[data-profile-menu]") && document.activeElement?.getAttribute("data-anatomy") === "H20",
);
check(h20Back, "home @390: Escape closes the menu and focus returns to H20");
// A second press where the control is closes the sheet and leaves it closed.
const h20Box = await h20.boundingBox();
await h20.click();
await mHomePage.waitForTimeout(300);
await mHomePage.mouse.click(h20Box.x + h20Box.width / 2, h20Box.y + h20Box.height / 2);
await mHomePage.waitForTimeout(300);
const samePlaceClosed = await mHomePage.evaluate(() => !document.querySelector("[data-profile-menu]"));
check(samePlaceClosed, "home @390: a second press on H20's place closes the sheet");
await mHomePage.close();
// FRANKENCOIN is the roster's longest name: at 390 the title must stay on one
// line, the chain's glyph following it (ui-jobs 514).
for (const [w, h] of [
  [390, 800],
  [1440, 900],
]) {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  await p.goto(BASE + "/ethereum/frankencoin", { waitUntil: "networkidle" });
  const t = await p.evaluate(() => {
    const link = document.querySelector("[data-rail-identity]");
    const trigger = document.querySelector("[data-anatomy='H3'] [data-chain-label]");
    const lb = link.getBoundingClientRect();
    const tb = trigger?.getBoundingClientRect();
    return {
      text: link.textContent.trim(),
      lines: link.getClientRects().length,
      gap: tb && tb.left > lb.right ? Math.round(tb.left - lb.right) : null,
    };
  });
  console.log(`    @${w}`, JSON.stringify(t));
  check(t.text === "Frankencoin", `@${w}: the longest name reads as written (${t.text})`);
  check(t.lines === 1, `@${w}: the longest name sits on one line (${t.lines})`);
  check(t.gap !== null && t.gap >= 8 && t.gap <= 16, `@${w}: the chain's glyph follows the name (gap=${t.gap})`);
  await p.close();
}
const mCov = await chooserRows(mob, "ethereum");
check(mCov >= 1, `mobile chooser lists Ethereum's explorers, no coverage link (${mCov})`);
await shoot(mob, "hdr-mobile");

await browser.close();
console.log(fails.length ? `\n${fails.length} FAILURE(S)` : "\nALL CHECKS PASSED");
process.exitCode = fails.length ? 1 : 0;
