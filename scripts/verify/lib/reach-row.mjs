// Bring a timeline row into the list, by its event's number.
// ----------------------------------------------------------------------------
// A long history opens on its newest rows, the older ones under a gap that
// states their numbers (`data-timeline-gap="1-270"`, anatomy L8.2), and like
// events stand in one closed group whose pill states its members' numbers
// (`data-group-lo`, `data-group-hi`). `reachRow` reads on from the gap that
// holds the number until it holds it no more, then opens the group that does.
// Beside a pane nothing opens a group: the caller turns grouping off first
// (`ungroupBesidePane`), and the group's events are read where they stand, their
// place naming their numbers ("Events 12 to 40 not loaded").
//
//   import { reachRow } from "./lib/reach-row.mjs";
//   if (await reachRow(page, id, num)) await selectRow(page, id);
//
// Each press on a gap is one read of the page's own route, so a caller's page
// budget counts them; `reads` caps them.

import { drawWholeList, restoreNearRows } from "../../lib/timeline-draw.mjs";
import { CLOSED_GROUP, WAITING_GROUP, drawAllMembers, openGroup } from "./group-rows.mjs";

/** A gap whose events can still come. */
const STILL = ["reading", "waiting", "later"];
/** The gap that holds number `n`: "reading"; "waiting", a read out for over 15 s;
 *  "later", one that ended on the server's ask for a wait; "failed", "idle",
 *  "too long" where nothing reads it, or null where no gap holds it. */
const gapAt = (page, n, press = false) =>
  page.evaluate(
    ([n, press, still]) => {
      const gap = [...document.querySelectorAll("[data-timeline-gap]")].find((g) => {
        const [lo, hi] = g.getAttribute("data-timeline-gap").split("-").map(Number);
        return lo <= n && n <= hi;
      });
      if (!gap) return null;
      const status = gap.getAttribute("data-timeline-gap-status");
      const button = gap.querySelector("[data-timeline-gap-read]");
      if (!button && !still.includes(status)) return "too long";
      if (press && status === "idle") button.click();
      return status;
    },
    [n, press, STILL],
  );

/** True once the row of event `id`, number `n`, is in the list. */
export async function reachRow(page, id, n, { reads = 12, timeout = 30_000 } = {}) {
  const row = page.locator(`[data-event-id="${id.replace(/"/g, '\\"')}"]`).first();
  const drawn = async () => (await row.count()) > 0;
  if (await drawn()) return true;
  // A gap or a group far from the window is not drawn either.
  let { synced } = await drawWholeList(page);
  try {
    for (let i = 0; i < reads && !(await drawn()); i++) {
      const status = await gapAt(page, n, true);
      if (status === null) break;
      if (status === "failed" || status === "too long") return false;
      const until = Date.now() + timeout;
      const named = () =>
        page.locator("[data-timeline-gap]").evaluateAll((g) => g.map((e) => e.dataset.timelineGap).join());
      const before = await named();
      while (Date.now() < until && (await named()) === before && (await gapAt(page, n)) !== "failed")
        await page.waitForTimeout(100);
      // Not read in all that time: a wait has its own name.
      const left = (await named()) === before ? await gapAt(page, n) : null;
      if (left === "waiting" || left === "later") {
        console.log(`reachRow: event ${n} is not in the list, its gap is "${left}" after ${timeout / 1000} s`);
        return false;
      }
      synced = (await drawWholeList(page)).synced || synced;
    }
    if (await drawn()) return true;
    const groups = page.locator(CLOSED_GROUP);
    const at = await groups.evaluateAll(
      (frames, n) =>
        frames.findIndex((f) => {
          const pill = f.querySelector("[data-group-lo]");
          return pill && Number(pill.dataset.groupLo) <= n && n <= Number(pill.dataset.groupHi);
        }),
      n,
    );
    if (at >= 0) await openGroup(page, groups.nth(at), { allMembers: "held" }).catch(() => {});
    for (const frame of await page.$$(WAITING_GROUP)) {
      const holds = await frame.evaluate((el, n) => {
        const said = /events? ([\d,]+)(?: to ([\d,]+))?/i.exec(
          el.querySelector("[data-group-wait]")?.textContent ?? "",
        );
        const [lo, hi] = [said?.[1], said?.[2] ?? said?.[1]].map((v) => Number((v ?? "NaN").replace(/,/g, "")));
        return lo <= n && n <= hi;
      }, n);
      if (holds) await drawAllMembers(page, frame, { held: true }).catch(() => {});
    }
    return await row
      .waitFor({ state: "attached", timeout: 5000 })
      .then(() => true)
      .catch(() => false);
  } finally {
    await restoreNearRows(page, synced).catch(() => {});
  }
}

/** Read on into the older events until `drawn()` is true, for a row whose number
 *  the caller does not know. `{ found, reads, why }`: `reads` is how many times
 *  the gap was read, `why` what stopped it. The page also reads a gap by itself
 *  once it is near the window, so a caller holding a budget passes `spent`, the
 *  reads made so far as it counts them, and `reads` is then its rise. `spent`
 *  in the answer says that `reads` is what stopped it. The whole list stays drawn. */
export async function readBack(page, drawn, { reads: most = 12, timeout = 30_000, spent } = {}) {
  const before = spent?.();
  // Looked at and pressed in one go: the page can take a gap away at any moment,
  // and one that has gone counts as read.
  const at = (press = false) =>
    page.evaluate((press) => {
      const gap = [...document.querySelectorAll("[data-timeline-gap]")].at(-1);
      if (!gap) return null;
      const button = gap.querySelector("[data-timeline-gap-read]");
      const status = gap.getAttribute("data-timeline-gap-status");
      if (press && status === "idle") button?.click();
      return { lies: gap.getAttribute("data-timeline-gap"), status, button: button != null };
    }, press);
  for (let turn = 0; ; turn++) {
    const reads = spent ? spent() - before : turn;
    if (await drawn()) return { found: true, reads, why: null };
    // A row or a gap far from the window is not drawn until the whole list is.
    await drawWholeList(page);
    if (await drawn()) return { found: true, reads, why: null };
    // Drawing the list can bring the gap near: give the page's read the turn.
    await page.waitForTimeout(150);
    const was = await at();
    const stop = (why) => ({ found: false, reads: spent ? spent() - before : turn, why });
    if (!was) return stop("the list holds the whole history");
    if (was.status === "failed") return stop(`events ${was.lies} did not load`);
    if (!was.button && !STILL.includes(was.status)) return stop("the page reads no more of a history this long");
    if ((spent ? spent() - before : turn) >= most)
      return { ...stop(`events ${was.lies} are still to read`), spent: true };
    if (was.status === "idle") await at(true);
    const until = Date.now() + timeout;
    let now = was;
    while (Date.now() < until && now?.lies === was.lies && now.status !== "failed") {
      await page.waitForTimeout(100);
      now = await at();
    }
    if (now?.lies === was.lies && now.status !== "failed")
      return stop(
        `events ${was.lies} did not load in ${timeout / 1000} seconds` +
          (now.status === "waiting" || now.status === "later" ? `, and the gap is "${now.status}"` : ""),
      );
  }
}
