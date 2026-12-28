// A card opened in place, on the page (rails-ops TO-DO-ui-jobs 295, 302, 370).
// ---------------------------------------------------------------------------
// Moved out of verify-disclosure-grammar.mjs when the Aave vault holder's page
// moved onto PositionPage: beside a pane no card opens in place, and no row
// draws its number, chevron or tools. These checks need a page whose cards
// open in place on a shown chain. Every Ethereum position page stands a pane;
// the Base pages have none (no PositionPage), so this script waits for Base to
// come back from PAUSED_CHAINS and for its subject to be repointed to a Base
// page. Until then it is out of the daily pass and run-all (`SKIPS` in
// run-all.mjs; its name holds no `disclosure-grammar`, so `ONLY=` for that
// script does not pick it up). Run by hand, a page whose rows stand beside a
// pane reports each part NOT CHECKED and the run ends INCOMPLETE.
//
// What it reads, at 1280 with a pointer that hovers:
// 2d to 2h  the card: the chevron in the header's row tools after the ⋮, the
//           number in the number column, the tools hidden until the row is
//           hovered, the opened card's Explanation | Figures strip open on
//           Explanation, the sheet's breakdown switch at the strip's right end.
// 4a to 4e  the event ⋮ in the header; a press or Enter on it opens Open event
//           page, Copy transaction hash and leaves the card closed; T6 holds
//           the "?" and no ⋮.
// 5l, 5m    every head: no icon without its amount, the chevron last.
// 5o, 5q    the row's tools hidden at rest, shown on hover, hidden on leave;
//           shown at once on keyboard focus.
//
// Run:  BASE=http://localhost:3109 node scripts/verify/verify-cards-in-place.mjs

import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { showCardTab, waitOnFigures } from "./lib/card-tabs.mjs";
import { rowCensus } from "./lib/row-numbers.mjs";
import { notChecked, passExit } from "./lib/shown-chains.mjs";
import { allHeads, waitHeads } from "./lib/t1-heads.mjs";

/** The subject, to be repointed to a Base page whose cards open in place. */
const HOLDER =
  "/ethereum/aave-v3/vaults/0x7bc3485026ac48b6cf9baf0a377477fff5703af8/0x634826fb67d4eb9633f0011fae8e23cf99acd6f0";
const HOLDER_EVENT = "0x386ee149ce06cce688af210acd99d1b222f6bd4606e7702ca170b4b5eac5e423:77";

let checked = 0;
let failures = 0;
function check(name, ok, detail = "") {
  checked += 1;
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  return ok;
}

/** Whether the page's cards open in place: rows drawn, none beside a pane.
 *  Beside a pane (every page built on PositionPage) no card opens in place and no row draws its number or chevron,
 *  so `parts` go unread and the run ends INCOMPLETE; a page with no row is a
 *  failure. */
async function opensInPlace(page, parts) {
  const { rows, paneRows } = await rowCensus(page, { timeout: 120000 });
  if (rows > 0 && paneRows === 0) return true;
  if (paneRows > 0) notChecked(parts, `the page's ${rows} rows stand beside a pane, where no card opens in place`);
  else check(`${parts}: the timeline's rows draw`, false, "no row drawn");
  return false;
}

const browser = await chromium.launch();

async function open(width, path) {
  const ctx = await browser.newContext({ viewport: { width, height: 1000 } });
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

// ── 2. A card opened in place ────────────────────────────────────────────────
{
  const { ctx, page, errors } = await open(1280, HOLDER);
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
  check("2j. no page error", errors.length === 0, errors.join("; "));
  await ctx.close();
}

// ── 4. The event ⋮ in the header ─────────────────────────────────────────────
{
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
  check("4g. no page error", errors.length === 0, errors.join("; "));
  await ctx.close();
}

// 5d. Chain-truth families at 1280, values on: no icon beside a hidden amount,
// the chevron last.
for (const [name, path, strict] of [["A vault holder", HOLDER, false]]) {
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
{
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

await browser.close();
const code = failures ? 1 : passExit(checked);
if (code === 1) console.log(`\n${failures} CHECK(S) FAILED of ${checked}`);
if (code === 0) console.log(`\nALL ${checked} CHECKS PASS — a card opened in place holds the disclosure grammar`);
process.exit(code);
