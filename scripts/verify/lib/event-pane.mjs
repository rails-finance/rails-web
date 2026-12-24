// The shared position page's pane, as the verifiers read it
// (components/shared/event-pane.tsx, components/shared/pane-scroll.tsx).
// ----------------------------------------------------------------------------
// The page stands one tabbed pane beside its timeline from 768px and under it,
// as a sheet, below that. A row opens nothing: a press puts it at the reading
// line and selects it, which marks the row (`data-pane-selected`) and its
// control (`aria-current="true"`), and draws its explanation and figures in
// the pane's slots under the event's id (`[data-pane-body]`, scoped by
// `data-prov-scope`). Each body is mounted while its tab is chosen. The Lifetime flows
// charts and bars stand in the Chart and Flows tabs.
//
//   import { selectRow, openPaneTab, paneBody } from "./lib/event-pane.mjs";
//   if ((await selectRow(page, id)) && (await openPaneTab(page, "figures")))
//     await paneBody(page, "figures", id).locator("[data-sheet]").count();

export const PANE = "[data-event-pane]";
/** Whether an address opens on the shared page with a pane: a Liquity V2,
 *  Ebisu or Asymmetry Trove, a Liquity V1, Aave V3, SparkLend, Compound V2,
 *  Moonwell or Dolomite account, an Aave V4 account on one spoke, a Compound V3
 *  account in one market, a LlamaLend, Alchemix V3 or Frankencoin position, a
 *  Sky Savings holder, a Lido Lend or Morpho market position, a Maker vault, or
 *  a Fluid or f(x) position on Ethereum.
 *  An event's address (one card, no pane) and the Aave and Morpho vaults do not. */
export const drawsPane = (path) => {
  const at = new URL(path, "http://localhost").pathname.replace(/\/$/, "");
  return /^\/ethereum\/((liquity-v2\/trove|ebisu|asymmetry)\/[^/]+\/\d+|(liquity-v1|aave-v3|spark|compound-v2|moonwell|sky-savings|frankencoin)\/0x[0-9a-f]{40}|compound-v3\/[^/]+\/0x[0-9a-f]{40}|aave-v4\/spoke\/[^/]+\/0x[0-9a-f]{40}|dolomite\/0x[0-9a-f]{40}\/\d+|alchemix\/eth-[a-z]+\/\d+|llamalend\/0x[0-9a-f]{40}\/0x[0-9a-f]{40}|(morpho|lido-lend)\/(0x)?[0-9a-f]{64}-0x[0-9a-f]{40}|makerdao\/(\d+|0x[0-9a-f]{40})|fluid\/\d+|fx\/(wsteth|wbtc)-\d+)$/i.test(
    at,
  );
};
/** Beside a pane, draw each event as its own row: "Group like events" makes a
 *  run one row there, which nothing opens and which holds no event's id. Any
 *  other page keeps its own groups. A served folder is a row either way.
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
 *  holds them all on a page with no pane, the pane its charts and bars. */
export const FLOWS = ":is([data-flows-combined], [data-event-pane])";
export const PANE_ROW = "[data-pane-card]";

const quoted = (id) => id.replace(/"/g, '\\"');
/** A timeline row by its event's id. */
export const rowById = (page, id) => page.locator(`[data-event-id="${quoted(id)}"]`).first();
/** The pane's tab button. */
export const paneTabButton = (page, tab) => page.locator(`${PANE} [data-card-tab="${tab}"]`).first();
/** What the pane draws in a tab. */
export const paneSlot = (page, tab) => page.locator(`${PANE} [data-pane-slot="${tab}"]`).first();
/** The event's own body in the Explanation or Figures tab: nothing while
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
 *  spine's button; from there it is the row's title. False where the page
 *  draws no such row, or the press never selected it. */
export async function selectRow(page, id, { tries = 8, timeout = 60_000 } = {}) {
  const row = rowById(page, id);
  const there = await row
    .locator(PANE_ROW)
    .first()
    .waitFor({ state: "attached", timeout })
    .then(() => true)
    .catch(() => false);
  return there && pressRow(page, row, () => isSelected(page, id), tries);
}

/** Press `row` until `selected` answers true. */
async function pressRow(page, row, selected, tries) {
  const phone = (page.viewportSize()?.width ?? 1280) < 640;
  const press = row.locator(phone ? "[data-spine-toggle]" : "[data-pane-title]").first();
  for (let i = 0; i < tries; i++) {
    // A raised sheet covers the rows: its handle lowers it first.
    const handle = page.locator('[data-pane-sheet="open"] [data-pane-handle]');
    if ((await handle.count()) > 0) {
      await handle.click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(400);
    }
    // Clear of the strip docked at the top and the shut sheet at the foot.
    await row.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" })).catch(() => {});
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

/** Press a pane tab until the pane shows it, raising the sheet where the pane
 *  is one. False where the page has no such tab, or it never showed. */
export async function openPaneTab(page, tab, { tries = 6, timeout = 60_000 } = {}) {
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
        const slot = pane?.querySelector(`[data-pane-slot="${tab}"]`);
        return (
          pane?.getAttribute("data-event-pane") === tab &&
          pane.getAttribute("data-pane-sheet") !== "shut" &&
          // The Map tab draws its map in no slot.
          (tab === "map" || (slot != null && slot.closest("[hidden]") == null))
        );
      }, tab)
      .catch(() => false);
  for (let i = 0; i < tries; i++) {
    if (await shows()) return true;
    await scrollRests(page);
    await button.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
  }
  return shows();
}

/** The tabs of the second row under Figures, where the family has one
 *  (lib/shared/figure-tabs.ts): its words, or null. A new visit opens on
 *  Overview; the tab chosen holds from event to event. */
export const figureTabWords = (page) =>
  page.evaluate(() => {
    const row = document.querySelector('[data-event-pane] [role="tablist"][aria-label="Figures"]');
    return row ? [...row.querySelectorAll('[role="tab"]')].map((b) => b.textContent.trim()) : null;
  });
/** Press a tab under Figures (`overview`, `collateral`, `debt`, `risk`) until
 *  it is the chosen one. */
export async function openFigureTab(page, tab, { tries = 6 } = {}) {
  const button = page.locator(`${PANE} [role="tablist"][aria-label="Figures"] [data-card-tab="${tab}"]`).first();
  const chosen = async () =>
    (await button.getAttribute("aria-selected", { timeout: 5000 }).catch(() => null)) === "true";
  for (let i = 0; i < tries; i++) {
    if (await chosen()) return true;
    await button.evaluate((el) => el.click()).catch(() => {});
    await page.waitForTimeout(200);
  }
  return chosen();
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

/** The numbers of the first and the last row drawn. A row beside a pane states
 *  no number: the pane's foot states the selected one's, "40 of 68", or a
 *  group's first and last, "97–144 of 168". Each row is pressed and the foot
 *  read: `{ first, last }`, each `{ lo, hi, total }`, or null where the page
 *  draws no such row or states no number for it. */
export async function paneEndNumbers(page) {
  // The page draws more rows while it is idle, so its last row is read once their count rests.
  const until = Date.now() + 30_000;
  for (let was = -1, n; Date.now() < until && (n = await page.locator(PANE_ROW).count()) !== was; was = n)
    await page.waitForTimeout(3500);
  const out = { first: null, last: null };
  for (const end of ["first", "last"]) {
    const card = page.locator(PANE_ROW)[end]();
    if ((await card.count()) === 0) continue;
    const handle = await card.elementHandle();
    const marked = () => handle.evaluate((el) => el.isConnected && el.hasAttribute("data-pane-selected"));
    if (!(await pressRow(page, card, marked, 8))) continue;
    const said = await page
      .locator("[data-pane-foot] [data-place-count]")
      .first()
      .textContent({ timeout: 5000 })
      .catch(() => null);
    const m = /^\s*([\d,]+)(?:–([\d,]+))? of ([\d,]+)\s*$/.exec(said ?? "");
    const n = (v) => Number(v.replace(/,/g, ""));
    if (m) out[end] = { lo: n(m[1]), hi: n(m[2] ?? m[1]), total: n(m[3]) };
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
