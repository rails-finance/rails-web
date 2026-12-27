// The opened event card's Explanation | Figures tabs (rails-ops TO-DO-ui-jobs
// 370), on the page.
// ---------------------------------------------------------------------------
// An opened timeline card with both an explanation and figures draws
// `CardTabStrip` (components/shared/info-disclosure.tsx): two tab buttons,
// `data-card-tab="explanation"|"figures"`, and the T2 panel carries
// `data-card-tab-open`. Each card keeps its own tab; the Display preference
// "Figures first" (`figuresFirst` in localStorage `timeline-display-v3`) is the
// tab a card opens on. The event page draws no strip: the explanation (T3)
// stands open above the sheet. This script proves, on a PWN and a Maple card,
// which open in place:
//
//   a. an opened card draws the strip with exactly the two tabs, Explanation
//      then Figures, open on Explanation (1280; and at 390, opened by a tap);
//   b. a press on one card's tab leaves a second opened card's tab alone, both
//      ways;
//   c. with `figuresFirst: true` stored, a freshly opened card opens on
//      Figures, its sheet drawn;
//   d. the event page draws no strip, and T3 stands in T2 ahead of the sheet;
//   e. at 1280 the first tab's text starts where the head does: its action
//      word's text, or the badge before it where a third party acted (within
//      1px);
//   f. Learn more sits inside the Explanation region, and no part of the sheet
//      (`[data-sheet]`) is in the DOM while Explanation is open; on Figures the
//      sheet is drawn and the explanation is not;
//   g. on Figures the breakdown switch stands on the strip (decision 0044),
//      its vertical centre within 1px of the tab labels' at 1280, none inside
//      the sheet; on Explanation the card holds no switch;
//   h. at 390 the strip holds the switch on Figures too.
//
// On a Liquity V2 and an Ebisu Trove, an Aave V3 and a SparkLend account the tabs are the
// pane's beside the timeline (P), at 1280 and 390:
//
//   p. the strip under the pane's cards reads Chart, Figures, Redemptions (on a
//      Trove; then Map, where maps are drawn), each a tab controlling the one
//      card in view; Figures has its second row, Overview, Collateral, Debt,
//      Risk and limits, less a side the event's sheet states nothing of
//      (`figureTabs`). Under Overview the event's sheet stands with its
//      breakdown off and its explanation under it, Learn more inside; under
//      each part the sheet stands with its breakdown on and the explanation
//      hidden; on Chart the chart is in view and Figures is not. The pane
//      draws no breakdown switch. At 390 the event view has one row, the
//      event's tabs and then Redemptions and Map, and the chart stands over it
//      whichever is chosen;
//   q. selecting another event keeps both tabs and shows that event's sheet.
//
// Run:  BASE=http://localhost:3011 node scripts/verify/verify-card-tabs.mjs

import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { CARD_TAB_OPEN, showCardTab } from "./lib/card-tabs.mjs";
import { figureTabWords, openFigureTab, openPaneTab, paneBody, paneReadLands, selectRow } from "./lib/event-pane.mjs";
import { shownRoute, notChecked, passExit } from "./lib/shown-chains.mjs";

/** The families whose cards open in place and whose events have a page of
 *  their own (lib/shared/event-landing.ts names the others), each with a
 *  sheet. The first has the two events `b` opens. */
const SUBJECTS = [
  {
    name: "PWN loan 20",
    path: "/ethereum/pwn/0x0598b250a99bd45155a6b9b04af2ee19a2e5fed0?loan=20",
    id: "paid_back:d9505efcdac9fe2798b1870ca57e03c3cb810c2c9d6b03ea52f5ace086d4cbd8:5",
  },
  {
    name: "Maple 0xd2f8…aa97",
    path: "/ethereum/maple/0xd2f8d420b06328b50b3593da1a60f362053aaa97",
    id: "request:83c49c5687101aed6a0a1494933bb2ba8e0c85bc8d5ecabc144491332b6ee471:5",
  },
];
/** The positions whose events open in the pane, each with its tabs: `map`
 *  where one more may follow, once the position's map is read. `figureTabs`:
 *  the second row under Figures (lib/shared/figure-tabs.ts), Overview and a tab
 *  for each part the event's sheet states something of. */
const PANE_SUBJECTS = [
  {
    name: "Liquity V2 Trove …870154",
    path: "/ethereum/liquity-v2/trove/WETH/102247037494986730506041632222868001124387697185626929998095238518734059870154",
    id: "0x6b124d875bcd9a5ba55e9cc18a91268b8239444d057192d65b7e8f97cb1cf506_157",
    tabs: ["Chart", "Figures", "Redemptions"],
    figureTabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
    map: true,
  },
  {
    name: "Ebisu WBTC …647638",
    path: "/ethereum/ebisu/WBTC/75911241408635389930317354588378809432274724767733080584082611717827843647638",
    id: "0x8496531fb5d25fc73d0d2df3695176b44d86f057871e9b89a5de224f16590a18-0",
    tabs: ["Chart", "Figures", "Redemptions"],
    figureTabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
  },
  {
    name: "Aave V3 0xc593…5948",
    path: "/ethereum/aave-v3/0xc593352eefa7c45863525a3194870929fd6f5948",
    id: "borrow:0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2:0xfe55122b7ee1b28604cf49aff91b97e4e09c34168149c2227ef466bd02bafaff:4",
    tabs: ["Chart", "Figures"],
    figureTabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
  },
  {
    name: "SparkLend 0x0298…ad71",
    path: "/ethereum/spark/0x0298d28efed13158bb33dc0e7e0b9f7e8fa9ad71",
    id: "borrow:0x37f8b34cebe4ede79eadad59b3984bdca265aa0bd518f11393059869df6fbaca:99",
    tabs: ["Chart", "Figures"],
    figureTabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
  },
];
const PART_OF = { Collateral: "collateral", Debt: "debt", "Risk and limits": "risk" };
/** Learn more: T4, or the "?" a family passes into the footer
 *  (verify-anatomy-codes.mjs reads it the same way). */
const LEARN_MORE = '[data-anatomy~="T4"], button[aria-label^="Learn more"]';
const SHEET = "[data-sheet]";
const landing = (s) => `${s.path}${s.path.includes("?") ? "&" : "?"}at=${encodeURIComponent(s.id)}`;
const eventPage = (s) => s.path.replace(/(\?|$)/, `/event/${encodeURIComponent(s.id)}$1`);
const rowSel = (id) => `[data-event-id="${id}"]`;

let checked = 0;
let failures = 0;
function check(name, ok, detail = "") {
  checked += 1;
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  return ok;
}

// A subject on a paused chain (PAUSED_CHAINS) serves the paused page, so it is skipped.
const shown = (s) => shownRoute(s.path);
for (const s of SUBJECTS.filter((s) => !shown(s)))
  notChecked(`${s.name}: a card opened in place (a, c, e, f, g) and its event page (d)`);

const browser = await chromium.launch();

async function open(width, path, { touch = false, figuresFirst = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height: 1000 },
    hasTouch: touch,
    isMobile: touch,
  });
  if (figuresFirst)
    await ctx.addInitScript(() => {
      try {
        const k = "timeline-display-v3";
        const cur = JSON.parse(localStorage.getItem(k) ?? "{}");
        localStorage.setItem(k, JSON.stringify({ ...cur, figuresFirst: true }));
      } catch {}
    });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  return { ctx, page, errors };
}

/** Wait for the row's opened card to draw its strip. */
async function waitStrip(row, timeout = 120000) {
  await row
    .locator('[data-anatomy~="T2"]')
    .first()
    .waitFor({ state: "attached", timeout })
    .catch(() => {});
  return row
    .locator("[data-card-tab]")
    .first()
    .waitFor({ state: "attached", timeout: 60000 })
    .then(() => true)
    .catch(() => false);
}

/** The strip as it reads: its tabs in order, their roles and selection, the
 *  open tab, and what stands in the card under it. */
const readStrip = (row, learnMore, sheet) =>
  row.evaluate(
    (r, [learnMore, sheet]) => {
      const list = r.querySelector('[role="tablist"]');
      const t3 = r.querySelector('[data-anatomy="T3"]');
      return {
        tabs: [...r.querySelectorAll("[data-card-tab]")].map((b) => ({
          key: b.getAttribute("data-card-tab"),
          text: b.textContent.trim(),
          role: b.getAttribute("role"),
          selected: b.getAttribute("aria-selected"),
          inList: !!list && list.contains(b),
        })),
        open: r.querySelector("[data-card-tab-open]")?.getAttribute("data-card-tab-open") ?? null,
        t3: !!t3,
        learnMoreInT3: t3 ? t3.querySelectorAll(learnMore).length : 0,
        learnMore: r.querySelectorAll(learnMore).length,
        sheet: r.querySelectorAll(sheet).length,
        switches: r.querySelectorAll("[data-sheet-switch]").length,
        switchInStrip: list ? list.querySelectorAll("[data-sheet-switch]").length : 0,
        switchInSheet: r.querySelectorAll(`${sheet} [data-sheet-switch]`).length,
      };
    },
    [learnMore, sheet],
  );

const stripOk = (st, open) =>
  !!st &&
  JSON.stringify(st.tabs.map((t) => [t.key, t.text])) ===
    JSON.stringify([
      ["explanation", "Explanation"],
      ["figures", "Figures"],
    ]) &&
  st.tabs.every((t) => t.role === "tab" && t.inList && t.selected === String(t.key === open)) &&
  st.open === open;

/** The left edge of the first visible text in `el`. */
const textLeft = (loc) =>
  loc
    .evaluate((el) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim() || n.parentElement.closest(".sr-only")) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const rect = [...range.getClientRects()].find((r) => r.width > 0 && r.height > 0);
        if (rect) return { left: rect.left, text: n.textContent.trim().slice(0, 24) };
      }
      return null;
    })
    .catch(() => null);

// ── a, e, f: each subject's card at 1280 ─────────────────────────────────
for (const s of SUBJECTS.filter(shown)) {
  const { ctx, page, errors } = await open(1280, landing(s));
  const row = page.locator(rowSel(s.id)).first();
  const drawn = await waitStrip(row);
  if (!check(`a. ${s.name} @1280: the opened card draws the tab strip`, drawn)) {
    await ctx.close();
    continue;
  }
  await page.waitForTimeout(1500);
  const st = await readStrip(row, LEARN_MORE, SHEET).catch(() => null);
  check(
    `a. ${s.name} @1280: exactly Explanation then Figures, tab roles, open on Explanation`,
    stripOk(st, "explanation"),
    JSON.stringify(st && { tabs: st.tabs, open: st.open }),
  );

  const head = await textLeft(row.locator('[data-anatomy="T1"]').first());
  const tab = await textLeft(row.locator('[data-card-tab="explanation"]').first());
  // The head starts on the badge of an actor other than the owner, where it draws one before the word.
  const badge = await row
    .locator('[data-anatomy="T1"] [data-t1-badge]')
    .first()
    .evaluate((el) => el.getBoundingClientRect().left, null, { timeout: 1000 })
    .catch(() => null);
  const start = badge ?? head?.left;
  const gap = head && tab ? Math.abs(tab.left - start) : null;
  check(
    `e. ${s.name} @1280: the first tab's text starts where the head does, on its action word or the badge before it (within 1px)`,
    gap != null && gap <= 1,
    head && tab
      ? `head "${head.text}" ${head.left.toFixed(1)}${badge == null ? "" : `, its badge ${badge.toFixed(1)}`}, tab ${tab.left.toFixed(1)}`
      : "not measured",
  );

  check(
    `f. ${s.name}: on Explanation, Learn more stands inside the explanation (T3)`,
    !!st && st.t3 && st.learnMoreInT3 > 0 && st.learnMoreInT3 === st.learnMore,
    JSON.stringify(st && { t3: st.t3, learnMoreInT3: st.learnMoreInT3, learnMore: st.learnMore }),
  );
  check(
    `f. ${s.name}: on Explanation, no part of the sheet is in the DOM`,
    !!st && st.sheet === 0,
    `${st?.sheet} found`,
  );
  check(
    `g. ${s.name}: on Explanation, the card holds no breakdown switch`,
    !!st && st.switches === 0,
    `${st?.switches} found`,
  );

  const moved = await showCardTab(row, "figures");
  await row
    .locator(SHEET)
    .first()
    .waitFor({ state: "attached", timeout: 60000 })
    .catch(() => {});
  const fig = await readStrip(row, LEARN_MORE, SHEET).catch(() => null);
  check(
    `f. ${s.name}: on Figures, the sheet is drawn and the explanation is not`,
    moved === "tabbed" && stripOk(fig, "figures") && fig.sheet > 0 && !fig.t3,
    JSON.stringify(fig && { moved, open: fig.open, sheet: fig.sheet, t3: fig.t3 }),
  );
  await row
    .locator('[role="tablist"] [data-sheet-switch]')
    .first()
    .waitFor({ state: "attached", timeout: 30000 })
    .catch(() => {});
  const placed = await readStrip(row, LEARN_MORE, SHEET).catch(() => null);
  const centres = await row
    .evaluate((r) => {
      const mid = (rect) => rect.top + rect.height / 2;
      const sw = r.querySelector('[role="tablist"] [data-sheet-switch]');
      const labels = [...r.querySelectorAll("[data-card-tab]")].map((b) => {
        const range = document.createRange();
        range.selectNodeContents(b);
        return mid(range.getBoundingClientRect());
      });
      if (!sw || labels.length === 0) return null;
      return { switch: mid(sw.getBoundingClientRect()), labels };
    })
    .catch(() => null);
  const off = centres ? Math.max(...centres.labels.map((l) => Math.abs(l - centres.switch))) : null;
  check(
    `g. ${s.name} @1280: on Figures the one switch stands on the strip, none in the sheet`,
    !!placed && placed.switchInStrip === 1 && placed.switchInSheet === 0 && placed.switches === 1,
    JSON.stringify(placed && { strip: placed.switchInStrip, sheet: placed.switchInSheet, all: placed.switches }),
  );
  check(
    `g. ${s.name} @1280: the switch's vertical centre is within 1px of the tab labels'`,
    off != null && off <= 1,
    centres
      ? `switch ${centres.switch.toFixed(1)}, labels ${centres.labels.map((l) => l.toFixed(1)).join(", ")}`
      : "not measured",
  );
  check(`${s.name} @1280: no page error`, errors.length === 0, errors.join("; "));
  await ctx.close();
}

// ── a at 390: a tap opens the card (`?at=` leaves it closed under 640px) ──
{
  const s = SUBJECTS[0];
  const { ctx, page, errors } = await open(390, landing(s), { touch: true });
  const row = page.locator(rowSel(s.id)).first();
  await row.waitFor({ state: "attached", timeout: 120000 }).catch(() => {});
  const toggle = row.locator("[data-spine-toggle]").first();
  await toggle.waitFor({ state: "attached", timeout: 60000 }).catch(() => {});
  // Below 640px the opened card's panel is in the event drawer.
  const drawer = page.locator("[data-event-drawer]").first();
  for (let i = 0; i < 8 && (await drawer.locator(CARD_TAB_OPEN).count()) === 0; i++) {
    await toggle.scrollIntoViewIfNeeded().catch(() => {});
    await toggle.tap({ timeout: 5000 }).catch(() => {});
    await drawer
      .locator(CARD_TAB_OPEN)
      .first()
      .waitFor({ state: "attached", timeout: 8000 })
      .catch(() => {});
  }
  const st = await readStrip(drawer, LEARN_MORE, SHEET).catch(() => null);
  check(
    `a. ${s.name} @390: a tap opens the card on the strip, open on Explanation`,
    stripOk(st, "explanation"),
    JSON.stringify(st && { tabs: st.tabs.map((t) => t.key), open: st.open }),
  );
  await showCardTab(drawer, "figures");
  await drawer
    .locator('[role="tablist"] [data-sheet-switch]')
    .first()
    .waitFor({ state: "attached", timeout: 30000 })
    .catch(() => {});
  const fig = await readStrip(drawer, LEARN_MORE, SHEET).catch(() => null);
  check(
    `h. ${s.name} @390: on Figures the strip holds the switch, none in the sheet`,
    !!fig && fig.open === "figures" && fig.switchInStrip === 1 && fig.switchInSheet === 0,
    JSON.stringify(fig && { open: fig.open, strip: fig.switchInStrip, sheet: fig.switchInSheet }),
  );
  check(`${s.name} @390: no page error`, errors.length === 0, errors.join("; "));
  await ctx.close();
}

// ── b: two opened cards keep their own tabs ──────────────────────────────
{
  const s = SUBJECTS[0];
  const { ctx, page, errors } = await open(1280, landing(s));
  const a = page.locator(rowSel(s.id)).first();
  await waitStrip(a);
  await page.waitForTimeout(1500);
  // A second card with both an explanation and figures: the next rows outside
  // any group, opened by the header until one draws the strip.
  const others = await page.$$eval(
    "[data-event-id]",
    (els, id) =>
      els
        .filter(
          (e) =>
            e.querySelector('[data-anatomy~="T1"]') && !e.closest("[data-group-frame]") && e.dataset.eventId !== id,
        )
        .map((e) => e.dataset.eventId),
    s.id,
  );
  let bId = null;
  for (const id of others.slice(0, 6)) {
    const row = page.locator(rowSel(id)).first();
    const head = row.locator('[data-anatomy~="T1"] [data-row-control][role="button"]').first();
    for (let i = 0; i < 4 && (await head.getAttribute("aria-expanded").catch(() => null)) !== "true"; i++) {
      await head.click({ position: { x: 120, y: 18 }, timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(800);
    }
    if (await waitStrip(row, 20000)) {
      bId = id;
      break;
    }
  }
  if (check(`b. ${s.name}: a second opened card draws the strip`, !!bId, `${others.length} other rows`)) {
    const b = page.locator(rowSel(bId)).first();
    const tabOf = (row) =>
      row
        .locator(CARD_TAB_OPEN)
        .first()
        .getAttribute("data-card-tab-open")
        .catch(() => null);
    const start = [await tabOf(a), await tabOf(b)];
    await showCardTab(a, "figures");
    const afterA = [await tabOf(a), await tabOf(b)];
    check(
      "b. Figures pressed on the first card: the first reads figures, the second stays on explanation",
      JSON.stringify(start) === JSON.stringify(["explanation", "explanation"]) &&
        JSON.stringify(afterA) === JSON.stringify(["figures", "explanation"]),
      `${JSON.stringify(start)} → ${JSON.stringify(afterA)}`,
    );
    await showCardTab(b, "figures");
    await showCardTab(a, "explanation");
    const swapped = [await tabOf(a), await tabOf(b)];
    check(
      "b. then Figures on the second and Explanation on the first: each card reads its own",
      JSON.stringify(swapped) === JSON.stringify(["explanation", "figures"]),
      JSON.stringify(swapped),
    );
  }
  check(`b. ${s.name}: no page error`, errors.length === 0, errors.join("; "));
  await ctx.close();
}

// ── c: "Figures first" stored, a fresh card opens on Figures ─────────────
for (const s of SUBJECTS.slice(0, 2).filter(shown)) {
  const { ctx, page, errors } = await open(1280, landing(s), { figuresFirst: true });
  const row = page.locator(rowSel(s.id)).first();
  await waitStrip(row);
  await row
    .locator(SHEET)
    .first()
    .waitFor({ state: "attached", timeout: 60000 })
    .catch(() => {});
  const stored = await page
    .evaluate(() => JSON.parse(localStorage.getItem("timeline-display-v3") ?? "{}").figuresFirst ?? null)
    .catch(() => null);
  const st = await readStrip(row, LEARN_MORE, SHEET).catch(() => null);
  check(
    `c. ${s.name}: with figuresFirst stored, the opened card opens on Figures, its sheet drawn`,
    stored === true && stripOk(st, "figures") && st.sheet > 0 && !st.t3,
    JSON.stringify({ stored, open: st?.open, sheet: st?.sheet, t3: st?.t3 }),
  );
  check(`c. ${s.name}: no page error`, errors.length === 0, errors.join("; "));
  await ctx.close();
}

// ── p, q: the pane's tabs beside the timeline ────────────────────────────
for (const [s, width] of PANE_SUBJECTS.flatMap((s) => [1280, 390].map((w) => [s, w]))) {
  const { ctx, page, errors } = await open(width, landing(s), { touch: width < 640 });
  const selected = await selectRow(page, s.id, { timeout: 120000 });
  if (!check(`p. ${s.name} @${width}: a press on the row selects it in the pane`, selected)) {
    await ctx.close();
    continue;
  }
  /** What the pane shows for the event `id`. Its cards are all in the DOM, the
   *  ones out of view inert. */
  const readPane = (id) =>
    page.evaluate(
      ([id, learnMore, sheet]) => {
        const pane = document.querySelector("[data-event-pane]");
        const list =
          document.querySelector('[data-pane-head] [role="tablist"]') ??
          pane.querySelector('[role="tablist"][aria-label="Figures"]');
        const cards = [...pane.querySelectorAll("[data-swipe-card]")].filter((c) => !c.closest("[inert]"));
        const shown = (e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && !e.closest("[inert]");
        };
        const body = (part) =>
          pane.querySelector(`[data-pane-slot="${part}"] [data-pane-body][data-prov-scope="${id}"]`);
        const why = body("explanation");
        const sheets = [...pane.querySelectorAll(sheet)];
        const chart = pane.querySelector('[data-pane-slot="chart"]');
        return {
          open: pane.getAttribute("data-event-pane"),
          tabs: [...list.querySelectorAll('[role="tab"]')].map((b) => ({
            text: b.textContent.trim(),
            key: b.getAttribute("data-card-tab"),
            selected: b.getAttribute("aria-selected"),
            controls: cards.length === 1 && b.getAttribute("aria-controls") === cards[0].id,
          })),
          card: cards.map((c) => c.getAttribute("data-swipe-card")).join(),
          named: cards[0]?.getAttribute("aria-labelledby") ?? null,
          figure:
            pane
              .querySelector('[role="tablist"][aria-label="Figures"] [aria-selected="true"]')
              ?.getAttribute("data-card-tab") ?? null,
          why: !!why && shown(why),
          learnMore: why ? why.querySelectorAll(learnMore).length : 0,
          sheets: sheets.length,
          sheet: !!body("figures")?.querySelector(sheet),
          sheetShown: sheets.some(shown),
          breakdown: sheets[0]?.getAttribute("data-sheet-breakdown") ?? null,
          topline: pane.querySelectorAll("[data-sheet-topline]").length,
          // The sides whose headline has a figure other than zero, by tab; a
          // symbol's digits (1INCH) are no figure.
          stated: ["Collateral", "Debt"].filter((t) => {
            const side = body("figures")
              ?.querySelector(`[data-topline-headline="${t.toLowerCase()}"]`)
              ?.cloneNode(true);
            side?.querySelectorAll("[data-reveal-tip], [data-prov-hidden]").forEach((e) => e.remove());
            return /[1-9]/.test((side?.textContent ?? "").replace(/\w*[A-Za-z]{2,}\w*/g, " "));
          }),
          chart: !!chart && shown(chart),
          switches: document.querySelectorAll(
            "[data-event-pane] [data-sheet-switch], [data-pane-head] [data-sheet-switch]",
          ).length,
        };
      },
      [id, LEARN_MORE, SHEET],
    );
  const TABS = s.tabs;
  const phone = width < 768;
  const tabsOk = (r, open) => {
    const words = r.tabs.map((t) => t.text);
    if (phone) {
      const row = [...s.figureTabs, ...TABS.filter((t) => t !== "Chart" && t !== "Figures")];
      return (
        (words.join() === row.join() || (s.map === true && words.join() === [...row, "Map"].join())) &&
        // The event view reads "chart" and "figures" alike: both stand in it.
        ["chart", "figures"].includes(r.open) &&
        r.chart &&
        r.tabs.filter((t) => t.selected === "true").length === 1
      );
    }
    return (
      (words.join() === TABS.join() || (s.map === true && words.join() === [...TABS, "Map"].join())) &&
      r.open === open &&
      r.card === open &&
      r.tabs.every((t) => t.controls && t.selected === String(t.key === open)) &&
      r.named === `event-pane-tab-${open}`
    );
  };
  const said = (r) => JSON.stringify(r && { ...r, tabs: r.tabs.map((t) => t.text) });
  await openPaneTab(page, "explanation");
  await paneReadLands(page, s.id);
  await paneBody(page, "figures", s.id)
    .locator(SHEET)
    .first()
    .waitFor({ timeout: 60000 })
    .catch(() => {});
  const over = await readPane(s.id).catch(() => null);
  const second = await figureTabWords(page);
  const want = s.figureTabs;
  check(
    `p. ${s.name} @${width}: the pane's tabs read ${phone ? `${want.join(", ")}, then the page's others, under the chart` : `${TABS.join(", ")}, Figures chosen, and under it ${want.join(", ")}`}, with a headline for each side`,
    !!over &&
      tabsOk(over, "figures") &&
      over.figure === "overview" &&
      second?.join() === want.join() &&
      over.stated.join() === want.filter((t) => t === "Collateral" || t === "Debt").join(),
    JSON.stringify(over && { tabs: over.tabs.map((t) => t.text), open: over.open, named: over.named, second }),
  );
  check(
    `p. ${s.name} @${width}: under Overview the event's sheet shows, its breakdown off, with its explanation, Learn more inside it, and no switch`,
    !!over &&
      over.sheet &&
      over.sheetShown &&
      over.sheets === 1 &&
      over.topline === 1 &&
      over.breakdown === "off" &&
      over.why &&
      over.learnMore > 0 &&
      over.switches === 0,
    said(over),
  );
  for (const part of want.slice(1).map((t) => PART_OF[t])) {
    const pressed = await openFigureTab(page, part);
    const r = await readPane(s.id).catch(() => null);
    check(
      `p. ${s.name} @${width}: under the ${part} tab the event's sheet shows with its breakdown on, the explanation does not, and no switch`,
      pressed &&
        !!r &&
        r.figure === part &&
        r.sheet &&
        r.sheetShown &&
        r.sheets === 1 &&
        r.topline === 0 &&
        r.breakdown === "on" &&
        !r.why &&
        r.switches === 0,
      said(r),
    );
  }
  // At 390 the chart has no tab: `tabsOk` reads it over the row.
  if (!phone) {
    await openPaneTab(page, "chart");
    const chart = await readPane(s.id).catch(() => null);
    check(
      `p. ${s.name} @${width}: on Chart the chart is in view, the figures and the explanation are not`,
      !!chart && tabsOk(chart, "chart") && chart.chart && !chart.sheetShown && !chart.why,
      said(chart),
    );
  }
  await openPaneTab(page, "figures");
  await openFigureTab(page, "debt");
  const other = await page
    .locator("[data-event-id]:has([data-pane-card])")
    .evaluateAll((els, id) => els.map((e) => e.getAttribute("data-event-id")).find((x) => x !== id) ?? null, s.id);
  const moved = other != null && (await selectRow(page, other));
  await paneBody(page, "figures", other ?? "")
    .locator(SHEET)
    .first()
    .waitFor({ state: "attached", timeout: 60000 })
    .catch(() => {});
  const next = await readPane(other ?? "").catch(() => null);
  const nextTabs = await figureTabWords(page);
  check(
    `q. ${s.name} @${width}: another event selected keeps Figures and its Debt tab, or Overview where it has neither the tab nor a debt headline, and shows its own sheet`,
    moved &&
      !!next &&
      next.open === "figures" &&
      (next.figure === "debt" ||
        (next.figure === "overview" && !nextTabs?.includes("Debt") && !next.stated.includes("Debt"))) &&
      next.sheet &&
      next.sheets === 1,
    said(next),
  );
  check(`p. ${s.name} @${width}: no page error`, errors.length === 0, errors.join("; "));
  await ctx.close();
}

// ── d: the event page stands the explanation above the sheet, no strip ───
for (const s of SUBJECTS.slice(0, 2).filter(shown)) {
  const { ctx, page, errors } = await open(1280, eventPage(s));
  await page
    .locator(`[data-anatomy~="T2"] ${SHEET}`)
    .first()
    .waitFor({ state: "attached", timeout: 120000 })
    .catch(() => {});
  await page.waitForTimeout(1500);
  const read = await page
    .evaluate((sheet) => {
      const t2 = document.querySelector('[data-anatomy~="T2"]');
      const t3 = t2?.querySelector('[data-anatomy="T3"]');
      const sh = t2?.querySelector(sheet);
      return {
        t2: !!t2,
        t3: !!t3,
        sheet: !!sh,
        // Scoped to the card; the Blockchain exclusion is kept for builds from
        // before ui-jobs 1040, when the explorer chooser was a tablist.
        strip: t2
          ? t2.querySelectorAll(
              '[data-card-tab], [data-card-tab-open], [role="tablist"]:not([aria-label="Blockchain"]) [role="tab"]',
            ).length
          : -1,
        t3First: !!t3 && !!sh && !!(t3.compareDocumentPosition(sh) & Node.DOCUMENT_POSITION_FOLLOWING),
        t3Above: !!t3 && !!sh && t3.getBoundingClientRect().bottom <= sh.getBoundingClientRect().top + 0.5,
      };
    }, SHEET)
    .catch(() => null);
  check(`d. ${s.name} event page: no tab strip`, !!read && read.t2 && read.strip === 0, JSON.stringify(read));
  check(
    `d. ${s.name} event page: T3 stands in T2 ahead of the sheet, in document order and on screen`,
    !!read && read.t3 && read.sheet && read.t3First && read.t3Above,
    JSON.stringify(read),
  );
  check(`d. ${s.name} event page: no page error`, errors.length === 0, errors.join("; "));
  await ctx.close();
}

await browser.close();
console.log(
  failures ? `\n${failures} CHECK(S) FAILED of ${checked}` : `\nALL ${checked} CHECKS PASS — the card tabs hold`,
);
if (checked === 0) {
  console.log("CRASH — zero checks ran");
  process.exit(2);
}
process.exit(failures ? 1 : passExit(checked));
