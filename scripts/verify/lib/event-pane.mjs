// The shared position page's pane, as the verifiers read it
// (components/shared/event-pane.tsx, components/shared/pane-scroll.tsx).
// ----------------------------------------------------------------------------
// The page stands one tabbed pane beside its timeline from 768px. A row opens
// nothing there: a press puts it at the reading
// line and selects it, which marks the row (`data-pane-selected`) and its
// control (`aria-current="true"`), and draws its explanation and figures in
// the pane's slots under the event's id (`[data-pane-body]`, scoped by
// `data-prov-scope`).
//
// Its tabs are cards side by side (`data-swipe-card`), every one in the DOM and
// unhidden: Chart, Figures, the market's activity where there is one, and Map.
// A page opens on Chart where the position's life is drawn there, else on
// Figures.
// The strip that chooses one (`data-pane-head`) stands under them, outside
// `[data-event-pane]` from 768px. Figures holds the event's sheet and, at its
// foot, its explanation. On a family with a second row of tabs
// (lib/shared/figure-tabs.ts) Overview draws the sheet's topline and the
// explanation, and Collateral, Debt and Risk and limits a part of the sheet
// each, its breakdown on. The Lifetime flows' bars, each side's icons before
// its bar, stand in Chart over the balance chart, and the scrubber under it
// (`data-flow-marks-strip`): what moved each day as bars, and a line of marks.
// The price chart stands under Risk and limits (`data-risk-price`) where the
// family has that tab, else in Chart; `openPriceChart` lands on it either way.
// The position today in full stands under the page's overview.
//
// Below 768px the pane is the event view (components/shared/event-view.tsx), a
// dialog over the whole screen that is in the DOM while shut (`EVENT_VIEW`,
// `data-event-view="open"` or `"shut"`). A press on a row selects it and opens
// the view; the panel at the foot of the screen (`EVENT_DOCK`), in once the
// timeline is reached, holds the scrubber and the button that opens it. The
// view stands the bars and the balance chart over one row of tabs: the event's
// own parts, then the market's activity and Map. There is no Chart tab, no
// range button and no `data-pane-head`, and the chart is read alone: a press or
// a key on it shows a day's values and moves nothing else.
//
//   import { selectRow, openPaneTab, paneBody } from "./lib/event-pane.mjs";
//   if ((await selectRow(page, id)) && (await openPaneTab(page, "figures")))
//     await paneBody(page, "figures", id).locator("[data-sheet]").count();
import { drawWholeList, restoreNearRows } from "../../lib/timeline-draw.mjs";

export const PANE = "[data-event-pane]";
/** The pane below 768px, and the panel at the foot of the screen there. */
export const EVENT_VIEW = "[data-event-view]";
export const EVENT_DOCK = "[data-event-dock]";
export const viewIs = async (page, state) => (await page.locator(`[data-event-view="${state}"]`).count()) === 1;
/** Whether the page's pane is the event view. */
export const hasEventView = async (page) => (await page.locator(EVENT_VIEW).count()) > 0;
/** Open the event view on the event the page stands on, by the button in the
 *  panel at the foot, which is in once the strip has docked. True where the
 *  view is open, or the pane stands beside the timeline. */
export async function openEventView(page, { tries = 4 } = {}) {
  if (!(await hasEventView(page))) return true;
  for (let i = 0; i < tries; i++) {
    if (await viewIs(page, "open")) return true;
    if ((await page.locator('[data-event-dock="in"]').count()) === 0) {
      await page.evaluate(() => {
        const seat = document.querySelector("[data-pane-dock]");
        if (seat) window.scrollTo({ top: seat.getBoundingClientRect().top + scrollY + 2, behavior: "instant" });
      });
      await page.waitForTimeout(400);
    }
    await page
      .locator("[data-event-view-open]")
      .click({ timeout: 5000 })
      .catch(() => {});
    await page.waitForTimeout(500);
  }
  return viewIs(page, "open");
}
/** Shut it by its Close button; the page under it takes presses again. */
export async function closeEventView(page) {
  if (!(await viewIs(page, "open"))) return true;
  await page
    .locator("[data-event-view-close]")
    .click({ timeout: 5000 })
    .catch(() => {});
  await page.waitForTimeout(400);
  return viewIs(page, "shut");
}
/** Whether an address opens on the shared page with a pane: a Liquity V2,
 *  Ebisu or Asymmetry Trove or Stability Pool deposit, a Liquity V1 deposit or
 *  LQTY stake, a Yearn vault holder, a Liquity V1, Aave V3, SparkLend, Compound V2,
 *  Moonwell or Dolomite account, an Aave V4 account on one spoke, a Compound V3
 *  account in one market, a Lido, Maple or PWN wallet, an Alchemix V2 account, a
 *  LlamaLend, Alchemix V3, Transmuter or Frankencoin position, a
 *  Sky Savings holder, a Lido Lend or Morpho market position, a Maker vault, or
 *  a Fluid or f(x) position, a Pendle wallet in one market, a Uniswap position, a
 *  Balancer V3 pool share, or an Aave, Yearn or Morpho vault holding, on Ethereum.
 *  An event's address under one of these draws the same page with that event
 *  chosen (lib/shared/event-landing.ts). */
export const drawsPane = (path) => {
  const at = new URL(path, "http://localhost").pathname.replace(/\/$/, "");
  return /^(\/sepolia\/polaris\/(usdp|goldp)\/\d+|\/ethereum\/((liquity-v2\/trove|ebisu|asymmetry)\/[^/]+\/\d+|(liquity-v1|aave-v3|spark|compound-v2|moonwell|sky-savings|frankencoin|lido|maple|pwn)\/0x[0-9a-f]{40}|pendle\/0x[0-9a-f]{40}\/0x[0-9a-f]{40}|compound-v3\/[^/]+\/0x[0-9a-f]{40}|(liquity-v2|ebisu|asymmetry)\/stability-pool\/[^/]+\/0x[0-9a-f]{40}|liquity-v1\/(stability-pool|staking)\/0x[0-9a-f]{40}|(aave-v3|yearn|morpho)\/vaults\/0x[0-9a-f]{40}\/0x[0-9a-f]{40}|aave-v4\/spoke\/[^/]+\/0x[0-9a-f]{40}|dolomite\/0x[0-9a-f]{40}\/\d+|alchemix\/(transmuter\/)?eth-[a-z]+\/\d+|alchemix\/v2\/[^/]+\/0x[0-9a-f]{40}|llamalend\/0x[0-9a-f]{40}\/0x[0-9a-f]{40}|(morpho|lido-lend)\/(0x)?[0-9a-f]{64}-0x[0-9a-f]{40}|makerdao\/(\d+|0x[0-9a-f]{40})|fluid\/\d+|fx\/(wsteth|wbtc)-\d+|uniswap-v[34]\/position\/\d+|balancer-v3\/position\/0x[0-9a-f]{40}\/0x[0-9a-f]{40}))(\/event\/[^/]+)?$/i.test(
    at,
  );
};
/** Beside a pane, draw each event as its own row: "Group like events" makes a
 *  group one row there, which nothing opens and which holds no event's id. A
 *  served group's events are read as its place comes near the window. Any
 *  other page keeps its groups.
 *  `target` is a context or a page, before it opens anything. */
export const ungroupBesidePane = (target) =>
  target.addInitScript(`try {
    const drawsPane = ${drawsPane};
    const key = "timeline-display-v3";
    const kept = JSON.parse(localStorage.getItem(key) || "{}");
    if (drawsPane(location.pathname)) kept.groupEvents = false;
    else delete kept.groupEvents;
    localStorage.setItem(key, JSON.stringify(kept));
  } catch {}`);
/** Whether the page stands one pane beside its timeline. The pane draws after
 *  hydration, so its first draw is waited for. */
export async function standsPane(page, timeout = 60_000) {
  await page
    .locator(PANE)
    .first()
    .waitFor({ state: "attached", timeout })
    .catch(() => {});
  return (await page.locator(PANE).count()) === 1;
}
/** The parts of Lifetime flows, wherever the page stands them: the panel
 *  holds them all on a page with no pane, the pane's Chart its charts and bars. */
export const FLOWS = ":is([data-flows-combined], [data-event-pane])";
export const PANE_ROW = "[data-pane-card]";

const quoted = (id) => id.replace(/"/g, '\\"');
/** A timeline row by its event's id. */
export const rowById = (page, id) => page.locator(`[data-event-id="${quoted(id)}"]`).first();
/** The pane's tab button. */
export const paneTabButton = (page, tab) =>
  page.locator(`:is([data-pane-head], ${EVENT_VIEW}) [data-card-tab="${tab}"]`).first();
/** What the pane draws in a part of it: `figures`, `risk` (the price chart),
 *  `explanation`, `chart` or `activity`. */
export const paneSlot = (page, part) => page.locator(`${PANE} [data-pane-slot="${part}"]`).first();
/** The event's own body in the `explanation` or `figures` slot: nothing while
 *  another row is selected. */
export const paneBody = (page, tab, id) =>
  paneSlot(page, tab)
    .locator(`[data-pane-body][data-prov-scope="${quoted(id)}"]`)
    .first();

/** Whether the row is the pane's place: marked, its control current, and the
 *  one row that is. */
export const isSelected = (page, id) =>
  page.evaluate((id) => {
    const marked = [...document.querySelectorAll("[data-pane-selected]")];
    const row = marked[0]?.closest("[data-event-id]");
    const current = [...document.querySelectorAll('[data-pane-card] [data-row-control][aria-current="true"]')];
    return (
      marked.length === 1 &&
      row?.getAttribute("data-event-id") === id &&
      current.length > 0 &&
      current.every((c) => marked[0].contains(c))
    );
  }, id);

/** Press the row until it is selected: a press before hydration is lost. Under 640px the press is the
 *  spine's button; from there it is the row's title. Below 768px it leaves the
 *  event view open. False where the page draws no such row, or the press never
 *  selected it. */
export async function selectRow(page, id, { tries = 8, timeout = 60_000 } = {}) {
  const row = rowById(page, id);
  const attached = (ms) =>
    row
      .locator(PANE_ROW)
      .first()
      .waitFor({ state: "attached", timeout: ms })
      .then(() => true)
      .catch(() => false);
  // A long list beside a pane draws only the rows near the window
  // (`data-timeline-rows-near`, components/shared/near-rows.tsx): a row far
  // from it is a stand-in that carries no id. Where the row is not drawn, the
  // whole list is, the row is looked for again, and Sync timeline, which drew
  // it, goes back off however the press ends.
  let there = await attached(Math.min(timeout, 5000));
  if (there || (await page.locator("[data-timeline-rows-near]").count()) === 0)
    return (there || (await attached(timeout))) && pressRow(page, row, () => isSelected(page, id), tries);
  let synced = false;
  try {
    synced = (await drawWholeList(page)).synced;
    return (await attached(timeout)) && (await pressRow(page, row, () => isSelected(page, id), tries));
  } catch {
    return false;
  } finally {
    // A draw that threw after Sync went on left the marker gone.
    if (!synced)
      synced =
        (await page
          .locator("[data-timeline-rows-near]")
          .count()
          .catch(() => 1)) === 0;
    await restoreNearRows(page, synced).catch(() => {});
  }
}

/** Press `row` until `selected` answers true. */
async function pressRow(page, row, selected, tries) {
  const phone = (page.viewportSize()?.width ?? 1280) < 640;
  const press = row.locator(phone ? "[data-spine-toggle]" : "[data-pane-title]").first();
  for (let i = 0; i < tries; i++) {
    // An open event view covers the rows.
    await closeEventView(page);
    // Clear of the strip docked at the top and the panel at the foot.
    await row
      .evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }), null, { timeout: 2000 })
      .catch(() => {});
    await page.waitForTimeout(150);
    await press.click({ timeout: 5000 }).catch(() => {});
    const until = Date.now() + 3000;
    while (Date.now() < until) {
      if (await selected().catch(() => false)) return true;
      await page.waitForTimeout(100);
    }
  }
  return false;
}

/** The page's scroll at rest. A press on a row scrolls it to the reading line;
 *  Playwright's click on a button that is still moving scrolls the page to it
 *  first, and the pane follows the page to another row. */
const scrollRests = (page, timeout = 5000) =>
  page
    .evaluate(
      (timeout) =>
        new Promise((done) => {
          const until = performance.now() + timeout;
          let y = scrollY;
          let since = performance.now();
          const look = () => {
            const now = performance.now();
            if (scrollY !== y) [y, since] = [scrollY, now];
            if (now - since > 250 || now > until) done();
            else setTimeout(look, 25);
          };
          look();
        }),
      timeout,
    )
    .catch(() => {});

/** The same in the event view: `chart` stands over the tabs, and `figures` is
 *  the event's own tabs, on the one last chosen, or no tabs at all where the
 *  event has one part. */
async function openViewPart(page, part, { tries, timeout }) {
  const slot = part === "activity" ? "activity" : part === "chart" ? "chart" : "figures";
  await page
    .locator(EVENT_VIEW)
    .first()
    .waitFor({ state: "attached", timeout })
    .catch(() => {});
  if (!(await openEventView(page))) return false;
  const shows = () =>
    page
      .evaluate(
        ([part, slot]) => {
          const view = document.querySelector('[data-event-view="open"]');
          if (part === "map") return view?.querySelector('[data-card-tab="map"][aria-selected="true"]') != null;
          const el = view?.querySelector(`[data-pane-slot="${slot}"]`);
          return el != null && el.closest("[hidden]") == null;
        },
        [part, slot],
      )
      .catch(() => false);
  let open = await shows();
  if (!open && part !== "chart") {
    const figures = (await figureTabKeys(page))[0];
    const button = paneTabButton(page, part === "activity" || part === "map" ? part : (figures ?? "overview"));
    for (let i = 0; !open && i < tries && (await button.count()) > 0; i++) {
      await button.click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(400);
      open = await shows();
    }
  }
  if (!open || part !== "explanation") return open;
  if ((await figureTabKeys(page)).includes("overview") && !(await openFigureTab(page, "overview"))) return false;
  return paneSlot(page, "explanation")
    .evaluate((el) => el.closest("[hidden]") == null, null, { timeout: 5000 })
    .catch(() => false);
}

/** Press a pane tab until the pane shows it. `explanation` has no tab: it opens
 *  Figures on Overview, where the explanation stands. `figures` opens on the
 *  figures tab last chosen. Below 768px it opens the event view on that part.
 *  False where the page has no such tab, or it never showed. */
export async function openPaneTab(page, part, { tries = 6, timeout = 60_000 } = {}) {
  if ((page.viewportSize()?.width ?? 1280) < 768) return openViewPart(page, part, { tries, timeout });
  const tab = part === "explanation" ? "figures" : part;
  const button = paneTabButton(page, tab);
  const there = await button
    .waitFor({ state: "attached", timeout })
    .then(() => true)
    .catch(() => false);
  if (!there) return false;
  const shows = () =>
    page
      .evaluate((tab) => {
        const pane = document.querySelector("[data-event-pane]");
        const card = pane?.querySelector(`[data-swipe-card="${tab}"]`);
        const slot = card?.querySelector(`[data-pane-slot="${tab}"]`);
        return (
          pane?.getAttribute("data-event-pane") === tab &&
          card != null &&
          // Slid all the way in.
          Math.abs(card.getBoundingClientRect().left - card.parentElement.getBoundingClientRect().left) < 2 &&
          // The Map tab draws its map in no slot.
          (tab === "map" || (slot != null && slot.closest("[hidden]") == null))
        );
      }, tab)
      .catch(() => false);
  let open = await shows();
  for (let i = 0; !open && i < tries; i++) {
    await scrollRests(page);
    await button.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
    open = await shows();
  }
  if (!open || part !== "explanation") return open;
  if ((await figureTabWords(page)) && !(await openFigureTab(page, "overview"))) return false;
  return paneSlot(page, "explanation")
    .evaluate((el) => el.closest("[hidden]") == null, null, { timeout: 5000 })
    .catch(() => false);
}

/** Wait for the figures an event's chain read gives: the read starts once the
 *  reader has rested on the event (hooks/usePageRead.ts), and a bar stands for
 *  each figure until it lands. False where a bar is left. */
export async function paneReadLands(page, id, { timeout = 60_000 } = {}) {
  const body = paneBody(page, "figures", id);
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if ((await body.count()) > 0 && (await body.locator("[data-pending-bar], [data-sheet-skeleton]").count()) === 0)
      return true;
    await page.waitForTimeout(150);
  }
  return false;
}

/** After an overview's hook (`data-first-view-figure`, `data-first-view-headline`):
 *  the page's own, since Figures' Overview draws with the same parts. */
export const OVERVIEW_ONLY = ":not([data-event-pane] *)";

/** The position today in full, under the page's overview, where a page with a
 *  pane stands the Lifetime flows' explanation. */
export const STANDING = '[data-pane-slot="standing"] [data-prov-scope="flows"]';
/** Open it, and wait for the read some pages make for it. False where the page
 *  has none, or its read never landed. */
export async function openStanding(page, { timeout = 60_000 } = {}) {
  const show = page.locator('[data-standing-more] button[aria-expanded="false"]').first();
  const hide = page.locator('[data-standing-more] button[aria-expanded="true"]').first();
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if ((await hide.count()) > 0 && (await page.locator(`${STANDING} [data-standing-read]`).count()) === 0) return true;
    if ((await show.count()) > 0) await show.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
  }
  return false;
}

/** Press the held segment of a side's bar in the pane's Chart, whose figure and
 *  receipt stand in the panel it opens: the bars over the charts print none.
 *  The panel, or null where none opened. */
export async function openHeldPanel(page, side) {
  const seg = page.locator(`${PANE} [data-pane-flows] [data-flow-side="${side}"] [data-flow-seg]`).first();
  const panel = page.locator("[data-flow-panel]").first();
  for (let i = 0; i < 4; i++) {
    if ((await panel.count()) > 0) {
      const open = await seg.getAttribute("aria-expanded", { timeout: 2000 }).catch(() => null);
      if (open === "true") return panel;
    }
    await seg.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
  }
  return null;
}

/** The tabs of the second row under Figures, where the family has one
 *  (lib/shared/figure-tabs.ts): its words, or null. A new visit opens on
 *  Overview; the tab chosen holds from event to event, and page to page. */
export const figureTabWords = (page) =>
  page.evaluate(() => {
    const row = document.querySelector('[data-event-pane] [role="tablist"][aria-label="Figures"]');
    // The event view's one row holds the page's other tabs after the event's.
    const own = [...(row?.querySelectorAll('[role="tab"]') ?? [])].filter(
      (b) => !["activity", "map"].includes(b.getAttribute("data-card-tab")),
    );
    return row ? own.map((b) => b.textContent.trim()) : null;
  });
/** Whether the event's figures draw `control`, a tab or a switch under Figures.
 *  Looked for while they are being read, `timeout` at most: a row's tabs follow
 *  its figures. False once they are drawn and the tabs have stood unchanged for
 *  `quiet` without it. */
async function figuresDraw(page, control, { quiet = 2000, timeout = 60_000 } = {}) {
  const until = Date.now() + timeout;
  let was = null;
  let since = Date.now();
  while ((await control.count()) === 0) {
    const tabs = await page
      .evaluate((pane) => {
        const figures = document.querySelector(`${pane} [data-pane-slot="figures"]`);
        // A row with no figures says why; the same words in a status say the list is loading.
        const none = [...document.querySelectorAll(`${pane} [data-pane-none]`)].some(
          (el) => !el.closest('[role="status"]'),
        );
        if (!none && !figures?.querySelector("[data-pane-body]")) return null;
        if (figures?.querySelector("[data-pending-bar], [data-sheet-skeleton]")) return null;
        return [...document.querySelectorAll(`${pane} [role="tablist"][aria-label="Figures"] [data-card-tab]`)]
          .map((el) => el.getAttribute("data-card-tab"))
          .join();
      }, PANE)
      .catch(() => null);
    if (tabs == null || tabs !== was) [was, since] = [tabs, Date.now()];
    else if (Date.now() - since >= quiet) return false;
    if (Date.now() > until) return false;
    await page.waitForTimeout(100);
  }
  return true;
}
/** Each tab's words, by its key. */
export const FIGURE_TAB_WORDS = {
  overview: "Overview",
  collateral: "Collateral",
  debt: "Debt",
  risk: "Risk and limits",
};
/** Press a tab under Figures (`overview`, `collateral`, `debt`, `risk`) until
 *  it is the chosen one. False where the row has no such tab, within seconds of
 *  its figures being drawn. */
export async function openFigureTab(page, tab, { tries = 6 } = {}) {
  const button = page.locator(`${PANE} [role="tablist"][aria-label="Figures"] [data-card-tab="${tab}"]`).first();
  const chosen = async () =>
    (await button.getAttribute("aria-selected", { timeout: 5000 }).catch(() => null)) === "true";
  for (let i = 0; i < tries; i++) {
    if (!(await figuresDraw(page, button))) return false;
    if (await chosen()) return true;
    await button.evaluate((el) => el.click(), null, { timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(200);
  }
  return chosen();
}

/** The part of the page that holds the price chart: Risk and limits where the
 *  pane stands it there, else the pane, or the panel on a page with none. */
export const PRICE_CHART =
  ":is([data-risk-price], [data-event-pane]:has([data-pane-charts]):not(:has([data-risk-price])), body:not(:has([data-event-pane] [data-pane-charts])) [data-flows-combined])";
/** Land on the price chart wherever the page's pane stands it: Risk and limits
 *  under Figures, or Chart. Returns the place, "risk" or "chart", or null where
 *  the page draws none in time or its tab never showed. */
export async function openPriceChart(page, { timeout = 60_000 } = {}) {
  const at = await page
    .waitForFunction(
      (pane) => {
        const slot = (name) => document.querySelector(`${pane} [data-pane-slot="${name}"]`);
        if (slot("risk")?.querySelector("[data-pane-charts]")) return "risk";
        return slot("chart")?.querySelector("[data-price-lines], [data-price-line]") ? "chart" : false;
      },
      PANE,
      { timeout, polling: 100 },
    )
    .then((h) => h.jsonValue())
    .catch(() => null);
  if (!at) return null;
  if (at === "chart") return (await openPaneTab(page, "chart")) ? at : null;
  if (!(await openPaneTab(page, "figures")) || !(await openFigureTab(page, "risk"))) return null;
  // The chart is measured, and its labels drawn, once its tab shows.
  await page
    .waitForFunction(
      (pane) => {
        const risk = document.querySelector(`${pane} [data-pane-slot="risk"]`);
        const chart = risk?.querySelector("[data-flow-chart-engine]");
        return !chart || Number(chart.getAttribute("data-flow-lw-plot-w")) > 0;
      },
      PANE,
      { timeout: 10_000 },
    )
    .catch(() => {});
  return at;
}

/** The keys of the tabs under Figures, for `openFigureTab`: empty where the
 *  family has none. */
export const figureTabKeys = (page) =>
  page
    .locator(`${PANE} [role="tablist"][aria-label="Figures"] [data-card-tab]`)
    .evaluateAll((els) =>
      els.map((e) => e.getAttribute("data-card-tab")).filter((k) => k !== "activity" && k !== "map"),
    );
/** The event's figures as text, those of every tab under Figures: the pane is
 *  on Figures, and is left on Overview. Throws where a tab will not open or
 *  its figures cannot be read, since callers assert what the text lacks and a
 *  part read would pass them. */
export async function figuresText(page, id) {
  const said = [];
  const tabs = await figureTabKeys(page);
  for (const tab of tabs.length ? tabs : [null]) {
    if (tab && !(await openFigureTab(page, tab)))
      throw new Error(`figuresText: the ${tab} tab under Figures did not open`);
    said.push(
      (await paneBody(page, "figures", id)
        .textContent({ timeout: 5000 })
        .catch((e) => {
          throw new Error(`figuresText: no figures for ${id}${tab ? ` on ${tab}` : ""} (${e.message.split("\n")[0]})`);
        })) ?? "",
    );
  }
  if (tabs.length) await openFigureTab(page, "overview");
  return said.join("\n");
}

/** Choose an event and show one tab under Figures, Overview unless told: its
 *  words as the reader sees them, one space between them. Null where the row
 *  is not on the page, was never chosen, or the tab did not open. */
export async function chosenFigures(page, id, tab = "overview") {
  if (!(await isSelected(page, id)) && !(await selectRow(page, id))) return null;
  if (!(await openPaneTab(page, "figures")) || !(await openFigureTab(page, tab))) return null;
  const words = await paneBody(page, "figures", id)
    .innerText({ timeout: 5000 })
    .catch(() => null);
  return words == null ? null : words.replace(/\s+/g, " ").trim();
}

/** The pane's sheet draws one value column (event-sheet.tsx, `sheet-one`), and
 *  a switch in a side's heading says which: `tokens` or `usd`. Press it on a
 *  tab that draws a side; the cells to read are `[data-sheet-col="phone"]`.
 *  The choice holds from tab to tab and event to event. False where the tab
 *  draws no switch. */
export async function showSheetColumn(page, col) {
  const button = page.locator(`${PANE} [data-sheet-column] button`).nth(col === "tokens" ? 0 : 1);
  const pressed = async () =>
    (await button.getAttribute("aria-pressed", { timeout: 5000 }).catch(() => null)) === "true";
  for (let i = 0; i < 6; i++) {
    if (!(await figuresDraw(page, button))) return false;
    if (await pressed()) return true;
    await button.evaluate((el) => el.click(), null, { timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(150);
  }
  return pressed();
}

/** The first lone event on the timeline, by id: a row in no group, or null. */
export async function firstPaneRow(page, timeout = 240_000) {
  return page
    .waitForFunction(
      () => {
        const row = [...document.querySelectorAll("[data-event-id]")].find(
          (el) => el.querySelector("[data-pane-card]") && !el.closest("[data-group-frame]"),
        );
        return row ? row.getAttribute("data-event-id") : false;
      },
      null,
      { timeout, polling: 500 },
    )
    .then((h) => h.jsonValue())
    .catch(() => null);
}

/** The numbers of the first and the last counted row drawn. A row beside a pane
 *  states no number: the pane's foot states the selected one's, "40 of 68", or
 *  a group's first and last, "97–144 of 168". Rows are pressed inward from each
 *  end until the foot states one, at most `within` of them: a market note has no
 *  number, and nor has an event the page adds from another read, such as an
 *  E-Mode change. `{ first, last }`, each `{ lo, hi, total }`, or null where no
 *  row near that end states one. */
export async function paneEndNumbers(page, within = 8) {
  // The page draws more rows while it is idle, so its last row is read once their count rests.
  const until = Date.now() + 30_000;
  for (let was = -1, n; Date.now() < until && (n = await page.locator(PANE_ROW).count()) !== was; was = n)
    await page.waitForTimeout(3500);
  const out = { first: null, last: null };
  for (const end of ["first", "last"]) {
    const counted = await page
      .locator(PANE_ROW)
      .evaluateAll((els) => els.filter((el) => !el.matches("[data-note-shell]")).map((el) => el.dataset.paneCard));
    if (end === "last") counted.reverse();
    for (const id of counted.slice(0, within)) {
      const card = page.locator(`[data-pane-card="${quoted(id)}"]`).first();
      const marked = () => card.evaluate((el) => el.hasAttribute("data-pane-selected"), null, { timeout: 1000 });
      if (!(await pressRow(page, card, marked, 3))) continue;
      const said = await page
        .locator("[data-pane-foot]")
        .first()
        .getAttribute("data-event-count", { timeout: 2000 })
        .catch(() => null);
      const m = /^\s*([\d,]+)(?:–([\d,]+))? of ([\d,]+)\s*$/.exec(said ?? "");
      const n = (v) => Number(v.replace(/,/g, ""));
      if (!m) continue;
      out[end] = { lo: n(m[1]), hi: n(m[2] ?? m[1]), total: n(m[3]) };
      break;
    }
  }
  return out;
}

/** The strip's date once the list has come to rest: a step scrolls the list
 *  there, and the date moves with it. */
export async function settledDate(page, { quiet = 700, timeout = 20_000 } = {}) {
  const read = () =>
    page.evaluate(() => [document.querySelector("[data-flow-date]")?.textContent?.trim() ?? "", window.scrollY]);
  let last = await read();
  let since = Date.now();
  const until = Date.now() + timeout;
  while (Date.now() < until && Date.now() - since < quiet) {
    await page.waitForTimeout(100);
    const now = await read();
    if (now[0] !== last[0] || now[1] !== last[1]) since = Date.now();
    last = now;
  }
  return last[0];
}
