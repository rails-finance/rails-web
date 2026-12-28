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
// timelines outside `PositionPage` (the Base and Arbitrum pages, the Polaris
// pages, the Liquity V2 redeemer) number their rows; an event page draws
// its number as a pill in the card's header (`data-event-number-link`).
//
// So a row census counts `data-event-id`, and a check that a row draws NO
// number reads something only where other rows on the page draw theirs:
// `numberAbsence` says whether, and why not.

/** A timeline row, in every layout. */
export const ROW = "[data-event-id]";

/** `{ rows, paneRows, numbered }` once the rows have drawn and the page has
 *  hydrated: the rows, those standing beside a pane, and those carrying a
 *  number. A page that draws no row in `timeout` counts zero rows. */
export async function rowCensus(page, { timeout = 30_000 } = {}) {
  await page
    .locator(ROW)
    .first()
    .waitFor({ state: "attached", timeout })
    .catch(() => {});
  // The pane mounts in a layout effect at hydration, and the toolbar's
  // `data-ctrl-waking` clears after it (lib/shared/ui-grammar.ts).
  await page
    .waitForFunction(
      () =>
        document.querySelector("[data-event-id] [data-pane-card]") != null ||
        document.querySelector("[data-ctrl-waking]") == null,
      null,
      { timeout },
    )
    .catch(() => {});
  return page.evaluate(() => ({
    rows: document.querySelectorAll("[data-event-id]").length,
    paneRows: document.querySelectorAll("[data-event-id] [data-pane-card]").length,
    numbered: document.querySelectorAll("[data-event-id] [data-event-number]").length,
  }));
}

/** Whether "this row draws no number" can be read off a census: `readable`
 *  only where rows have drawn and some carry their number; `why` names what
 *  stands in the way. */
export function numberAbsence({ rows, paneRows, numbered }) {
  if (!rows) return { readable: false, why: "no timeline row drawn" };
  if (paneRows) return { readable: false, why: `the ${rows} rows stand beside a pane, where no row draws its number` };
  if (!numbered) return { readable: false, why: `none of the ${rows} rows draws a number` };
  return { readable: true, why: "" };
}
