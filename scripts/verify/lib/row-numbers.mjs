// Where a timeline row's number is in the DOM (components/shared/event-card.tsx,
// the row's stamp column; components/shared/event-number-pill.tsx).
// ---------------------------------------------------------------------------
// A timeline row carries `data-event-id` in every layout. Its number
// (`data-event-number`, on `PlainNumber`, or on the stamp that shows the row's
// date or transaction instead) draws only where no pane stands. Every position
// page built on `PositionPage` mounts `EventPaneRoot`, and once it has
// hydrated each row there carries `data-pane-card` and no number, at every
// width: beside the list from 768px, under the event view below it, with Sync
// timeline on or off. The server's HTML still draws the numbers until then. The
// timelines outside `PositionPage` (the Base and Arbitrum pages, the Liquity V2
// redeemer, Polaris's pETH, Stability Pool and reserve-loan pages; its Troves
// are on `PositionPage`) number their rows; an event page draws
// its number as a pill in the card's header (`data-event-number-link`).
//
// So a row census counts `data-event-id`. A check that a row draws NO number
// holds by the grammar beside a pane, and reads something elsewhere only
// where other rows on the page draw theirs: `numberAbsence` says which.

/** A timeline row, in every layout. */
export const ROW = "[data-event-id]";

/** `{ rows, paneRows, numbered }` once the rows have drawn and the page has
 *  hydrated: the rows, those standing beside a pane, and those carrying a
 *  number. A page that draws no row in `timeout` counts zero rows; numbered
 *  rows with no pane are held `settle` ms for a pane that mounts late. */
export async function rowCensus(page, { timeout = 30_000, settle = 3_000 } = {}) {
  await page
    .locator(ROW)
    .first()
    .waitFor({ state: "attached", timeout })
    .catch(() => {});
  // The pane mounts in a layout effect at hydration, and the toolbar's
  // `data-ctrl-waking` clears with it (lib/shared/ui-grammar.ts). The list can
  // hydrate later than the toolbar, so the server's numbered rows are not read
  // as an answer until a pane row stands or the numbers outlast `settle`.
  await page
    .waitForFunction(
      () =>
        document.querySelector("[data-event-id] [data-pane-card]") != null ||
        document.querySelector("[data-ctrl-waking]") == null,
      null,
      { timeout },
    )
    .catch(() => {});
  await page
    .waitForFunction(
      () =>
        document.querySelector("[data-event-id] [data-pane-card]") != null ||
        document.querySelector("[data-event-id] [data-event-number]") != null,
      null,
      { timeout: Math.min(timeout, 10_000) },
    )
    .catch(() => {});
  if ((await page.locator("[data-event-id] [data-pane-card]").count()) === 0)
    await page
      .locator("[data-event-id] [data-pane-card]")
      .first()
      .waitFor({ state: "attached", timeout: settle })
      .catch(() => {});
  return page.evaluate(() => ({
    rows: document.querySelectorAll("[data-event-id]").length,
    paneRows: document.querySelectorAll("[data-event-id] [data-pane-card]").length,
    numbered: document.querySelectorAll("[data-event-id] [data-event-number]").length,
  }));
}

/** Whether "this row draws no number" can be read off a census.
 *  `applicable` false beside a pane: once hydrated no row there draws a
 *  number, so the absence holds by the grammar and is stated, not read.
 *  Otherwise `readable` only where rows drew and some carry their number; a
 *  page with no row, or rows with no pane and no number, is unread (`why`). */
export function numberAbsence({ rows, paneRows, numbered }) {
  if (paneRows)
    return {
      applicable: false,
      readable: false,
      why: `the ${rows} rows stand beside a pane, where no row draws its number`,
    };
  if (!rows) return { applicable: true, readable: false, why: "no timeline row drawn" };
  if (!numbered) return { applicable: true, readable: false, why: `none of the ${rows} rows draws a number` };
  return { applicable: true, readable: true, why: "" };
}
