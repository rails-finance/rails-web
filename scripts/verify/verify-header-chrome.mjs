import { chromium } from "playwright";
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
// THE CONTRACT FROM `md` UP ON AN APP ROUTE (rails-ops TO-DO-ui-jobs 68): the
// top bar is not drawn at all, on the app and the site pages alike (ui-jobs
// 498). BrandRail holds the mark, the beta pill, the search's glyph, the chooser
// and the theme toggle; H20 stands at the column's top right. Below `md` there is no rail and the bar carries
// every one of those controls, which is what the mobile block at the foot
// holds. The separate bookmarks button (H11) went on 1 Nov 2026: the glyph
// opens the wallet panel, where the bookmarks are listed, so its locator stays
// only to turn the table red if the button comes back.
async function chromeState(page, path, expect) {
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  const header = page.locator("header").first();
  const barVisible = await header.isVisible();
  check(barVisible === expect.bar, `${path}: top bar ${expect.bar ? "drawn" : "not drawn"} (${barVisible})`);
  const burger = await header.locator('button[aria-label="Toggle menu"]').count();
  check(burger === 0, `${path}: no hamburger (${burger})`);
  if (!expect.bar) return;

  const cta = await header.locator('button[aria-label="Open an explorer"]:visible').count();
  // `:visible`, not a bare count: a control can be hidden by a breakpoint class
  // rather than dropped from the tree, so a DOM count would assert nothing.
  const bookmarks = await header.locator('button[aria-label="Bookmarks"]:visible').count();
  const headerText = (await header.innerText()).replace(/\s+/g, " ");
  const pos = await header.evaluate((el) => getComputedStyle(el).position);

  check(cta === expect.cta, `${path}: explorer-cta ${cta === expect.cta ? "" : "un"}expected (${cta})`);
  check(bookmarks === 0, `${path}: no bookmarks button, retired 1 Nov 2026 (${bookmarks})`);
  check(!/Coverage/.test(headerText), `${path}: no inline "Coverage" text in the header strip`);
  check(pos === expect.pos, `${path}: header position=${pos} (want ${expect.pos})`);
}

// ── Chrome-state table (wide viewport) ──
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
console.log("[chrome states @1280]");
// Every app/(site) page stands in the rail shell from md, as the app pages do
// (ui-jobs 498): no bar, the rail and H20 drawn, no "Open an explorer" pill.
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
  await chromeState(page, p, { bar: false });
  const siteRail = await page.locator('aside[data-anatomy="H1"] button[data-search-launcher="rail"]:visible').count();
  const siteFace = await page.locator('[data-profile-corner] [data-anatomy="H20"]:visible').count();
  const pill = await page.locator('button[aria-label="Open an explorer"]:visible').count();
  check(siteRail === 1 && siteFace === 1, `${p}: the rail's search glyph and H20 drawn (${siteRail}, ${siteFace})`);
  check(pill === 0, `${p}: no "Open an explorer" pill or grid glyph, ui-jobs 503 (${pill})`);
}

// ── The app surfaces from `md` up: no bar, everything in the rail and the row ──
console.log("[app chrome @1280 on /ethereum/liquity-v2]");
await chromeState(page, "/ethereum/liquity-v2", { bar: false });
const rail = page.locator('aside[aria-label="Rails"]');
// The rail's mark goes home and the sidebar toggle under it opens the wallet
// panel (H15.1, ui-jobs 514); the rail draws no separate search glyph.
const railLauncher = await rail.locator('button[data-anatomy="H15.1"]:visible').count();
check(railLauncher === 1, `the brand rail carries the sidebar toggle (${railLauncher})`);
const railHome = await rail.locator('a[href="/"][data-rail-home]').count();
check(railHome === 1, `the rail's mark links home (${railHome})`);
// The theme switch stands at the rail's foot from md (Miles 13 Nov 2026):
// one button that steps Light → Dark → Auto → Light.
const railSwitch = rail.locator('button[data-theme-switch="rail"]');
const railTheme = [];
for (let i = 0; i < 4; i++) {
  railTheme.push(await railSwitch.getAttribute("data-theme-current"));
  await railSwitch.dispatchEvent("click");
  await page.waitForTimeout(150);
}
const railCycle = railTheme.join(",");
check(
  (await railSwitch.count()) === 1 &&
    ["light,dark,system,light", "dark,system,light,dark", "system,light,dark,system"].includes(railCycle),
  `the brand rail carries one theme button at its foot, stepping Light → Dark → Auto (${railCycle})`,
);
// Leave the theme as the run found it: three more presses go round once.
for (let i = 0; i < 3; i++) await railSwitch.dispatchEvent("click");
// The grid glyph (497) went with ui-jobs 503: the chooser is in the wallet panel.
const railGrid = await rail.locator("button[data-chooser-trigger]").count();
check(railGrid === 0, `the brand rail carries no grid glyph, ui-jobs 503 (${railGrid})`);
const railBookmarks = await rail.locator('button[aria-label="Bookmarks"]').count();
check(railBookmarks === 0, `the brand rail carries no bookmarks button, retired 1 Nov 2026 (${railBookmarks})`);
// The rail is a surface, not a margin: an opaque background, and the same one
// the cards take (`bg-raised`).
const railBg = await rail.evaluate((el) => {
  const want = getComputedStyle(document.documentElement).getPropertyValue("--surface-raised").trim();
  const probe = document.createElement("div");
  probe.style.backgroundColor = want;
  document.body.appendChild(probe);
  const raised = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return { bg: getComputedStyle(el).backgroundColor, raised };
});
console.log("   ", JSON.stringify(railBg));
check(railBg.bg !== "rgba(0, 0, 0, 0)" && railBg.bg !== "transparent", `the rail paints a background (${railBg.bg})`);
check(railBg.bg === railBg.raised, `the rail takes the raised surface tone (${railBg.bg} vs ${railBg.raised})`);
// The beta pill (H25, ui-jobs 769): an outlined, rounded label under the mark,
// inside the rail's home link, in the rail's upper half; no button, no tab
// stop of its own.
const pill = await page.evaluate(() => {
  const r = document.querySelector('aside[aria-label="Rails"]');
  const el = r.querySelector('[data-beta-pill="rail"]');
  const mark = r.querySelector("[data-rail-mark]");
  if (!el || !mark) return null;
  const b = el.getBoundingClientRect();
  return {
    text: el.textContent.trim(),
    radius: getComputedStyle(el).borderTopLeftRadius,
    inHomeLink: !!el.closest('a[href="/"][data-rail-home]'),
    tag: el.tagName,
    underMark: b.top >= mark.getBoundingClientRect().bottom && b.top - mark.getBoundingClientRect().bottom <= 12,
    inUpperHalf: b.bottom < window.innerHeight / 2,
  };
});
check(pill !== null, "the rail draws the beta pill");
if (pill) {
  console.log("   ", JSON.stringify(pill));
  check(/^beta$/i.test(pill.text), `the beta pill reads Beta (${pill.text})`);
  check(parseFloat(pill.radius) >= 7, `the beta pill is rounded (${pill.radius})`);
  check(pill.inHomeLink && pill.tag === "SPAN", `the beta pill is part of the home link (${pill.tag})`);
  check(pill.underMark && pill.inUpperHalf, "the beta pill sits under the mark");
}

// ── The protocol title row: size, case, tracking, and the chain's label on it ──
console.log("[protocol title row @1280 on /ethereum/liquity-v2]");
const title = await page.evaluate(() => {
  const link = document.querySelector("[data-rail-identity]");
  const span = link.querySelector("span");
  const icon = link.querySelector("svg, img");
  const cs = getComputedStyle(span);
  // The chain's label (ui-jobs 497) stands where the chooser did; the
  // chooser is the rail's.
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
  `the title row draws no chooser; the rail carries it (${JSON.stringify(rowMenus)})`,
);

// ── The control cluster stays hard right where the bar exists ──
// The bar is drawn below md only, on every page (ui-jobs 68, 498).
console.log("[control cluster @390 on /blog]");
const narrow = await browser.newPage({ viewport: { width: 390, height: 800 } });
await narrow.goto(BASE + "/blog", { waitUntil: "networkidle" });
const geo = await narrow.evaluate(() => {
  const header = document.querySelector("header");
  const container = header.querySelector("div");
  const cluster = header.querySelector("[data-header-cluster]");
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

// ── A position view draws the wallet heading and no chooser (decision 0052) ──
// The chain switch stays on the home page, the listings, the info and markets
// pages; the protocol's name in the card's sidebar is the way to the explorer
// (ui-jobs 430), and no line under the heading names the protocol.
console.log("[position view: no chooser, the sidebar link @1280]");
await page.goto(BASE + "/ethereum/liquity-v2", { waitUntil: "networkidle" });
const trovePath = await page.evaluate(() => {
  const a = [...document.querySelectorAll('a[href^="/ethereum/liquity-v2/trove/"]')][0];
  return a ? new URL(a.href).pathname : null;
});
if (!trovePath) {
  check(false, "found a trove link on the Liquity V2 listing to open a position view with");
} else {
  await page.goto(BASE + trovePath, { waitUntil: "networkidle" });
  // Decision 0052: the wallet heading frames a position page; the card's
  // sidebar name links to the explorer. The chooser is in the wallet panel
  // (ui-jobs 503), whose glyph is drawn here once, in the rail.
  const posTrigger = await page.locator("button[data-search-launcher]:visible").count();
  const posRail = await page.locator('aside[data-anatomy="H1"] button[data-search-launcher]:visible').count();
  check(
    posTrigger === 1 && posRail === 1,
    `a position view draws the panel's glyph once, in the rail, at 1280 (${posTrigger}, ${posRail})`,
  );
  await page.waitForSelector("[data-anatomy='C20'] a[data-rail-identity]", { timeout: 15000 }).catch(() => {});
  const posLink = await page
    .locator("[data-anatomy='C20'] a[data-rail-identity]")
    .first()
    .getAttribute("href")
    .catch(() => null);
  check(posLink === "/ethereum/liquity-v2", `a position view's sidebar name links to the explorer (${posLink})`);
  const posLine = await page.locator("[data-position-wallet-row] [data-rail-identity]").count();
  check(posLine === 0, `the wallet heading draws no protocol line (${posLine})`);
  const posBar = await page.locator("header").first().isVisible();
  check(posBar === false, `a position view draws no top bar at 1280 (${posBar})`);
}

// ── Coverage reachability from an explorer ──
// The AppFooter's quiet Coverage link was retired deliberately (`7778cf09`,
// 2026-09-02, "trim the chrome around the list"). The chain switcher's panel
// carries the path now — CHAIN-AWARE, pointing at the coverage page whose
// matrix contains the explorer the reader is on.
//
// The chooser is in the wallet panel (ui-jobs 503), opened by the search's
// glyph: in the rail from `md`, in the bar below it. The chooser opens on
// Ethereum whatever the page (ui-jobs 497); another chain's door is one press
// on its glyph.
// The chooser carries no coverage link (Miles, 5 Nov 2026): the count is of
// the chain's explorer rows, and of coverage links, which must be none.
async function chooserRows(target, slug, chainName) {
  await target.locator("button[data-search-launcher]:visible").click();
  await target.waitForSelector("[data-explorer-chooser]", { state: "visible", timeout: 5000 }).catch(() => {});
  if (chainName) await target.locator(`[data-switcher-tabs] [role="tab"][aria-label="${chainName}"]`).click();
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
  console.log("[chrome on /base/moonwell — Base is launched]");
  await page.goto(BASE + "/base/moonwell", { waitUntil: "networkidle" });
  const baseChainTrigger = await page.locator("button[data-search-launcher]:visible").count();
  check(baseChainTrigger === 1, `a Base rail draws the panel's glyph once (${baseChainTrigger})`);
  const baseLabel = await page.locator("[data-anatomy='H3'] [data-chain-label='base']").count();
  check(baseLabel === 1, `a Base rail names its chain on the title row (${baseLabel})`);
  const switcherCovBase = await chooserRows(page, "base", "Base");
  check(switcherCovBase >= 1, `chooser lists Base's explorers, no coverage link, on a Base rail (${switcherCovBase})`);
  const baseRows = await page.locator('[data-explorer-chooser] a[data-switcher-explorer][href^="/base/"]').count();
  check(baseRows >= 1, `the chooser lists the Base explorer rows (${baseRows})`);
  await page.keyboard.press("Escape");
  const wipStrip = await page.locator("[data-work-in-progress]").count();
  check(wipStrip === 0, `a launched rail carries no work-in-progress strip (${wipStrip})`);
  await shoot(page, "chain-switcher-coverage", { fullPage: false });
} else console.log(pausedReason("block chrome on /base/moonwell"));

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
// Below `md` the brand rail does not render: the bar is the sidebar toggle,
// which opens the panel (H15.1), the Rails mark centred as a link home (every
// page, home included) with the beta pill to its right in the same link
// (ui-jobs 769), and H20 (rails-ops TO-DO-ui-jobs 67, 68, 507, 514).
const mRail = await mob.locator('aside[aria-label="Rails"]').isVisible();
check(mRail === false, `mobile draws no brand rail (${mRail})`);
const mLauncher = await mob.locator('header button[data-anatomy="H15.1"]:visible').count();
check(mLauncher === 1, `mobile header keeps the panel's launcher (${mLauncher})`);
const mBookmarks = await mob.locator('header button[aria-label="Bookmarks"]').count();
check(mBookmarks === 0, `mobile header carries no bookmarks button, retired 1 Nov 2026 (${mBookmarks})`);
const mToggle = await mob.locator('header button[aria-label^="Switch to"]:visible').count();
check(mToggle === 0, `mobile header carries no theme toggle, its switch is at the wallet panel's foot (${mToggle})`);
const mSwitcherAll = await mob.locator("button[data-chooser-trigger]").count();
check(mSwitcherAll === 0, `mobile draws no grid glyph, ui-jobs 503 (${mSwitcherAll})`);
const mOrder = await mob.evaluate(() => {
  const c = document.querySelector('header button[data-search-launcher="header"]');
  const f = document.querySelector('header [data-anatomy="H20"]');
  return !!c && !!f && c.getBoundingClientRect().right <= f.getBoundingClientRect().left && !!c.querySelector("svg");
});
check(mOrder, "mobile header: the sidebar toggle at the left, H20 at the right (ui-jobs 514)");
const mHome = await mob.locator('header a[href="/"][data-home-brand]:visible').count();
check(mHome === 1, `mobile header's centred brand links home (${mHome})`);
const mWordmark = await mob.locator("header a[data-home-brand]").first().innerText();
const mHomeName = await mob.locator("header a[data-home-brand]").first().getAttribute("aria-label");
check(
  /^beta$/i.test(mWordmark.trim()) && mHomeName === "Rails home, beta",
  `mobile header's home link reads Beta and is named "Rails home, beta" (${mWordmark.trim()} / ${mHomeName})`,
);
const mPill = await mob.locator('header a[data-home-brand] [data-beta-pill="header"]:visible').count();
check(mPill === 1, `mobile header's home link carries the beta pill (${mPill})`);
// The phone header on home (ui-jobs 514): the toggle on the left, H20 on the
// right, the mark and the beta pill centred, no "Start here" (it is in H20's menu).
// The panel's top row closes it from the toggle's place. The mark and the beta
// pill are at the centre, as on every page (ui-jobs 769).
const mHomePage = await browser.newPage({ viewport: { width: 390, height: 800 } });
await mHomePage.goto(BASE + "/", { waitUntil: "networkidle" });
const mStart = await mHomePage.locator('header[data-anatomy="H2"] a[href="/start"]').count();
check(mStart === 0, `home @390: the header carries no Start here (${mStart})`);
const mHomeBrand = await mHomePage.locator("header [data-home-brand]").count();
check(mHomeBrand === 1, `home @390: the header draws the mark and the beta pill (${mHomeBrand})`);
const launcher = mHomePage.locator('header button[data-search-launcher="header"]');
const lBox = await launcher.boundingBox();
await launcher.click();
await mHomePage.waitForTimeout(500);
// Below md the theme switch stands at the panel's foot (Miles 13 Nov 2026).
const panelTheme = await mHomePage.evaluate(() => {
  const p = document.querySelector('[data-anatomy="H16"]')?.getBoundingClientRect();
  const g = document.querySelector('[data-theme-switch="panel"]');
  const r = g?.getBoundingClientRect();
  return {
    label: g?.textContent.trim() ?? "",
    atFoot: !!p && !!r && r.height > 0 && Math.round(p.bottom - r.bottom) <= 24,
  };
});
check(
  /^Theme: (Light|Dark|Auto)$/.test(panelTheme.label) && panelTheme.atFoot,
  `home @390: the wallet panel carries the theme switch at its foot (${JSON.stringify(panelTheme)})`,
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
const mHeaderBeta = await mHomePage.locator('header[data-anatomy="H2"]').first().innerText();
check(/beta/i.test(mHeaderBeta), "home @390: the header carries the beta pill");
// The profile control's menu (ui-jobs 504, 582, 586; Miles 13 Nov 2026,
// mockup): a menu button; with nothing saved, Start here first, then two
// sections, Saved views (its header a link with no toggle, the empty line
// under its hairline) and Advanced
// (closed until opened, the inspector switch inside), no other group and no
// theme switch; a full-width sheet at the foot of the screen (ui-jobs 507)
// below md; Escape closes it and returns focus.
const h20 = mHomePage.locator('header [data-anatomy="H20"]');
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
    sheet.themes === 0 &&
    sheet.empty &&
    sheet.items === "/start,/saved-views,/saved-views",
  `home @390: H20 opens a full-width sheet at the screen's foot over a dim: Start here first, then the sections Saved views (no toggle, the empty line and its learn more) and Advanced (closed), no other group, no theme switch (${JSON.stringify(sheet)})`,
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
const dHeaderBeta = await page.locator('[data-beta-pill="header"]:visible').count();
check(dHeaderBeta === 0, `@1280: the header's beta pill is hidden, the rail carries it (${dHeaderBeta})`);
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
