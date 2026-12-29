// The opened event card's Explanation | Figures tabs (rails-ops TO-DO-ui-jobs
// 370), on the page.
// ---------------------------------------------------------------------------
// An opened timeline card with both an explanation and figures draws
// `CardTabStrip` (components/shared/info-disclosure.tsx): two tab buttons,
// `data-card-tab="explanation"|"figures"`, and the T2 panel carries
// `data-card-tab-open`. Each card keeps its own tab; the Display preference
// "Figures first" (`figuresFirst` in localStorage `timeline-display-v3`) is the
// tab a card opens on. The event page draws no strip: the explanation (T3)
// stands open above the figures. Beside a pane no card opens in place, so the
// strip's subject is a Liquity V2 redeemer's sample page, a timeline with no
// pane, and the event page's a CoW trade's sample. Neither makes a live read.
// This script proves, on those two:
//
//   a. an opened card draws the strip with exactly the two tabs, Explanation
//      then Figures, open on Explanation (1280; and at 390, opened by a tap);
//   b. a press on one card's tab leaves a second opened card's tab alone, both
//      ways;
//   c. with `figuresFirst: true` stored, a freshly opened card opens on
//      Figures, its figures drawn;
//   d. the event page draws no strip, and T3 stands in T2 ahead of the figures;
//   e. at 1280 the first tab's text starts where the head does: its action
//      word's text, or the badge before it where a third party acted (within
//      1px);
//   f. no figure is in the DOM while Explanation is open; on Figures the
//      figures are drawn and the explanation is not.
//
// The breakdown switch on the strip (decision 0044) and Learn more on an opened
// card have no example on a shown chain: a sheet draws in the pane, whose own
// checks (P) read Learn more and that the pane draws no switch.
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
// Each part has a time limit, and a part past it fails, saying what it waited on.
//
// Run:  BASE=http://localhost:3011 node scripts/verify/verify-card-tabs.mjs
//       PARTS=fixtures reads the two sample pages alone, PARTS=live the pane's,
//       PARTS=liquity-v2,ebisu those subjects' (or aave-v3, spark). Production
//       serves no sample page: against it, run the live ones.

import { AsyncLocalStorage } from "node:async_hooks";
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { CARD_TAB_OPEN, showCardTab } from "./lib/card-tabs.mjs";
import { figureTabWords, openFigureTab, openPaneTab, paneBody, paneReadLands, selectRow } from "./lib/event-pane.mjs";
import { passExit } from "./lib/shown-chains.mjs";

/** A redeemer's sample page (lib/liquity-v2/redeemer-fixture.ts), whose cards
 *  open in place, and its newest event. */
const REDEEMER = {
  name: "a Liquity V2 redeemer",
  path: "/ethereum/liquity-v2/redeemer/0x9630000000000000000000000000000000000002?fixture=sample",
  id: `0x963${"0".repeat(60)}7_191`,
};
/** A CoW trade's sample page (lib/cow/page-fixture.ts), an event page of its own. */
const TRADE = {
  name: "a CoW trade's",
  path: "/ethereum/cow/0x0ed0ea598e89765471e86a060bd91f4bb2dc1fb0/event/24026564-0-96?fixture=sample",
};
/** The positions whose events open in the pane, each with its tabs: `map`
 *  where one more may follow, once the position's map is read. `figureTabs`:
 *  the second row under Figures (lib/shared/figure-tabs.ts), Overview and a tab
 *  for each part the event's sheet states something of. */
const PANE_SUBJECTS = [
  {
    part: "liquity-v2",
    name: "Liquity V2 Trove …870154",
    path: "/ethereum/liquity-v2/trove/WETH/102247037494986730506041632222868001124387697185626929998095238518734059870154",
    id: "0x6b124d875bcd9a5ba55e9cc18a91268b8239444d057192d65b7e8f97cb1cf506_157",
    tabs: ["Chart", "Figures", "Redemptions"],
    figureTabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
    map: true,
  },
  {
    part: "ebisu",
    name: "Ebisu WBTC …647638",
    path: "/ethereum/ebisu/WBTC/75911241408635389930317354588378809432274724767733080584082611717827843647638",
    id: "0x8496531fb5d25fc73d0d2df3695176b44d86f057871e9b89a5de224f16590a18-0",
    tabs: ["Chart", "Figures", "Redemptions"],
    figureTabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
  },
  {
    part: "aave-v3",
    name: "Aave V3 0xc593…5948",
    path: "/ethereum/aave-v3/0xc593352eefa7c45863525a3194870929fd6f5948",
    id: "borrow:0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2:0xfe55122b7ee1b28604cf49aff91b97e4e09c34168149c2227ef466bd02bafaff:4",
    tabs: ["Chart", "Figures"],
    figureTabs: ["Overview", "Collateral", "Debt", "Risk and limits"],
  },
  {
    part: "spark",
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
/** A figure of an opened card that draws cells in place of a sheet. */
const CELL = "[data-figure]";
const landing = (s) => `${s.path}${s.path.includes("?") ? "&" : "?"}at=${encodeURIComponent(s.id)}`;
const rowSel = (id) => `[data-event-id="${id}"]`;

/** `PARTS=fixtures` reads the sample pages, `PARTS=live` the live ones, and a
 *  live subject's name that one; unset, all. */
const PARTS = process.env.PARTS ? process.env.PARTS.split(",").map((x) => x.trim()) : null;
const inPart = (part) => !PARTS || PARTS.includes(part);
const PART_NAMES = ["fixtures", "live", ...PANE_SUBJECTS.map((s) => s.part)];
for (const p of PARTS ?? []) if (!PART_NAMES.includes(p)) throw new Error(`PARTS: ${p} is none of ${PART_NAMES}`);

/** A live subject's limit at one width. Two subjects at two widths come to 800
 *  seconds, under run-all.mjs's cap for one part (900). */
const LIVE_SECONDS = 200;

let checked = 0;
let failures = 0;
/** The part a check or a wait belongs to: `{ ctx, stopped, waitingOn }`. Each
 *  part's code carries its own, so one still running past its limit neither
 *  counts nor speaks for the part after it. */
const parts = new AsyncLocalStorage();
/** Names what the part waits on next, for its limit to say. */
const waitFor = (what) => {
  parts.getStore().waitingOn = what;
};
function check(name, ok, detail = "") {
  // A part stopped at its limit goes on to its end with its page closed: what
  // it finds there says nothing.
  if (parts.getStore()?.stopped) return false;
  checked += 1;
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  return ok;
}

/** Run one part, for `seconds` at most. Past that its page is closed and the
 *  part fails with what it was waiting on. */
async function part(name, seconds, run) {
  const mine = { ctx: null, stopped: false, waitingOn: "the page to open" };
  let timer;
  const done = parts.run(mine, run).then(
    () => null,
    (err) => String(err?.message ?? err).split("\n")[0],
  );
  const late = new Promise((r) => {
    timer = setTimeout(() => r("late"), seconds * 1000);
  });
  const got = await Promise.race([done, late]);
  clearTimeout(timer);
  mine.stopped = true;
  if (got === "late") check(`${name}: stopped after ${seconds} seconds`, false, `waiting on ${mine.waitingOn}`);
  else if (got) check(`${name}: ran to its end`, false, `${got}, waiting on ${mine.waitingOn}`);
  await mine.ctx?.close().catch(() => {});
}

const browser = await chromium.launch();

async function open(width, path, { touch = false, figuresFirst = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height: 1000 },
    hasTouch: touch,
    isMobile: touch,
  });
  const mine = parts.getStore();
  mine.ctx = ctx;
  // Its limit passed while the context was opening: `part` had none to close.
  if (mine.stopped) await ctx.close();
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
  await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  return { ctx, page, errors };
}

/** Wait for the row's opened card to draw its strip. */
async function waitStrip(row, timeout = 60000) {
  waitFor("the opened card's tab strip");
  return row
    .locator("[data-card-tab]")
    .first()
    .waitFor({ state: "attached", timeout })
    .then(() => true)
    .catch(() => false);
}

/** The strip as it reads: its tabs in order, their roles and selection, the
 *  open tab, and what stands in the card under it. */
const readStrip = (row) =>
  row.evaluate((r, cell) => {
    const list = r.querySelector('[role="tablist"]');
    return {
      tabs: [...r.querySelectorAll("[data-card-tab]")].map((b) => ({
        key: b.getAttribute("data-card-tab"),
        text: b.textContent.trim(),
        role: b.getAttribute("role"),
        selected: b.getAttribute("aria-selected"),
        inList: !!list && list.contains(b),
      })),
      open: r.querySelector("[data-card-tab-open]")?.getAttribute("data-card-tab-open") ?? null,
      t3: !!r.querySelector('[data-anatomy="T3"]'),
      figures: r.querySelectorAll(`[data-card-tab-open] ${cell}`).length,
    };
  }, CELL);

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

const figuresDrawn = (scope) => {
  waitFor("the card's figures");
  return scope
    .locator(CELL)
    .first()
    .waitFor({ state: "attached", timeout: 15000 })
    .catch(() => {});
};

if (inPart("fixtures")) {
  const s = REDEEMER;

  // ── a, e, f: the card at 1280 ────────────────────────────────────────────
  await part(`a. ${s.name}'s card @1280`, 120, async () => {
    const { page, errors } = await open(1280, landing(s));
    const row = page.locator(rowSel(s.id)).first();
    if (!check(`a. ${s.name} @1280: the opened card draws the tab strip`, await waitStrip(row))) return;
    await page.waitForTimeout(1500);
    const st = await readStrip(row).catch(() => null);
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
      `f. ${s.name}: on Explanation the explanation stands and no figure is in the DOM`,
      !!st && st.t3 && st.figures === 0,
      JSON.stringify(st && { t3: st.t3, figures: st.figures }),
    );
    waitFor("the Figures tab");
    const moved = await showCardTab(row, "figures");
    await figuresDrawn(row);
    const fig = await readStrip(row).catch(() => null);
    check(
      `f. ${s.name}: on Figures the figures are drawn and the explanation is not`,
      moved === "tabbed" && stripOk(fig, "figures") && fig.figures > 0 && !fig.t3,
      JSON.stringify(fig && { moved, open: fig.open, figures: fig.figures, t3: fig.t3 }),
    );
    check(`${s.name} @1280: no page error`, errors.length === 0, errors.join("; "));
  });

  // ── a at 390: a tap opens the card (`?at=` leaves it closed under 640px) ──
  await part(`a. ${s.name}'s card @390`, 120, async () => {
    const { page, errors } = await open(390, landing(s), { touch: true });
    const row = page.locator(rowSel(s.id)).first();
    waitFor("the event's row");
    const toggle = row.locator("[data-spine-toggle]").first();
    await toggle.waitFor({ state: "attached", timeout: 60000 }).catch(() => {});
    // Below 640px the opened card's panel is in the event drawer.
    const drawer = page.locator("[data-event-drawer]").first();
    waitFor("the event drawer");
    for (let i = 0; i < 5 && (await drawer.locator(CARD_TAB_OPEN).count()) === 0; i++) {
      await toggle.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
      await toggle.tap({ timeout: 3000 }).catch(() => {});
      await drawer
        .locator(CARD_TAB_OPEN)
        .first()
        .waitFor({ state: "attached", timeout: 4000 })
        .catch(() => {});
    }
    const st = (await drawer.count()) ? await readStrip(drawer).catch(() => null) : null;
    check(
      `a. ${s.name} @390: a tap opens the card on the strip, open on Explanation`,
      stripOk(st, "explanation"),
      JSON.stringify(st && { tabs: st.tabs.map((t) => t.key), open: st.open }),
    );
    check(`${s.name} @390: no page error`, errors.length === 0, errors.join("; "));
  });

  // ── b: two opened cards keep their own tabs ──────────────────────────────
  await part("b. two opened cards", 120, async () => {
    const { page, errors } = await open(1280, landing(s));
    const a = page.locator(rowSel(s.id)).first();
    if (!check(`b. ${s.name}: the first card draws the strip`, await waitStrip(a))) return;
    await page.waitForTimeout(1500);
    const bId = await page.$$eval(
      "[data-event-id]",
      (els, id) => els.map((e) => e.dataset.eventId).find((x) => x !== id) ?? null,
      s.id,
    );
    const b = page.locator(rowSel(bId)).first();
    const head = b.locator('[data-anatomy~="T1"] [data-row-control][role="button"]').first();
    waitFor("the second card to open");
    for (
      let i = 0;
      i < 4 && (await head.getAttribute("aria-expanded", { timeout: 5000 }).catch(() => null)) !== "true";
      i++
    ) {
      // On the action word: the Trove named after it is a link.
      await b
        .locator('[data-anatomy~="T1"] [data-t1-word]')
        .first()
        .click({ timeout: 5000 })
        .catch(() => {});
      await page.waitForTimeout(800);
    }
    if (check(`b. ${s.name}: a second opened card draws the strip`, await waitStrip(b, 20000), String(bId))) {
      const tabOf = (row) =>
        row
          .locator(CARD_TAB_OPEN)
          .first()
          .getAttribute("data-card-tab-open", { timeout: 5000 })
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
  });

  // ── c: "Figures first" stored, a fresh card opens on Figures ─────────────
  await part("c. Figures first", 90, async () => {
    const { page, errors } = await open(1280, landing(s), { figuresFirst: true });
    const row = page.locator(rowSel(s.id)).first();
    await waitStrip(row);
    await figuresDrawn(row);
    const stored = await page
      .evaluate(() => JSON.parse(localStorage.getItem("timeline-display-v3") ?? "{}").figuresFirst ?? null)
      .catch(() => null);
    const st = await readStrip(row).catch(() => null);
    check(
      `c. ${s.name}: with figuresFirst stored, the opened card opens on Figures, its figures drawn`,
      stored === true && stripOk(st, "figures") && st.figures > 0 && !st.t3,
      JSON.stringify({ stored, open: st?.open, figures: st?.figures, t3: st?.t3 }),
    );
    check(`c. ${s.name}: no page error`, errors.length === 0, errors.join("; "));
  });

  // ── d: the event page stands the explanation above the figures, no strip ───
  await part("d. the event page", 90, async () => {
    const { page, errors } = await open(1280, TRADE.path);
    waitFor("the event page's figures");
    await page
      .locator(`[data-anatomy~="T2"] ${CELL}`)
      .first()
      .waitFor({ state: "attached", timeout: 60000 })
      .catch(() => {});
    await page.waitForTimeout(1500);
    const read = await page
      .evaluate((cell) => {
        const t2 = document.querySelector('[data-anatomy~="T2"]');
        const t3 = t2?.querySelector('[data-anatomy="T3"]');
        const fig = t2?.querySelector(cell);
        return {
          t2: !!t2,
          t3: !!t3,
          figures: !!fig,
          strip: t2 ? t2.querySelectorAll('[data-card-tab], [data-card-tab-open], [role="tab"]').length : -1,
          t3First: !!t3 && !!fig && !!(t3.compareDocumentPosition(fig) & Node.DOCUMENT_POSITION_FOLLOWING),
          t3Above: !!t3 && !!fig && t3.getBoundingClientRect().bottom <= fig.getBoundingClientRect().top + 0.5,
        };
      }, CELL)
      .catch(() => null);
    check(`d. ${TRADE.name} event page: no tab strip`, !!read && read.t2 && read.strip === 0, JSON.stringify(read));
    check(
      `d. ${TRADE.name} event page: T3 stands in T2 ahead of the figures, in document order and on screen`,
      !!read && read.t3 && read.figures && read.t3First && read.t3Above,
      JSON.stringify(read),
    );
    check(`d. ${TRADE.name} event page: no page error`, errors.length === 0, errors.join("; "));
  });
}

// ── p, q: the pane's tabs beside the timeline ────────────────────────────
async function paneTabs(s, width) {
  const { page, errors } = await open(width, landing(s), { touch: width < 640 });
  waitFor("the event's row, to select it");
  const selected = await selectRow(page, s.id, { timeout: 60000 });
  if (!check(`p. ${s.name} @${width}: a press on the row selects it in the pane`, selected)) return;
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
  waitFor("the event's figures in the pane");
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
    waitFor(`the ${part} tab`);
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
    waitFor("the Chart tab");
    await openPaneTab(page, "chart");
    const chart = await readPane(s.id).catch(() => null);
    check(
      `p. ${s.name} @${width}: on Chart the chart is in view, the figures and the explanation are not`,
      !!chart && tabsOk(chart, "chart") && chart.chart && !chart.sheetShown && !chart.why,
      said(chart),
    );
  }
  waitFor("the Figures tab, then its Debt tab");
  await openPaneTab(page, "figures");
  await openFigureTab(page, "debt");
  waitFor("another event's figures");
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
}
for (const s of PANE_SUBJECTS)
  if (inPart("live") || inPart(s.part))
    for (const width of [1280, 390]) await part(`p. ${s.name} @${width}`, LIVE_SECONDS, () => paneTabs(s, width));

await browser.close();
console.log(
  failures ? `\n${failures} CHECK(S) FAILED of ${checked}` : `\nALL ${checked} CHECKS PASS — the card tabs hold`,
);
if (checked === 0) {
  console.log("CRASH — zero checks ran");
  process.exit(2);
}
process.exit(failures ? 1 : passExit(checked));
