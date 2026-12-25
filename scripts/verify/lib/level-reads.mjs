// The liquidation button's reads, for the scripts that capture them
// (TO-DO-ui-jobs 1161; lib/shared/level-reads.ts, lib/api/grouped-blocks.ts).
//
// Beside a pane the chart's levels (a health factor's line, a liquidation
// price) are read only once the reader presses the button
// (`[data-flow-level-toggle="ask"]`). A press sends its blocks in groups of up
// to 12 (`blocks=a,b,…`, answered `{ reads: { <name>: answer|null }, refused? }`),
// and a block named alone still goes as `block=`.

import { PANE, openPriceChart } from "./event-pane.mjs";

/** Where the events row and the protocol's change markers stand: under the
 *  page's chart, or in the pane's Chart tab, whichever tab is open. */
export const CHART = ":is([data-flows-combined], [data-event-pane])";

/** `[name, answer]` for each block a level read's response answers: one for a
 *  `block=` request, one a named block for a `blocks=` group, missed blocks
 *  (null) left out. A name is the block, with `:<tx>` where the family's read
 *  is of a transaction. */
export function answersOf(url, body) {
  const u = new URL(url, "http://x");
  const group = u.searchParams.get("blocks");
  if (group != null) {
    const reads = body && typeof body === "object" ? body.reads : null;
    if (!reads || typeof reads !== "object") return [];
    return Object.entries(reads).filter(([, a]) => a != null);
  }
  const block = u.searchParams.get("block");
  return block != null && body != null ? [[block, body]] : [];
}

/** The block names a level read's request asks for: its `blocks=` group, or
 *  its one `block=`. */
export function askedOf(url) {
  const u = new URL(url, "http://x");
  const group = u.searchParams.get("blocks");
  if (group != null) return [...new Set(group.split(",").filter(Boolean))];
  const block = u.searchParams.get("block");
  return block != null ? [block] : [];
}

/** Why a page's capture is not whole, or null: the button's reads never
 *  landed, the health view never showed, a block asked for was not answered,
 *  or nothing was read where the page has a level to read. A capture that is
 *  not whole is not written: a replay would pass on fewer reads. */
export function unfinished({ levels, health, asked, answered, reads }) {
  if (levels === "timeout") return "the liquidation button's reads did not land within 120 s";
  if (!health) return "the health view never showed";
  if (answered < asked) return `${asked - answered} of the ${asked} blocks asked for were not answered`;
  if (reads === 0 && levels !== "none") return `no level read (the button said "${levels}")`;
  return null;
}

/** The read's route and query without the block or blocks it names: the same
 *  for every read of one page. */
export function readPathOf(url) {
  const u = new URL(url, "http://x");
  u.searchParams.delete("block");
  u.searchParams.delete("blocks");
  u.searchParams.delete("tx");
  return u.pathname + u.search;
}

/** Press the liquidation button where it asks, and wait for its reads to land.
 *  Beside a pane the tab that holds the price chart is opened first. Returns what the
 *  button says after: "on", "off", "none" (no level to read), "absent" (no
 *  button: the page reads its levels unasked) or "timeout". */
export async function pressLevels(page, { timeout = 120_000 } = {}) {
  if ((await page.locator(PANE).count()) > 0) await openPriceChart(page).catch(() => null);
  const ask = page.locator('[data-flow-level-toggle="ask"]').first();
  if (
    !(await ask.waitFor({ timeout: 30_000 }).then(
      () => true,
      () => false,
    ))
  )
    return (await page.locator("[data-flow-level-none]").count()) > 0 ? "none" : "absent";
  await ask.click();
  const landed = await page
    .waitForFunction(
      () =>
        document.querySelector("[data-flow-level-none]")
          ? "none"
          : (() => {
              const v = document.querySelector("[data-flow-level-toggle]")?.getAttribute("data-flow-level-toggle");
              return v === "on" || v === "off" ? v : null;
            })(),
      null,
      { timeout },
    )
    .then(
      (h) => h.jsonValue(),
      () => "timeout",
    );
  return landed;
}
