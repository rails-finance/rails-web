// The disclosure grammar (rails-ops TO-DO-ui-jobs 295 and 302), on the page.
// ---------------------------------------------------------------------------
// One rule for every disclosure on the detail pages: the chevron sits directly
// after its heading, and the right end of a row or header holds figures, the
// number pill and a ⋮ where the section has one. On a pointer that hovers the
// chevron is hidden until its row is hovered or focused; on a touch screen it
// always shows, muted.
//
// Liquity V2 (the story Trove), whose page stands a pane beside its timeline:
// no position card, the card menu opened from the position heading's share button; a row
// states its word alone, with no chevron and nothing to expand; at 390 px no
// overflow on the page or its older first view (`?view=first`) and no row
// chevron. An Aave vault holder's page, whose cards open in place: the
// Lifetime flows header's chevron after its heading, no ⋮; a card's chevron in
// the row's tools, the number in the number column; the opened
// card's Explanation | Figures strip (ui-jobs 370), T2's breakdown switch at
// its row's right end on the Figures tab. Also there: the event ⋮ in the
// header, a press on it opening the menu and leaving the card closed, T6
// holding the "?" alone, and the position card's price strip and no card
// chevron. An Aave V4 position on the main spoke: its card's liquidation row.
// Aave V3 on Ethereum, SparkLend, Fluid, Ebisu, Asymmetry and PWN, whose
// pages have the pane too: a row's word alone, as the Liquity V2 Trove's.
//
// ui-jobs 302: on the event card header (T1) the chevron comes last in the left
// cluster, after the verb, the amounts and icons that show and any rate pill;
// an asset icon hides with its amount (≥640 px);
// the chevron appears 0.5 s after the pointer enters the header and hides at
// once on leave, keyboard focus shows it at once, the position card's rows keep
// the instant reveal.
//
// ui-jobs 330: the event sheet's words on Liquity V2 and Aave V3, read by
// counting: the switch's label in both states, the side and panel headings,
// "Not changed by this event" on an untouched side and never on a touched
// one, the breakdown's carry-forward names, and the Risk and Limits rows the
// family's sheet builder names (components/protocol/liquity/liquity-cells.tsx
// and content/liquity-v2/event-prose.yaml; components/protocol/aave-v3/
// aave-family-sheet.tsx). The sheet stands under the opened card's Figures
// tab, or the pane's; the tabs' own checks are verify-card-tabs.mjs.
//
// Repointed for ui-jobs 432: the card rows' toggles left with 322/330, so 1d,
// 1e, 1f, 1i, 1j, 1k, 3a and 5p are dropped, 1h reads the Liquidates at stat
// and 1g and 4f read the menu and the strip alone. Repointed again:
// 1a is read by 4f, 1c and 1h moved to Aave V3 as 4h and 4i (now a vault holder's and Aave V4's), 5j reads that no
// phone row draws a chevron.
//
// Run:  BASE=http://localhost:3109 node scripts/verify/verify-disclosure-grammar.mjs

import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { CLOSED_GROUP, openGroup } from "./lib/group-rows.mjs";
import { showCardTab, waitOnFigures } from "./lib/card-tabs.mjs";
import {
  figureTabWords,
  openFigureTab,
  openPaneTab,
  OVERVIEW_ONLY,
  paneBody,
  paneReadLands,
  selectRow,
} from "./lib/event-pane.mjs";
import { shownRoute, notChecked, passExit, pausedReason } from "./lib/shown-chains.mjs";
import { rowCensus } from "./lib/row-numbers.mjs";

const TROVE =
  "/ethereum/liquity-v2/trove/WETH/102247037494986730506041632222868001124387697185626929998095238518734059870154";
/** The older page, kept behind the parameter: no timeline and no pane. */
const TROVE_FIRST = `${TROVE}?view=first`;
/** A Trove whose cards open in place, a run of redemptions among them. On a
 *  paused chain (PAUSED_CHAINS) it serves the paused page. */
const BASEDOLLAR =
  "/base/basedollar/wstETH/35503968854505941585891917177059866138830265432583817156640567483056892500874";
const EBISU = "/ethereum/ebisu/WBTC/75911241408635389930317354588378809432274724767733080584082611717827843647638";
const ASYMMETRY =
  "/ethereum/asymmetry/sUSDS/8309122898133156698498852897464396224593631760337811282458430493454418132410";
const AAVE = "/ethereum/aave-v3/0xfe28854b855ab09a47adbd893a5f580cdffc5820?market=core";
/** The page's fixture, for its rows' words. It reads nothing at an event's block, so it draws no sheet. */
const SPARK = "/ethereum/spark/0x5fa45fa45fa45fa45fa45fa45fa45fa45fa45fa4?fixture=sample";
/** Sections 2, 4, 5d and 5e read its cards opened in place. The page is built
 *  on PositionPage now and stands a pane, so `opensInPlace` reports those parts
 *  unread (INCOMPLETE) until they move to a page whose cards open in place or
 *  are deleted. The card is verify-card-tabs.mjs's, which has a sheet. */
const HOLDER =
  "/ethereum/aave-v3/vaults/0x7bc3485026ac48b6cf9baf0a377477fff5703af8/0x634826fb67d4eb9633f0011fae8e23cf99acd6f0";
const HOLDER_EVENT = "0x386ee149ce06cce688af210acd99d1b222f6bd4606e7702ca170b4b5eac5e423:77";
/** The page's fixture, an open position whose overview states the drop to liquidation; read by 4i. */
const AAVE_V4 = "/ethereum/aave-v4/spoke/main/0x1111111111111111111111111111111111111111?fixture=sample";
const FLUID = "/ethereum/fluid/19428";
const STORE = "rails-open-cards-v1";
/** `PARTS=fixtures` reads only the fixture pages, `PARTS=live` only the live
 *  ones; unset, both. run-all.mjs runs the two as separate rows, so a live page
 *  that is slow to answer cannot run the fixtures out of time. */
const PARTS = process.env.PARTS ? process.env.PARTS.split(",").map((x) => x.trim()) : null;
const inPart = (path) => !PARTS || PARTS.includes(path.includes("fixture=") ? "fixtures" : "live");

let checked = 0;
let failures = 0;
let skipped = 0;
/** A check a subject without panels leaves out, stated in the run. */
const skip = (what, why) => {
  skipped += 1;
  console.log(`SKIP  ${what} — ${why}`);
};
function check(name, ok, detail = "") {
  checked += 1;
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  return ok;
}

/** Whether the page's cards open in place: rows drawn, none beside a pane.
 *  Beside a pane (every page built on PositionPage, the vault holder's
 *  included) no card opens in place and no row draws its number or chevron,
 *  so `parts` go unread and the run ends INCOMPLETE; a page with no row is a
 *  failure. */
async function opensInPlace(page, parts) {
  const { rows, paneRows } = await rowCensus(page, { timeout: 120000 });
  if (rows > 0 && paneRows === 0) return true;
  if (paneRows > 0) notChecked(parts, `the page's ${rows} rows stand beside a pane, where no card opens in place`);
  else check(`${parts}: the timeline's rows draw`, false, "no row drawn");
  return false;
}

if (!shownRoute(BASEDOLLAR) && inPart(BASEDOLLAR))
  notChecked("a fork's cards opened in place: the head's words (5a, 5c, 5d, 5e) and a redemption's (5b, 5b2)");

const browser = await chromium.launch();

async function open(width, path, { touch = false, store = null } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height: 1000 },
    hasTouch: touch,
    isMobile: touch,
  });
  if (store)
    await ctx.addInitScript(
      ([k, v]) => {
        try {
          localStorage.setItem(k, v);
        } catch {}
      },
      [STORE, JSON.stringify(store)],
    );
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  return { ctx, page, errors };
}

/** The opacity of a timeline row's tools (its ⋮ and chevron). */
const toolsOpacity = (card) =>
  card
    .locator('[data-anatomy="T1"] [data-row-tools]')
    .first()
    .evaluate((el) => Number(getComputedStyle(el).opacity))
    .catch(() => null);

/** The gap, in px, from the end of `textSel`'s text to the chevron in `scope`. */
const chevGap = (scope, textSel) =>
  scope
    .evaluate((root, textSel) => {
      const chev = root.querySelector("[data-disc-chev]");
      const text = textSel ? root.querySelector(textSel) : root;
      if (!chev || !text) return null;
      const range = document.createRange();
      const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
      let last = null;
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.textContent.trim()) last = n;
      if (!last) return null;
      range.selectNodeContents(last);
      return Math.round(chev.getBoundingClientRect().left - range.getBoundingClientRect().right);
    }, textSel)
    .catch(() => null);

/** The timeline's first card outside any group, with its number pill. */
async function firstCard(page, word = /./) {
  const lone = '[data-event-id]:not([data-group-frame] *) [data-skel-section="detail-event"]';
  const card = page
    .locator(`${lone}:has([data-event-number]):has([data-evt-head-chev])`)
    .filter({ has: page.locator("[data-t1-word]", { hasText: word }) })
    .first();
  await card.waitFor({ timeout: 120000 }).catch(() => {});
  const id = await card.evaluate((c) => c.closest("[data-event-id]").getAttribute("data-event-id")).catch(() => "");
  // By id from here: a row above it may draw late.
  const row = page.locator(`[data-event-id="${id}"]`).first();
  return {
    pill: row.locator("[data-event-number]").first(),
    card: row.locator('[data-skel-section="detail-event"]').first(),
  };
}

/** The header's layout: whether the pill is the last thing on its line, and
 *  where the chevron and the ⋮ stand. */
const headerLayout = (card) =>
  card.locator('[data-anatomy="T1"]').evaluate((t1) => {
    const pill = t1.querySelector("[data-event-number]");
    const chev = t1.querySelector("[data-evt-head-chev]");
    const menu = t1.querySelector("[data-event-menu]");
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
    };
    const p = pill?.getBoundingClientRect();
    const lineItems = [...t1.querySelectorAll("span, a, button, svg, img")].filter((el) => {
      if (!vis(el) || !p || el === pill || pill.contains(el)) return false;
      const r = el.getBoundingClientRect();
      return r.bottom > p.top && r.top < p.bottom;
    });
    const pillLast = !!p && lineItems.every((el) => el.getBoundingClientRect().right <= p.right + 0.5);
    return {
      pillLast,
      pillInHead: !!pill,
      chev: !!chev && vis(chev),
      menu: !!menu,
      menuBeforePill: !!menu && !!p && menu.getBoundingClientRect().right <= p.left + 0.5,
    };
  });

// ── 1. Liquity V2's page at 1280, a pointer that hovers ───────────
// The page draws no position card; the card's ⋮ (C17)
// opens from the position heading's share button. The card's parts are read on Aave V3
// in section 4: 1a by 4f, 1c and 1h as 4h and 4i.
if (inPart(TROVE)) {
  const { ctx, page, errors } = await open(1280, TROVE);
  check("1280 reports a pointer that hovers", await page.evaluate(() => matchMedia("(hover: hover)").matches));
  const headingMenu = page.locator("[data-position-heading-menu] [data-card-menu]").first();
  await headingMenu.waitFor({ state: "attached", timeout: 120000 }).catch(() => {});
  const cards = await page.locator("[data-position-card-shell]").count();
  check("1a2. the Trove page draws no position card", cards === 0, `${cards} found`);
  const menuPlace = await headingMenu
    .evaluate((menu) => ({
      button: !!menu.querySelector(":scope > button[aria-haspopup]"),
      anatomy: menu.getAttribute("data-anatomy"),
    }))
    .catch(() => null);
  check(
    "1b. the card menu (C17) opens from the position heading's share button",
    !!menuPlace && menuPlace.button && menuPlace.anatomy === "C17",
    JSON.stringify(menuPlace),
  );
  // 1d, 1e, 1f dropped: they read the card rows' toggles and chevrons
  // ([data-card-row-toggle]); 322/330 made every card line a stat (C18) and
  // retired the toggle with the card chevron (C9, ui-jobs 295).

  // The share button opens the card menu. Pressed until it does: a press before
  // hydration is lost with no trace.
  // It opens under the heading, in columns (Miles, 27 Dec 2026).
  const menuRows = page.locator('[data-heading-part] [role="menu"]').first();
  let menuOpen = false;
  for (let i = 0; i < 6 && !menuOpen; i++) {
    await headingMenu
      .locator(":scope > button")
      .click({ timeout: 10000 })
      .catch(() => {});
    menuOpen = await menuRows
      .waitFor({ state: "visible", timeout: 5000 })
      .then(() => true)
      .catch(() => false);
  }
  check("1g. a press on the heading's share button opens the card menu", menuOpen);
  // ui-jobs 530: C17 carries "Save position", at the head of its column, before
  // the exports there.
  const c17Rows = await menuRows
    .locator('[role="menuitem"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-menu-item") ?? e.textContent.trim().split("\n")[0]))
    .catch(() => []);
  // The Trove's menu names its rows by their words, "Save this Trove".
  const saveAt = c17Rows.findIndex((t) => t === "save-position" || /^Saved?( this Trove)?(?=[A-Z]|$)/.test(t));
  const exportAt = c17Rows.findIndex((t) => /^View as Markdown/i.test(t));
  check(
    "1g2. the card menu carries Save position before the exports",
    saveAt > 0 && saveAt < exportAt,
    JSON.stringify(c17Rows),
  );
  await page.keyboard.press("Escape");
  // 1i, 1j, 1k dropped: they read the opened row's key in rails-open-cards-v1
  // and the 209 card key; no card row opens since 322/330.
  await ctx.close();
  check("1l. no page error", errors.length === 0, errors.join("; "));
}

// ── 2. A vault holder: Lifetime flows and a card opened in place, 1280 ──────────
if (inPart(HOLDER)) {
  const { ctx, page, errors } = await open(1280, HOLDER);
  const f1 = page.locator('[data-anatomy="F1"]').first();
  await f1.waitFor({ timeout: 120000 }).catch(() => {});
  const flowsGap = await chevGap(f1.locator("[data-flows-toggle]"), "[data-flows-title]");
  check(
    "2a. the Lifetime flows chevron follows its heading",
    flowsGap != null && flowsGap >= 0 && flowsGap <= 8,
    `${flowsGap}px`,
  );
  // The panel's ⋮ held only Inspect provenance and left with it (ui-jobs 625).
  const flowsHead = await f1
    .evaluate((row) => ({
      menu: !!row.querySelector("[data-panel-menu]"),
      help: !!row.querySelector('[data-anatomy="F16"]'),
    }))
    .catch(() => null);
  check(
    "2b. the Lifetime flows header draws no ⋮ and no ?",
    !!flowsHead && !flowsHead.menu && !flowsHead.help,
    JSON.stringify(flowsHead),
  );
  // The bars stand behind the panel's button, collapsed by default. A press
  // before hydration is lost: each is pressed until what it opens shows.
  const howTo = page.locator('[data-flow-help="F16"] button').first();
  const openView = page.locator('[data-flows-view-toggle="compact"]').first();
  for (let i = 0; i < 10 && !(await howTo.isVisible()); i++) {
    await openView.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
  const modalSel = '[role="dialog"][aria-label="How to read the bars"]';
  for (let i = 0; i < 10 && !(await page.locator(modalSel).isVisible()); i++) {
    await howTo.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
  const modal = await page
    .locator(modalSel)
    .waitFor({ state: "visible", timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  const stillOpen = await f1.locator("[data-flows-toggle]").getAttribute("aria-expanded");
  check(
    "2c. the bars' ? opens How to read the bars and the panel stays open",
    modal && stillOpen === "true",
    stillOpen,
  );
  await page.keyboard.press("Escape");

  if (await opensInPlace(page, "a vault holder's card opened in place (2d to 2h)")) {
    const row = page.locator(`[data-event-id="${HOLDER_EVENT}"]`).first();
    const card = row.locator('[data-skel-section="detail-event"]').first();
    await row
      .locator("[data-event-number]")
      .first()
      .waitFor({ timeout: 120000 })
      .catch(() => {});
    await card.scrollIntoViewIfNeeded().catch(() => {});
    const layout = await headerLayout(card).catch(() => null);
    // Repointed (ui-jobs 309 step 11): since ui-jobs 250 the number stands in
    // the row's number column, and every timeline card's ⋮
    // carries "View event page" (the number is plain text).
    check(
      "2d. the card: the chevron stands in the header, the number in the number column",
      !!layout &&
        layout.chev &&
        !layout.pillInHead &&
        (await card.locator("[data-number-column] [data-event-number]").count()) > 0,
      JSON.stringify(layout),
    );
    // Repointed: a timeline row's chevron stands at the row's
    // right end after its ⋮, in the row's tools, which show while the row is
    // hovered.
    const toolsPlace = await card
      .locator('[data-anatomy="T1"]')
      .evaluate((t1) => {
        const tools = t1.querySelector("[data-row-tools]");
        const chev = tools?.querySelector("[data-evt-head-chev]");
        const menu = tools?.querySelector("[data-event-menu]");
        if (!chev || !menu) return null;
        return Math.round(chev.getBoundingClientRect().left - menu.getBoundingClientRect().right);
      })
      .catch(() => null);
    check(
      "2e. the card: the chevron stands in the row's tools, after the ⋮",
      toolsPlace != null && toolsPlace >= 0 && toolsPlace <= 12,
      `${toolsPlace}px`,
    );
    const head = card.locator('[data-anatomy="T1"] > div').first();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(400);
    const restOp = await toolsOpacity(card);
    await head.hover({ position: { x: 200, y: 20 } });
    await page.waitForTimeout(400);
    const hoverOp = await toolsOpacity(card);
    check(
      "2f. the card: the row's ⋮ and chevron are hidden until the row is hovered",
      restOp === 0 && hoverOp === 1,
      `${restOp} → ${hoverOp}`,
    );
    await head.click({ position: { x: 200, y: 20 } });
    // 2h (ui-jobs 370, replacing T3's row with the chevron after its words): the
    // opened card's explanation and figures are the strip's two tabs, and it
    // opens on Explanation.
    await card
      .locator('[data-anatomy~="T2"]')
      .first()
      .waitFor({ state: "attached", timeout: 60000 })
      .catch(() => {});
    await card
      .locator("[data-card-tab]")
      .first()
      .waitFor({ state: "attached", timeout: 30000 })
      .catch(() => {});
    const strip = await card
      .evaluate((c) => ({
        tabs: [...c.querySelectorAll('[role="tablist"] [data-card-tab]')].map((b) => [
          b.getAttribute("data-card-tab"),
          b.textContent.trim(),
        ]),
        open: c.querySelector("[data-card-tab-open]")?.getAttribute("data-card-tab-open") ?? null,
      }))
      .catch(() => null);
    check(
      "2h. the card: the opened card draws the Explanation | Figures strip, open on Explanation",
      JSON.stringify(strip?.tabs) ===
        JSON.stringify([
          ["explanation", "Explanation"],
          ["figures", "Figures"],
        ]) && strip.open === "explanation",
      JSON.stringify(strip),
    );
    // 2g (ui-jobs 330): the opened card's T2 is the event sheet, which draws no
    // ledger cell, so the Collateral and Debt rows' chevrons are gone with it;
    // its one disclosure is the breakdown switch, on the Figures tab at the
    // right end of the tab strip (decision 0044), measured to the strip's
    // content edge.
    await waitOnFigures(card, "[data-sheet-switch]", 60000);
    const switchPlace = await card
      .locator('[role="tablist"]')
      .first()
      .evaluate((row) => {
        const b = row.querySelector("[data-sheet-switch]");
        if (!b) return null;
        const edge = row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight);
        return { rightGap: Math.round(edge - b.getBoundingClientRect().right) };
      })
      .catch(() => null);
    check(
      "2g. the card: the sheet's breakdown switch stands at the right end of the tab strip",
      !!switchPlace && switchPlace.rightGap >= 0 && switchPlace.rightGap <= 2,
      JSON.stringify(switchPlace),
    );
  }
  // 2i retired (ui-jobs 309 step 11): "no event ⋮ on the opened card". Since
  // ui-jobs 250 the event page is reached from the row's ⋮ ("View event page")
  // on every family, Liquity V2 included, and the number is plain text.
  check("2j. no page error", errors.length === 0, errors.join("; "));
  await ctx.close();
}

// ── 3. Liquity V2 at 390, a touch screen: the page and its older first view ──
// `?view=first` draws the first view on a preview and under `next dev`
// (lib/shared/position-maps.ts), and the full page on production. A
// `next start` server on localhost is read as `next dev`, and fails here.
const host = new URL(BASE).hostname;
const drawsFirstView =
  ["localhost", "127.0.0.1", "[::1]", "dev.rails.finance"].includes(host) ||
  (host.endsWith(".vercel.app") && !["rails-web.vercel.app", "rails-web-onboarding.vercel.app"].includes(host));
for (const [name, path, ready] of [
  ["first view", TROVE_FIRST, "[data-first-view-headline], [data-first-view-outcome]"],
  ["Trove page", TROVE, "[data-event-id]"],
].filter(([, path]) => inPart(path))) {
  const { ctx, page, errors } = await open(390, path, { touch: true });
  check(`390 ${name} reports no hover`, await page.evaluate(() => !matchMedia("(hover: hover)").matches));
  const drawn = await page
    .locator(ready)
    .first()
    .waitFor({ timeout: 120000 })
    .then(() => true)
    .catch(() => false);
  if (path === TROVE_FIRST) {
    if (!drawn && !drawsFirstView) {
      console.log(`SKIP  3b, 3c. ${name}: not drawn; production opens the full page on ?view=first`);
      await ctx.close();
      continue;
    }
    check(`3a. ${name}: drawn on ?view=first`, drawn, host);
  }
  // The old 3a is dropped: it read the card rows' chevrons on touch ([data-card-row]
  // [data-disc-chev]); 322/330 retired the row toggles.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`3b. ${name}: no horizontal overflow`, overflow <= 0, `${overflow}px`);
  check(`3c. ${name}: no page error`, errors.length === 0, errors.join("; "));
  await ctx.close();
}

// ── 4. A vault holder: the event ⋮ in the header ──────────────────────────────
if (inPart(HOLDER)) {
  const { ctx, page, errors } = await open(1280, HOLDER);
  if (await opensInPlace(page, "a vault holder's event ⋮ and T6 (4a to 4e)")) {
    const pill = page.locator("[data-event-id] [data-event-number]").first();
    await pill.waitFor({ timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const card = page.locator("[data-event-id]").first();
    const layout = await headerLayout(card).catch(() => null);
    check(
      // Repointed (ui-jobs 309 step 11): the number left the header for the
      // number column with ui-jobs 250.
      "4a. the event ⋮ stands in the header, the number in the number column",
      !!layout && layout.chev && layout.menu && !layout.pillInHead,
      JSON.stringify(layout),
    );
    // Pressed until the menu shows: a press before hydration is lost.
    for (let i = 0; i < 6; i++) {
      await card
        .locator("[data-event-head-menu] [data-event-menu] > button")
        .click({ timeout: 10000 })
        .catch(() => {});
      const shown = await card
        .locator('[data-event-menu] [role="menu"]')
        .waitFor({ state: "visible", timeout: 5000 })
        .then(() => true)
        .catch(() => false);
      if (shown) break;
    }
    const items = await card
      .locator('[data-event-menu] [role="menu"] [data-menu-item]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-menu-item")))
      .catch(() => []);
    // ui-jobs 535, 1184: Open event page, Copy transaction hash, and no row that
    // hides the type of event.
    const after = items.slice(1);
    const order = ["copy-hash", "hide-group"];
    check(
      "4b. a press on it opens the menu: Open event page, Copy transaction hash",
      items[0] === "view-page" &&
        items[1] === "copy-hash" &&
        after.every((i) => order.includes(i)) &&
        after.every((i, k) => k === 0 || order.indexOf(after[k - 1]) < order.indexOf(i)),
      JSON.stringify(items),
    );
    const closed = await card.locator('[data-anatomy="T2"]').count();
    check("4c. and leaves the card closed", closed === 0, `${closed} T2 found`);
    await page.keyboard.press("Escape");
    await card
      .locator('[data-event-menu] [role="menu"]')
      .waitFor({ state: "hidden", timeout: 3000 })
      .catch(() => {});
    await card.locator("[data-event-head-menu] [data-event-menu] > button").focus();
    await page.keyboard.press("Enter");
    const byKey = await card
      .locator('[data-event-menu] [role="menu"]')
      .waitFor({ state: "visible", timeout: 3000 })
      .then(() => true)
      .catch(() => false);
    const closedKey = await card.locator('[data-anatomy="T2"]').count();
    check("4d. Enter on the ⋮ opens the menu and leaves the card closed", byKey && closedKey === 0, `${closedKey} T2`);
    await page.keyboard.press("Escape");
    await card
      .locator('[data-anatomy="T1"] > div')
      .first()
      .click({ position: { x: 100, y: 20 } });
    // T6 ends the explanation, on the opened card's Explanation tab (ui-jobs 370).
    await card
      .locator('[data-anatomy~="T2"]')
      .first()
      .waitFor({ state: "attached", timeout: 30000 })
      .catch(() => {});
    await showCardTab(card, "explanation");
    await card
      .locator('[data-anatomy="T6"]')
      .first()
      .waitFor({ state: "attached", timeout: 30000 })
      .catch(() => {});
    const t6 = await card
      .locator('[data-anatomy="T6"]')
      .first()
      .evaluate((el) => ({ menu: !!el.querySelector("[data-event-menu]"), help: el.querySelectorAll("button").length }))
      .catch(() => null);
    check("4e. T6 holds the ? and no ⋮", !!t6 && !t6.menu && t6.help >= 1, JSON.stringify(t6));
  }
  // 4f repointed (322/330): the card rows' open state left with their toggles.
  const summary = await page.locator('[data-anatomy~="P1"] [data-position-strip]').count();
  const inHead = await page.locator("[data-card-header] [data-position-strip]").count();
  check(
    "4f. the position card: the price strip in its footer row",
    summary === 1 && inHead === 0,
    `${summary} strip, ${inHead} in the heading row`,
  );
  const oldChevron = await page.locator("[data-card-disclosure-toggle], [data-card-chevron]").count();
  check("4h. no card chevron", oldChevron === 0, `${oldChevron} found`);
  check("4g. no page error", errors.length === 0, errors.join("; "));
  await ctx.close();
}

// 4i. Aave V4: 1h moved here from Liquity V2. An overview that states its
// health factor carries the drop that brings it to 1 (aave-v4-first-view.tsx).
if (inPart(AAVE_V4)) {
  const { ctx, page, errors } = await open(1280, AAVE_V4);
  const figures = page.locator(`[data-first-view-figure]${OVERVIEW_ONLY}`);
  await page
    .locator(`[data-first-view-figure="Liquidates on a drop of"]${OVERVIEW_ONLY}`)
    .first()
    .waitFor({ timeout: 45000 })
    .catch(() => {});
  const labels = await figures
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-first-view-figure")))
    .catch(() => []);
  // Below the line only: at or past it no fall is left to state.
  const stated = await page
    .locator(`[data-first-view-figure="Health factor"]${OVERVIEW_ONLY} > :last-child`)
    .first()
    .innerText({ timeout: 2000 })
    .catch(() => "");
  const factor = Number(
    stated
      .replaceAll(",", "")
      .match(/\d+(\.\d+)?/g)
      ?.pop() ?? NaN,
  );
  check(
    "4i. an overview with its health factor carries the drop to liquidation",
    labels.length > 0 && !Number.isNaN(factor) && (factor <= 1 || labels.includes("Liquidates on a drop of")),
    `health factor ${Number.isNaN(factor) ? "not read" : factor}, ${JSON.stringify(labels)}`,
  );
  check("4j. no page error", errors.length === 0, errors.join("; "));
  await ctx.close();
}

// ── 5. ui-jobs 302: the chevron last, the icon with its amount, the delay ──

/** A T1 head's visible leaf items, left to right: the words, the icons ("IMG")
 *  and the chevron ("CHEV"), up to the date. `last` is whether the chevron is
 *  the last of them on the left cluster (before the right end's date/time). */
const headItems = (t1) =>
  t1.evaluate((el) => {
    const vis = (e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
    };
    const chev = el.querySelector("[data-evt-head-chev]");
    const meta = el.querySelector(".evt-meta");
    const items = [...el.querySelectorAll("span, img")]
      .filter((e) => vis(e) && !e.querySelector("span, img") && !(meta && meta.contains(e)))
      .map((e) => {
        if (chev && chev.contains(e)) return "CHEV";
        if (e.tagName === "IMG") return e.hasAttribute("data-party-icon") ? "PARTY" : "IMG";
        return e.textContent.trim();
      })
      .filter((t, i, a) => t && !(t === "CHEV" && a[i - 1] === "CHEV"));
    return { items, chev: !!chev && vis(chev), last: items.length > 0 && items[items.length - 1] === "CHEV" };
  });

/** Every T1 on the page that has a chevron: [number, words] with the images
 *  counted, so a family-wide "no icon" and "chevron last" reads in one call. */
async function allHeads(page) {
  const heads = page.locator('[data-anatomy="T1"]');
  const n = Math.min(await heads.count(), 40);
  const out = [];
  for (let i = 0; i < n; i++) {
    const h = await headItems(heads.nth(i)).catch(() => null);
    if (h && h.chev) out.push(h);
  }
  return out;
}

/** Open the first group (a redemption run): from its ⋮ since ui-jobs 250. */
async function openFolder(page) {
  const folder = page.locator(CLOSED_GROUP).first();
  if (await folder.count()) await openGroup(page, folder).catch(() => {});
  await page.waitForTimeout(2500);
}

async function waitHeads(page) {
  await page
    .locator('[data-anatomy="T1"]')
    .first()
    .waitFor({ timeout: 180000 })
    .catch(() => {});
  await page.waitForTimeout(3000);
}

/** An adjust of one leg, in the head's words. */
const ONE_LEG = ["Added collateral", "Withdrew collateral", "Borrowed", "Repaid"];

// 5a. Basedollar at 1280. Values is retired (0045): the head reads
// words, a past participle and at most one clause, with the chevron after the
// last. A timeline row's word is drawn twice in T1, as the
// spine's node and first on T1's line.
if (shownRoute(BASEDOLLAR) && inPart(BASEDOLLAR)) {
  const { ctx, page, errors } = await open(1280, BASEDOLLAR);
  await waitHeads(page);
  const heads = await allHeads(page);
  const leg = heads.find((h) => ONE_LEG.includes(h.items[0]));
  check(
    "5a. 1280: a card of one leg holds the word and the chevron, no icon",
    !!leg && !leg.items.includes("IMG") && leg.last && leg.items.every((t) => t === "CHEV" || t === leg.items[0]),
    JSON.stringify(leg?.items ?? heads.map((h) => h.items[0])),
  );
  const opening = page.locator('[data-anatomy="T1"]').filter({ hasText: "Opened trove" }).last();
  await opening.scrollIntoViewIfNeeded().catch(() => {});
  const open1 = await headItems(opening).catch(() => null);
  check(
    '5c. 1280: the open card\'s chevron follows "Opened trove" (or its delegate clause)',
    !!open1 &&
      open1.items[0] === "Opened trove" &&
      open1.last &&
      !open1.items.includes("IMG") &&
      !open1.items.some((t) => /%$/.test(t)),
    JSON.stringify(open1?.items),
  );
  const strays = heads.filter((h) => !h.last);
  check("5d. 1280: every head ends on its chevron", heads.length > 0 && strays.length === 0, JSON.stringify(strays));
  check("5e. no page error", errors.length === 0, errors.join("; "));
  await ctx.close();
}
if (shownRoute(BASEDOLLAR) && inPart(BASEDOLLAR)) {
  const { ctx, page, errors } = await open(1280, BASEDOLLAR);
  await waitHeads(page);
  await openFolder(page);
  const heads = await allHeads(page);
  const redemption = heads.find((h) => h.items[0] === "Redeemed");
  check(
    "5b. 1280: a redemption card reads Redeemed \u00b7 Collateral and debt reduced, then the chevron",
    !!redemption &&
      redemption.last &&
      redemption.items
        .join(" ")
        .replace(/ \u00b7 /g, " ")
        .includes("Redeemed Collateral and debt reduced") &&
      redemption.items.indexOf("CHEV") === redemption.items.length - 1,
    JSON.stringify(redemption?.items),
  );
  check("5b2. no page error", errors.length === 0, errors.join("; "));
  await ctx.close();
}

// 5s. Liquity V2, Ebisu, Asymmetry, Aave V3 and SparkLend at 1280: beside a pane
// a row states its word alone. A press selects it, so it has no chevron and
// expands nothing. `last` is the word of the row the timeline ends on, `also`
// one it reads besides.
for (const { of, path, last, also } of [
  { of: "Trove", path: TROVE, last: /^Opened trove/, also: /^Repaid$/ },
  { of: "Ebisu Trove", path: EBISU, last: /^Opened trove/, also: /^Withdrew$/ },
  { of: "Asymmetry Trove", path: ASYMMETRY, last: /^Opened trove/, also: /^(Redeemed|\d[\d,]* redemptions?)$/ },
  { of: "Aave V3 account", path: AAVE, last: /^Supplied/, also: /^Withdrew$/ },
  { of: "SparkLend account", path: SPARK, last: /^Supplied/, also: /^Withdrew$/ },
  { of: "Fluid position", path: FLUID, last: /^Opened position$/, also: /^Withdrew$/ },
].filter((s) => inPart(s.path))) {
  const { ctx, page, errors } = await open(1280, path);
  await page
    .locator("[data-event-id] [data-pane-title]")
    .filter({ hasText: last })
    .first()
    .waitFor({ state: "attached", timeout: 180000 })
    .catch(() => {});
  const rows = await page.locator("[data-event-id] [data-pane-card]").evaluateAll((els) =>
    els.map((el) => {
      const title = el.querySelector("[data-pane-title]");
      return {
        word: title?.textContent.trim() ?? "",
        icons: title?.querySelectorAll("img").length ?? 0,
        chev: el.querySelectorAll("[data-evt-head-chev], [data-disc-chev], [aria-expanded]").length,
      };
    }),
  );
  // A group is one row with no event's id: its word counts among the page's.
  const words = new Set(
    (await page.locator("[data-pane-card] [data-pane-title]").allTextContents()).map((t) => t.trim()),
  );
  check(
    `5s. 1280: the ${of}'s rows read their words, ${also.source} and ${last.source} among them, none blank and no icon`,
    [...words].some((w) => also.test(w)) &&
      [...words].some((w) => last.test(w)) &&
      rows.every((r) => r.word !== "" && r.icons === 0),
    `${rows.length} rows: ${[...words].join(", ")}`,
  );
  const chevs = rows.filter((r) => r.chev > 0);
  check(`5t. 1280: no ${of} row draws a chevron or expands`, rows.length > 0 && chevs.length === 0, `${chevs.length}`);
  // An event's row holds no control at its right end (ui-jobs 1184): a press
  // there chooses the row.
  const row = page.locator("[data-event-id] [data-pane-card]:not([data-pane-at])").first();
  await row.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" })).catch(() => {});
  await page.waitForTimeout(600);
  const next = await row.getAttribute("data-pane-card").catch(() => null);
  const tools = await row.locator("[data-row-tools]").count();
  const box = await row.boundingBox();
  if (box) await page.mouse.click(box.x + box.width - 24, box.y + 28);
  await page.waitForTimeout(1500);
  const at = await page
    .locator("[data-pane-at]")
    .first()
    .getAttribute("data-pane-card")
    .catch(() => null);
  check(
    `5u. 1280: the ${of}'s event row has no control at its right end, and a press there chooses the row`,
    tools === 0 && next != null && at === next,
    `${tools} tools: pressed ${next}, chosen ${at}`,
  );
  check(`5v. ${of}: no page error`, errors.length === 0, errors.join("; "));
  await ctx.close();
}

// 5f and 5g retired (0045): they were the Values-off pass of 5a and 5d, and
// Values no longer exists, so 5a and 5d cover the one head.

// 5c. Liquity V2 at 390: a phone row's caption carries no chevron.
if (inPart(TROVE)) {
  const { ctx, page, errors } = await open(390, TROVE);
  await page
    .locator("[data-event-id]")
    .first()
    .waitFor({ timeout: 180000 })
    .catch(() => {});
  await page.waitForTimeout(3000);
  // 5i retired (ui-jobs 309 step 11): "390: Repay #148 reads Repay, the
  // amount, the icon, the chevron". Below 640px the timeline draws no T1
  // header; the caption on the spine carries the row and the spine its
  // amounts and icons (mobile decision 16, event-card.tsx).
  // 5j repointed: below 640px an event row carries no words
  // (a tap opens its drawer) and a note row's caption holds only its date,
  // so no row draws a chevron.
  const rows = await page.locator("[data-event-id]").count();
  const chevs = await page
    .locator("[data-evt-head-chev], [data-note-caption] [data-disc-chev]")
    .evaluateAll(
      (els) =>
        els.filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
        }).length,
    )
    .catch(() => -1);
  check("5j. 390: no Liquity row draws a chevron", rows > 0 && chevs === 0, `${chevs} shown over ${rows} rows`);
  check("5k. no page error", errors.length === 0, errors.join("; "));
  await ctx.close();
}

// 5d. Chain-truth families at 1280, values on: no icon beside a hidden amount,
// the chevron last.
for (const [name, path, strict] of [["A vault holder", HOLDER, false]].filter(([, path]) => inPart(path))) {
  const { ctx, page, errors } = await open(1280, path);
  await waitHeads(page);
  if (!(await opensInPlace(page, `${name}'s heads, values on (5l, 5m)`))) {
    check(`5n. ${name}: no page error`, errors.length === 0, errors.join("; "));
    await ctx.close();
    continue;
  }
  const heads = await allHeads(page);
  const isAmount = (t) => /^[+−-]?\s?[<\d]/.test(t ?? "");
  const stray = heads.filter((h) =>
    strict ? h.items.includes("IMG") : h.items.some((t, i) => t === "IMG" && !isAmount(h.items[i - 1])),
  );
  const unlast = heads.filter((h) => !h.last);
  check(
    `5l. ${name} 1280, values on: ${heads.length} heads, ${strict ? "no icon in any" : "no icon without its amount"}`,
    heads.length > 0 && stray.length === 0,
    JSON.stringify(stray.slice(0, 2)),
  );
  check(
    `5m. ${name} 1280: the chevron is last in every head`,
    heads.length > 0 && unlast.length === 0,
    JSON.stringify(unlast.slice(0, 2)),
  );
  check(`5n. ${name}: no page error`, errors.length === 0, errors.join("; "));
  await ctx.close();
}

// 5e. The reveal: a timeline row's tools show while the row is hovered and
// hide on leave, a 150 ms fade each way; instant on keyboard
// focus.
if (inPart(HOLDER)) {
  const { ctx, page, errors } = await open(1280, HOLDER);
  await waitHeads(page);
  if (await opensInPlace(page, "the row tools' reveal (5o, 5q)")) {
    const { card } = await firstCard(page);
    await card.scrollIntoViewIfNeeded();
    const head = card.locator('[data-anatomy="T1"] > div').first();
    const op = () => toolsOpacity(card);
    await page.mouse.move(2, 2);
    await page.waitForTimeout(600);
    const rest = await op();
    await head.hover({ position: { x: 200, y: 20 } });
    await page.waitForTimeout(400);
    const shown = await op();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(400);
    const left = await op();
    check(
      "5o. T1: the row's tools hidden at rest, shown 400 ms after entering, hidden 400 ms after leaving",
      rest === 0 && shown === 1 && left === 0,
      `${rest} · ${shown} · ${left}`,
    );
    // 5p dropped: it read the card row's chevron on hover ([data-card-row]
    // [data-disc-chev]); 322/330 retired the row toggles.
    await page.mouse.move(2, 2);
    await page.waitForTimeout(400);
    await page.evaluate(() => document.activeElement?.blur?.());
    const focusTarget = card
      .locator(
        '[data-anatomy="T1"] [data-event-menu] > button, [data-anatomy="T1"] [role="button"], [data-anatomy="T1"] button',
      )
      .first();
    const hasFocusable = (await focusTarget.count()) > 0;
    if (hasFocusable) {
      await page.keyboard.press("Tab");
      // Walk the tab order until focus sits inside this card's header.
      let inside = false;
      for (let i = 0; i < 200 && !inside; i++) {
        inside = await head.evaluate(
          (h) =>
            h.contains(document.activeElement) ||
            h.closest("[data-skel-section]")?.querySelector('[data-anatomy="T1"]')?.contains(document.activeElement) ||
            false,
        );
        if (!inside) await page.keyboard.press("Tab");
      }
      await page.waitForTimeout(250);
      const focusOp = inside ? await op() : null;
      check(
        "5q. keyboard focus in the T1 header shows its ⋮ and chevron within 250 ms",
        inside && focusOp === 1,
        `${inside} · ${focusOp}`,
      );
    } else {
      check(
        "5q. keyboard focus in the T1 header shows its ⋮ and chevron within 250 ms",
        false,
        "no focusable control in the header",
      );
    }
  }
  check("5r. no page error", errors.length === 0, errors.join("; "));
  await ctx.close();
}

// ── 6. ui-jobs 330: the event sheet's words ──────────────────────────────
// Each subject is an event opened by its `?at=` landing; `rows` are the Risk
// and Limits rows in order, `params` the breakdown's rows, `optional` the rows
// a sheet draws only where they apply (a batch's management fee, eMode).
// `panels: false`: a sheet that states its two sides alone (Moonwell).
const SHEET_WORDS_SUBJECTS = [
  {
    name: "Liquity V2 Trove …545773770 #3",
    path: "/ethereum/liquity-v2/trove/WETH/29779854367542649123526514384205099621162281315544372345570836626121545773770",
    // The sheet stands in the pane's Figures tab, a part of it under each of
    // the tabs there.
    pane: true,
    id: "0xe5509980170a44f3f5878afd1b13d3e797cba9789b1509de475fcb9fb97ad930_1",
    risk: ["LTV", "Liquidates at"],
    limits: ["Interest Rate"],
    params: ["Max LTV", "Critical Collateral Ratio (CCR)"],
    optional: ["Management fee"],
    // The liquidation reserve, a footnote under Risk and Limits (ui-jobs 388).
    note: /^0\.0375 WETH \(\$[\d,.]+\) held as the liquidation reserve$/,
  },
  {
    name: "Aave V3 0x9ff6…0de5 Borrow",
    path: "/ethereum/aave-v3/0x9ff679ef5e663a223c5ef07fd191e9e7eda90de5",
    pane: true,
    id: "borrow:0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2:0x2b82089ec595c4609440e634572811db526179653f67dea0bb4c324b0511f417:4",
    risk: ["Health factor", "Collateral can fall"],
    limits: ["LTV", "Still borrowable"],
    params: ["Max LTV", "Liquidation threshold"],
    optional: ["E-Mode"],
  },
  {
    name: "Aave V3 0xc593…5948 Repay with collateral",
    path: "/ethereum/aave-v3/0xc593352eefa7c45863525a3194870929fd6f5948",
    pane: true,
    id: "transfer_out:0x4d5f47fa6a74757f35c14fd3a6ef8e3c9bc514e8:0x7e796baa18541a2018cb7c06f7079bcea2b9591f0ffd00232bad7cc847c4da2e:28",
    risk: ["Health factor", "Collateral can fall"],
    limits: ["LTV", "Still borrowable"],
    params: ["Max LTV", "Liquidation threshold"],
    optional: ["E-Mode"],
  },
  // The families that moved to the sheet (ui-jobs 330), one subject each, the
  // fixtures verify-event-share.mjs holds. `carried`: the sides whose carry
  // layer stands on this event; `closes: false`, a carry layer with no Before
  // row (Frankencoin's).
  {
    // Quiet since September 2023, so the row stays on the page.
    name: "Spark",
    path: "/ethereum/spark/0x0298d28efed13158bb33dc0e7e0b9f7e8fa9ad71",
    pane: true,
    id: "borrow:0x37f8b34cebe4ede79eadad59b3984bdca265aa0bd518f11393059869df6fbaca:99",
    risk: ["Health factor", "Collateral can fall"],
    limits: ["LTV", "Still borrowable"],
    params: ["Max LTV", "Liquidation threshold"],
    optional: [],
    carried: 2,
  },
  {
    name: "Moonwell",
    path: "/ethereum/moonwell/0x9781f72f15ff9d961f5b0aaf1d93b40c23905f05",
    pane: true,
    id: "0x1f10abf19d6af3e4f41901ac9576026d9a08de07792cec138e18112df462b183-4",
    // The two sides alone; `why` is printed with the checks this skips.
    panels: false,
    why: "Risk and Limits need the Comptroller at the event's block, which the page does not read",
    carried: 1,
  },
  {
    name: "Compound V2",
    path: "/ethereum/compound-v2/0x1a6bae20f70691ce1755a003c4560879b7798910",
    pane: true,
    id: "repay:6db9b0118adb0763a140babff113b07c206215d112d7b0365c6aca31f77b3105:0",
    // Compound's docs' terms since ui-jobs 631 (`1a6d0171`): no health factor,
    // the borrow limit used and the account liquidity.
    risk: ["Collateral can fall"],
    limits: ["Borrow limit used", "Account liquidity"],
    params: ["ETH collateral factor"],
    optional: [],
    carried: 2,
  },
  {
    name: "Dolomite",
    path: "/ethereum/dolomite/0xe6705fccaf951870ef24463c88a81f31610efba4/53264333596970428064010753932179380014364720754547549633613121572245119207273",
    pane: true,
    id: "deposit:7a188131629ca1733dfe5b2068842a9ee5df52eca7b522f905352f42c96bf7f6:8:self",
    risk: ["Margin ratio", "Collateral can fall"],
    limits: ["Borrowing limit used", "Still borrowable"],
    params: ["Minimum margin", "weETH margin premium", "WETH margin premium"],
    optional: [],
    carried: 2,
  },
  {
    name: "Liquity V1",
    path: "/ethereum/liquity-v1/0x8eb2e0cebcd191625037a042c9edf67b7f7fd74c",
    pane: true,
    id: "0x279c6976b089bdb2fde79c11eea756c46ef01dd8dc1ea1e05b4049cd893137d6-420",
    risk: ["Collateral ratio", "Liquidates at"],
    limits: ["LUSD to the minimum"],
    params: ["Minimum ratio", "Recovery-mode ratio"],
    optional: [],
    headings: ["Collateral", "Debt", "Liquidation reserve, in the debt"],
    carried: 0,
  },
  {
    name: "Ebisu",
    path: EBISU,
    pane: true,
    id: "0x8496531fb5d25fc73d0d2df3695176b44d86f057871e9b89a5de224f16590a18-0",
    // Ebisu's docs' terms (decision 0065); "Critical ratio" is Rails's.
    risk: ["Collateralization ratio", "Liquidation price"],
    limits: ["Interest rate"],
    params: ["Minimum Collateral Ratio", "Critical ratio"],
    optional: [],
    // The escrow states its amount alone on the WBTC branch: no WETH price.
    note: /^0\.0375 WETH held as the liquidation reserve$/,
    carried: 2,
  },
  {
    name: "MakerDAO",
    path: "/ethereum/makerdao/0x226ede73e2efae6a1acf4f162b8e28caee3aaeb4",
    pane: true,
    id: "frob:0xb23e4a4d2a5dc6a25010c0c123f3a680e892ed16ec9e347ee1fdf39f918a7e35:498",
    risk: ["Collateral ratio", "Liquidates at"],
    limits: ["Collateral allows"],
    params: ["Minimum ratio", "Minimum debt"],
    // The fee in force, from the rate log, where the page holds it.
    optional: ["Stability fee"],
    carried: 2,
  },
  {
    name: "Polaris",
    path: "/sepolia/polaris/usdp/166",
    id: "cdp_updated:0xc12e8b48a67cb713800b900f19091df1a8bafff6c3b7a0f3f42bac9d0c3e5999:10",
    risk: ["Collateral ratio", "Liquidates at"],
    limits: ["Primary rate", "Reserve-to-debt ratio"],
    params: ["Minimum ratio", "Liquidation penalty, Earn Pool"],
    optional: [],
    note: /^0\.0375 pETH \(\$[\d,.]+\) held in escrow$/,
    carried: 2,
  },
  {
    name: "Frankencoin",
    path: "/ethereum/frankencoin/0x6377a63b2a8caa1db4190a5419d2dc9215d74a3f",
    pane: true,
    id: "minting_update:807177d0a82fcc6d334f645792264052d59164a85f52f6c0d2db116a11afb93d:143",
    risk: ["Liquidation price"],
    limits: ["Expiry", "Interest"],
    params: ["Reserve requirement", "Challenge phase length"],
    optional: [],
    carried: 2,
    closes: false,
  },
  {
    name: "f(x)",
    path: "/ethereum/fx/wsteth-249",
    pane: true,
    id: "0x8766352d623d50606f8a6929ee945523619b5e9c81a83d5dcf740f3c15a0f795:21",
    risk: ["LTV", "Price to tick"],
    limits: ["Pool drift"],
    params: ["Rebalance line", "Liquidation line"],
    optional: [],
    carried: 2,
  },
  {
    name: "PWN",
    pane: true,
    path: "/ethereum/pwn/0x0598b250a99bd45155a6b9b04af2ee19a2e5fed0?loan=20",
    id: "paid_back:d9505efcdac9fe2798b1870ca57e03c3cb810c2c9d6b03ea52f5ace086d4cbd8:5",
    risk: ["Due date", "Default state"],
    limits: ["Repay amount"],
    params: ["Deadline as struck", "Extensions made", "Interest rate", "Extension limit"],
    optional: [],
    carried: 0,
  },
  {
    name: "Aave V4",
    pane: true,
    path: "/ethereum/aave-v4/spoke/main/0x7eac02864fbae93de38394a3e7b72a22e9b5fa09",
    id: "0x93924cd94df220dd1ab3691d52e949bc413fa9fd03838d20dae69195db1d6898-6",
    risk: ["Health factor", "Collateral can fall"],
    // The V4 docs' words (ui-jobs 627): no Max LTV row while it has no figure.
    limits: ["LTV", "Remaining borrowing power"],
    params: ["Collateral factor"],
    optional: [],
    carried: 2,
  },
  {
    name: "Compound V3",
    path: "/ethereum/compound-v3/usdc/0xd51c5283b8727206bf9be2b2db4e5673efaf519c",
    pane: true,
    id: "0x1b24d1761a9ca435f2b63b76ed2f6b7b119c9474b37e2fc2c60e7266b9e55fec-1",
    // Compound's docs' words (ui-jobs 629): the debt side is the borrow balance.
    risk: ["Borrowing capacity used", "Collateral can fall"],
    limits: ["Still borrowable", "Borrow APR"],
    params: ["WETH Borrow CF", "WETH Liquidation CF", "WBTC Borrow CF", "WBTC Liquidation CF"],
    optional: [],
    headings: ["Collateral", "Borrow balance"],
    carried: 2,
  },
  {
    name: "Fluid",
    path: "/ethereum/fluid/11044",
    pane: true,
    id: "withdraw:09dc1e0d4e197230f505de564bd5e1d7ab3ff1299462a9bf36f08d72a512ffcc:355:11044",
    risk: ["Debt to collateral ratio", "Collateral can fall"],
    limits: ["Still borrowable"],
    params: ["Collateral factor", "Liquidation threshold", "Liquidation penalty"],
    optional: [],
    carried: 2,
  },
  {
    name: "Morpho",
    path: "/base/morpho/0xd13de0ab683e6b1eef10532759d9717b65d8a8bd/0x9103c3b4e834476c9a62ea009ba2c884ee42e94e6e314a26f04d312434191836",
    id: "0x17675f8d57fdd518d7cc8c8f607588887495778d8f00f00883920b29f7e2ff78:3",
    risk: ["LTV (liquidation at 86.0%)", "Collateral can fall"],
    // Morpho's docs' word for the rate (ui-jobs 628).
    limits: ["Still borrowable", "Borrow APY"],
    params: ["LLTV", "Oracle price"],
    optional: [],
    carried: 1,
  },
  {
    name: "LlamaLend",
    path: "/ethereum/llamalend/0x100daa78fc509db39ef7d04de0c1abd299f4c6ce/0xe32a8cf93af8661ec4708ef627b255801184ad2f",
    pane: true,
    id: "repay:8acd69cf7e9ec31a63b7a6f3c93f7642826a266dc60b578707d0d072a69697b4:732:self",
    risk: ["Health", "Price to the first band"],
    limits: ["What the AMM holds"],
    params: ["Bands", "Band prices", "Liquidation discount"],
    // Drawn where the market's setter logs tell it.
    optional: ["Loan discount"],
    carried: 2,
  },
];
const UNTOUCHED = "Not changed by this event";

/** The sheet's words, read off its attributes. */
const sheetWords = (sheet) =>
  sheet.evaluate((s) => {
    // The words as they read: a heading tip's accessible name ("Collateral,
    // explain", decision 0038) sits in an .sr-only span the eye never sees.
    const seen = (el) => {
      if (!el) return "";
      const c = el.cloneNode(true);
      c.querySelectorAll(".sr-only").forEach((n) => n.remove());
      return c.textContent.replace(/\s+/g, " ").trim();
    };
    const label = (r) => seen(r.firstElementChild);
    // The switch stands on the card's tab strip (decision 0044), in the sheet
    // where the card draws no strip. The pane draws none.
    const sw = (s.closest("[data-event-id]") ?? s.closest("[data-event-pane]") ?? s).querySelector(
      "[data-sheet-switch]",
    );
    return {
      switch: sw ? { label: sw.getAttribute("aria-label"), title: sw.getAttribute("title") } : null,
      sides: [...s.querySelectorAll("[data-sheet-side]")].map((e) => ({
        side: e.getAttribute("data-sheet-side"),
        touched: e.getAttribute("data-sheet-touched"),
        heading: seen(e.querySelector("h3")),
        untouched: e.textContent.split("Not changed by this event").length - 1,
        carry: [...e.querySelectorAll('[data-sheet-layer="carry"] [data-sheet-row]')].map(label),
        before: [...e.querySelectorAll('[data-sheet-row="before"]')].map(label),
      })),
      headlines: [...s.querySelectorAll("[data-topline-headline]")].map((e) => e.getAttribute("data-topline-headline")),
      figures: s.querySelectorAll("[data-topline-figure]").length,
      breakdown: s.getAttribute("data-sheet-breakdown"),
      notes: [...s.querySelectorAll("[data-sheet-note]")].map(seen),
      panels: [...s.querySelectorAll("[data-sheet-panel]")].map((e) => ({
        panel: e.getAttribute("data-sheet-panel"),
        heading: seen(e.querySelector("h3")),
        rows: [...e.querySelectorAll("[data-sheet-row]")].filter((r) => !r.closest("[data-sheet-layer]")).map(label),
        params: [...e.querySelectorAll('[data-sheet-layer="parameters"] [data-sheet-row]')].map(label),
      })),
    };
  });

/** `got` is `want` in order, then only rows from `optional`. */
const rowsRead = (got, want, optional) =>
  JSON.stringify(got.slice(0, want.length)) === JSON.stringify(want) &&
  got.slice(want.length).every((r) => optional.includes(r));

// A subject on a paused chain (PAUSED_CHAINS) serves the paused page, so it is skipped.
const pausedSubjects = SHEET_WORDS_SUBJECTS.filter((s) => !shownRoute(s.path));
if (pausedSubjects.length)
  console.log(
    pausedReason(`skipped ${pausedSubjects.length} sheet subject(s) (${pausedSubjects.map((s) => s.name).join(", ")})`),
  );
// SHEET=<name>,<name> runs only the subjects whose name starts with one of
// them (a run scoped to the families a change reaches).
const SHEET = (process.env.SHEET ?? "")
  .split(",")
  .map((x) => x.trim())
  .filter(Boolean);
const sheetPicked = (s) => SHEET.length === 0 || SHEET.some((x) => s.name.startsWith(x));
for (const s of SHEET_WORDS_SUBJECTS.filter((s) => shownRoute(s.path) && sheetPicked(s) && inPart(s.path))) {
  // A path may carry its subject's query (PWN's `?loan=`); `at` joins it.
  const { ctx, page, errors } = await open(
    1280,
    `${s.path}${s.path.includes("?") ? "&" : "?"}at=${encodeURIComponent(s.id)}`,
  );
  // The sheet stands under the opened card's Figures tab (ui-jobs 370), or the
  // pane's for the event selected.
  const row = s.pane ? page.locator("[data-event-pane]").first() : page.locator(`[data-event-id="${s.id}"]`).first();
  const sheet = s.pane
    ? paneBody(page, "figures", s.id).locator("[data-sheet]").first()
    : row.locator('[data-anatomy~="T2"] [data-sheet]').first();
  let drawn;
  if (s.pane) {
    drawn =
      (await selectRow(page, s.id, { timeout: 120000 })) &&
      (await openPaneTab(page, "figures")) &&
      (await sheet
        .waitFor({ timeout: 60000 })
        .then(() => true)
        .catch(() => false));
  } else {
    await row
      .locator('[data-anatomy~="T2"]')
      .first()
      .waitFor({ state: "attached", timeout: 120000 })
      .catch(() => {});
    drawn = await waitOnFigures(row, '[data-anatomy~="T2"] [data-sheet]', 120000);
  }
  if (!check(`6. ${s.name}: the ${s.pane ? "pane's Figures tab" : "opened card"} draws the sheet`, drawn)) {
    await ctx.close();
    continue;
  }
  // `headings`: a family that draws an amount held beside the two sides as a
  // panel of its own (Liquity V1's reserve).
  const headings = s.headings ?? ["Collateral", "Debt"];
  const panelHeadings = s.panels === false ? [] : ["Risk", "Limits"];
  let off;
  let on = null;
  // Beside a pane the tabs under Figures stand in place of the switch: Overview
  // draws each side's total and up to two figures, each part's tab that part
  // with its breakdown (lib/shared/figure-tabs.ts).
  if (s.pane) {
    await paneReadLands(page, s.id);
    const tabs = s.panels === false ? ["collateral", "debt"] : ["collateral", "debt", "risk"];
    const want = ["Overview", "Collateral", "Debt", ...(s.panels === false ? [] : ["Risk and limits"])];
    const words = await figureTabWords(page);
    const over = (await openFigureTab(page, "overview")) ? await sheetWords(sheet).catch(() => null) : null;
    check(
      `6a. ${s.name}: the tabs under Figures read ${want.join(", ")}, and no switch stands`,
      words?.join() === want.join() && !!over && over.switch === null,
      JSON.stringify({ words, switch: over?.switch }),
    );
    check(
      `6a2. ${s.name}: Overview heads the collateral and the debt over at most two figures, and draws no side or panel`,
      !!over &&
        over.breakdown === "off" &&
        over.headlines.join() === "collateral,debt" &&
        over.figures <= 2 &&
        over.sides.length + over.panels.length === 0,
      JSON.stringify(over && { headlines: over.headlines, figures: over.figures, sides: over.sides.length }),
    );
    const parts = [];
    for (const tab of tabs)
      parts.push((await openFigureTab(page, tab)) ? await sheetWords(sheet).catch(() => null) : null);
    const headed = parts.map((p) => p && [...p.sides, ...p.panels].map((x) => x.heading).join());
    // An amount held beside the two sides is held in the debt, and stands on its tab.
    const wantHeaded = [headings[0], headings.slice(1).join(), ...(s.panels === false ? [] : [panelHeadings.join()])];
    check(
      `6f. ${s.name}: each tab draws its part alone, its breakdown on: ${wantHeaded.join(" | ")}`,
      JSON.stringify(headed) === JSON.stringify(wantHeaded) &&
        parts.every((p) => p?.breakdown === "on" && p.switch === null && p.headlines.length === 0),
      JSON.stringify(headed),
    );
    on = {
      sides: parts.flatMap((p) => p?.sides ?? []),
      panels: parts.flatMap((p) => p?.panels ?? []),
    };
    off = { ...on, notes: [...(over?.notes ?? []), ...parts.flatMap((p) => p?.notes ?? [])] };
  } else {
    off = await sheetWords(sheet).catch(() => null);
    check(
      `6a. ${s.name}: the switch reads Show breakdown (label and title)`,
      off?.switch?.label === "Show breakdown" && off.switch.title === "Show breakdown",
      JSON.stringify(off?.switch),
    );
  }
  check(
    `6b. ${s.name}: the sides read ${headings.join(", ")}, the panels ${panelHeadings.join(" and ") || "none"}`,
    JSON.stringify(off?.sides.map((x) => x.heading)) === JSON.stringify(headings) &&
      JSON.stringify(off?.panels.map((x) => x.heading)) === JSON.stringify(panelHeadings),
    JSON.stringify({ sides: off?.sides.map((x) => x.heading), panels: off?.panels.map((x) => x.heading) }),
  );
  // `note`: the gas compensation escrow's footnote line (ui-jobs 388); none
  // on a family without one.
  check(
    `6b2. ${s.name}: ${s.note ? `one footnote, ${s.note}` : "no footnote"}`,
    s.note ? off?.notes.length === 1 && s.note.test(off.notes[0]) : off?.notes.length === 0,
    JSON.stringify(off?.notes),
  );
  const sides = off?.sides ?? [];
  const untouched = sides.filter((x) => x.touched === "false");
  check(
    `6c. ${s.name}: an untouched side reads "${UNTOUCHED}" once, a touched side never (${untouched.length} untouched of ${sides.length})`,
    sides.length > 0 && sides.every((x) => x.untouched === (x.touched === "false" ? 1 : 0)),
    JSON.stringify(sides.map((x) => [x.side, x.touched, x.untouched])),
  );
  const risk = off?.panels.find((p) => p.panel === "risk");
  const limits = off?.panels.find((p) => p.panel === "limits");
  if (s.panels !== false) {
    check(
      `6d. ${s.name}: Risk reads ${s.risk.join(", ")}`,
      !!risk && rowsRead(risk.rows, s.risk, []),
      JSON.stringify(risk?.rows),
    );
    check(
      `6e. ${s.name}: Limits reads ${s.limits.join(", ")}`,
      !!limits && rowsRead(limits.rows, s.limits, s.optional),
      JSON.stringify(limits?.rows),
    );
  } else {
    skip(`6d. ${s.name}: Risk's rows`, s.why);
    skip(`6e. ${s.name}: Limits' rows`, s.why);
  }
  if (!s.pane) {
    await row
      .locator("[data-sheet-switch]")
      .first()
      .evaluate((el) => el.click())
      .catch(() => {});
    await page
      .waitForFunction((el) => el?.getAttribute("data-sheet-breakdown") === "on", await sheet.elementHandle(), {
        timeout: 10000,
      })
      .catch(() => {});
    on = await sheetWords(sheet).catch(() => null);
    check(
      `6f. ${s.name}: pressed, the switch reads Hide breakdown (label and title)`,
      on?.switch?.label === "Hide breakdown" && on.switch.title === "Hide breakdown",
      JSON.stringify(on?.switch),
    );
  }
  const onLimits = on?.panels.find((p) => p.panel === "limits");
  if (s.panels !== false)
    check(
      `6g. ${s.name}: with the breakdown on, Limits adds ${s.params.join(", ")}`,
      !!onLimits && rowsRead(onLimits.params, s.params, s.optional),
      JSON.stringify(onLimits?.params),
    );
  else skip(`6g. ${s.name}: the breakdown's Limits rows`, s.why);
  // A carry row's label may carry its price note ("Last event · $0.9999").
  const carried = (on?.sides ?? []).filter((x) => x.carry.length > 0);
  const wantCarried = s.carried ?? on?.sides.length ?? -1;
  // "Before this event" stands only where a row follows Last event in the
  // layer (decision 0042, point 10).
  check(
    `6h. ${s.name}: ${wantCarried} side(s) carry a layer that opens on Last event${s.closes === false ? "" : " and closes on Before this event where a movement row follows it"}`,
    carried.length === wantCarried &&
      carried.every(
        (x) =>
          /^Last event\b/.test(x.carry[0]) &&
          (s.closes === false ||
            (x.carry.length === 1
              ? x.before.length === 0
              : x.before.length === 1 && /^Before this event\b/.test(x.before[0]))),
      ),
    JSON.stringify(on?.sides.map((x) => [x.side, x.carry, x.before])),
  );
  check(`6i. ${s.name}: no page error`, errors.length === 0, errors.join("; "));
  await ctx.close();
}

await browser.close();
const code = failures ? 1 : passExit(checked);
if (code === 1) console.log(`\n${failures} CHECK(S) FAILED of ${checked}`);
if (code === 0) console.log(`\nALL ${checked} CHECKS PASS — the disclosure grammar holds`);
if (skipped) console.log(`${skipped} check(s) skipped, each named above with its reason`);
process.exit(code);
