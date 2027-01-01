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
// chevron. A Liquity V2 redeemer's sample page, which has no pane: the Lifetime
// flows header's chevron after its heading, and no ⋮. An Aave vault holder's
// page, whose chart stands in its pane: no Lifetime flows header and no
// position card. An Aave V4 position on the main spoke: its card's liquidation row.
// A card opened in place (its tools, number column, Explanation | Figures
// strip, event ⋮ and the tools' reveal: 2d to 2h, 4a to 4d, 5l, 5m, 5o,
// 5q) is read by verify-cards-in-place.mjs, on a redeemer's sample page.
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
// "Not changed by this event" on an untouched side, "After this event" on one
// that moved by less than a row (`data-sheet-touched="under-row"`), and the
// first never on a touched one, the breakdown's carry-forward names, and the Risk and Limits rows the
// family's sheet builder names (components/protocol/liquity/liquity-cells.tsx
// and content/liquity-v2/event-prose.yaml; components/protocol/aave-v3/
// aave-family-sheet.tsx). The sheet stands under the opened card's Figures
// tab, or the pane's; the tabs' own checks are verify-card-tabs.mjs.
//
// Repointed for ui-jobs 432: the card rows' toggles left with 322/330, so 1d,
// 1e, 1f, 1i, 1j, 1k, 3a and 5p are dropped, 1g reads the menu alone, and 4i
// (Aave V4) reads the Liquidates at stat. 1a, 1c, 1h and 4f to 4h left with the
// position card. 5j reads that no phone row draws a chevron.
//
// Run:  BASE=http://localhost:3109 node scripts/verify/verify-disclosure-grammar.mjs

import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { CLOSED_GROUP, openGroup } from "./lib/group-rows.mjs";
import { waitOnFigures } from "./lib/card-tabs.mjs";
import { allHeads, headItems, waitHeads } from "./lib/t1-heads.mjs";
import {
  FIGURE_TAB_WORDS,
  figureTabWords,
  openFigureTab,
  openPaneTab,
  OVERVIEW_ONLY,
  paneBody,
  paneReadLands,
  selectRow,
} from "./lib/event-pane.mjs";
import { shownRoute, passExit, pausedReason } from "./lib/shown-chains.mjs";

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
/** Its cards stand beside a pane. Its cards opened in place were read here
 *  until the page moved onto PositionPage; those checks are in
 *  verify-cards-in-place.mjs. */
/** Lifetime flows on a page without a pane, where its header (F1) is drawn. */
const REDEEMER = "/ethereum/liquity-v2/redeemer/0x9630000000000000000000000000000000000002?fixture=sample";
const HOLDER =
  "/ethereum/aave-v3/vaults/0x7bc3485026ac48b6cf9baf0a377477fff5703af8/0x634826fb67d4eb9633f0011fae8e23cf99acd6f0";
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

// Stated and passed over, as the paused sheet subjects are: the run ends PASS
// or FAIL on what it reads.
if (!shownRoute(BASEDOLLAR) && inPart(BASEDOLLAR))
  console.log(
    pausedReason(
      "skipped a fork's cards opened in place: the head's words (5a, 5c, 5d, 5e) and a redemption's (5b, 5b2)",
    ),
  );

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

// ── 1. Liquity V2's page at 1280, a pointer that hovers ───────────
// The page draws no position card; the card's ⋮ (C17)
// opens from the position heading's share button.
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

// ── 2. Lifetime flows, 1280: its header on a page without a pane, and none beside one ──
if (inPart(REDEEMER)) {
  const { ctx, page, errors } = await open(1280, REDEEMER);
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
      help: !!row.querySelector("[data-flow-help]"),
    }))
    .catch(() => null);
  check(
    "2b. the Lifetime flows header draws no ⋮ and no ?",
    !!flowsHead && !flowsHead.menu && !flowsHead.help,
    JSON.stringify(flowsHead),
  );
  // This page draws events and a price, no bars, so the ? is the chart's. A
  // press before hydration is lost: it is pressed until its words show.
  const howTo = page.locator("[data-lifetime-flows-panel] [data-flow-help] button").first();
  const modal = page.locator('[role="dialog"][aria-label="How to read the events and charts"]');
  for (let i = 0; i < 10 && !(await modal.isVisible()); i++) {
    await howTo.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
  const stillOpen = await f1
    .locator("[data-flows-toggle]")
    .getAttribute("aria-expanded", { timeout: 5000 })
    .catch(() => null);
  check(
    "2c. the chart's ? opens how to read it and the panel stays open",
    (await modal.isVisible()) && stillOpen === "true",
    stillOpen,
  );
  check("2j. no page error", errors.length === 0, errors.join("; "));
  await ctx.close();
}
if (inPart(HOLDER)) {
  const { ctx, page, errors } = await open(1280, HOLDER);
  // The chart draws in the pane once the page has its days.
  const strip = page.locator("[data-event-pane] [data-flow-strip]").first();
  const drawn = await strip.waitFor({ timeout: 120000 }).then(
    () => true,
    () => false,
  );
  const heads = await page.locator('[data-anatomy="F1"], [data-flows-toggle], [data-flow-sync]').count();
  check(
    "2k. beside a pane the chart draws there, with no Lifetime flows header and no Sync to chart",
    drawn && heads === 0,
    `chart in the pane: ${drawn}, ${heads} header or button(s)`,
  );

  // The page draws no position card, so 4f to 4h (its price strip and chevron)
  // left with it.
  const cards = await page.locator("[data-position-card-shell], [data-card-disclosure-toggle]").count();
  check("2m. the vault holder's page draws no position card", cards === 0, `${cards} found`);

  // 2i retired (ui-jobs 309 step 11): "no event ⋮ on the opened card". Since
  // ui-jobs 250 the event page is reached from the row's ⋮ ("View event page")
  // on every family, Liquity V2 included, and the number is plain text.
  check("2l. no page error", errors.length === 0, errors.join("; "));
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

// ── 4. An Aave V4 position's overview ───────────────────────────────────────────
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

/** Open the first group (a redemption run): from its ⋮ since ui-jobs 250. */
async function openFolder(page) {
  const folder = page.locator(CLOSED_GROUP).first();
  if (await folder.count()) await openGroup(page, folder).catch(() => {});
  await page.waitForTimeout(2500);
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
    // `tabs`: the parts with a tab, where it is not all three. The account owed
    // nothing in any market at this event (read from the chain), so Debt has
    // none; Risk and limits holds the price chart alone. `why` is printed with
    // the checks this skips.
    tabs: ["collateral", "risk"],
    headings: ["Collateral"],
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
    pane: true,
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
        total: seen(e.querySelector('[data-sheet-row="total"]')) ?? "",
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
    const tabs = s.tabs ?? ["collateral", "debt", "risk"];
    const want = ["overview", ...tabs].map((t) => FIGURE_TAB_WORDS[t]);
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
    const headedBy = { collateral: headings[0], debt: headings.slice(1).join(), risk: panelHeadings.join() };
    const wantHeaded = tabs.map((t) => headedBy[t]);
    check(
      `6f. ${s.name}: each tab draws its part alone, its breakdown on: ${wantHeaded.map((h) => h || "no panel").join(" | ")}`,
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
    `6c. ${s.name}: an untouched side reads "${UNTOUCHED}" once, a side moved by less than a row reads "After this event", neither it nor a touched side the first (${untouched.length} untouched of ${sides.length})`,
    sides.length > 0 &&
      sides.every(
        (x) =>
          ["true", "false", "under-row"].includes(x.touched) &&
          x.untouched === (x.touched === "false" ? 1 : 0) &&
          (x.touched !== "under-row" || x.total.startsWith("After this event")),
      ),
    JSON.stringify(sides.map((x) => [x.side, x.touched, x.untouched, x.total])),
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
