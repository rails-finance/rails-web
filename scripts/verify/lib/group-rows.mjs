// A group on the timeline, as the verifiers read it (rails-ops TO-DO-ui-jobs
// 250, third revision; `components/shared/group-frame.tsx`,
// `components/shared/timeline-run-card.tsx`).
// ----------------------------------------------------------------------------
// Until 7 Oct 2026 (`9301aba`) a run or served folder was a header named
// "72 consecutive redemptions — expand the run" whose click opened it. Since
// then a group is a `GroupFrame` (`data-group-frame="closed"` or `"open"`);
// closed, it holds one card whose header is named by the group's label
// ("72 redemptions, 1 Sep 2026 to 27 Sep 2026: cleared 2,010 USDaf, reduced
// 1,798 sUSDS"), and a click on that header opens the summary card. The
// members open from the group's pill under the node (`data-group-pill`, a
// <button> named "Show 72 grouped events, #97–168") or from the row's ⋮,
// "Show 72 grouped events" (`data-menu-item="show-group"`); open (since 22
// Dec 2026), the frame keeps the group's row as its head with the pill in the
// same seat, then the members and a second pill, both closing it; the head's
// ⋮ and each member's offer "Group 72 events".
//
//   import { GROUP_FRAME, GROUP_HEADER, groupCount, openGroup } from "./lib/group-rows.mjs";

/** Every group, closed or open. */
export const GROUP_FRAME = "[data-group-frame]";
/** A closed group's frame. */
export const CLOSED_GROUP = '[data-group-frame="closed"]';
/** An open group's frame. */
export const OPEN_GROUP = '[data-group-frame="open"]';
/** A group beside a pane with "Group like events" on: one row, which nothing
 *  opens and which holds no event. */
export const WHOLE_GROUP = '[data-group-frame="whole"]';
/** A closed group's pill: the button that opens it, carrying
 *  `data-group-count`, `data-group-lo` and `data-group-hi`. */
export const GROUP_PILL = `${CLOSED_GROUP} [data-group-pill="closed"]`;
/** An open group's pills, at the top and foot of its members: each closes it. */
export const OPEN_GROUP_PILL = `${OPEN_GROUP} [data-group-pill="open"]`;
/** The header inside a closed group's frame: the control named by the group's
 *  label. Beside a pane it selects the group and expands nothing, so it states
 *  no `aria-expanded` and names the pane it controls. */
export const HEADER_IN_GROUP = '[role="button"][aria-label]:is([aria-expanded], [aria-controls="event-pane-panel"])';
/** A closed group's header, from the page. */
export const GROUP_HEADER = `${CLOSED_GROUP} ${HEADER_IN_GROUP}`;

/** The member count a group's label states: "72 redemptions, …" → 72. */
export function groupCount(label) {
  return Number((/^([\d,]+) /.exec(label ?? "")?.[1] ?? "0").replace(/,/g, ""));
}

/** The events a group holds, from its label. A row that nothing opens says them
 *  after its name where the name counts something else: "9 × Withdrawal +
 *  repayment, 18 events, #1–18, …" → 18. */
export function groupSize(label) {
  const said = /, ([\d,]+) events(?:,|$)/.exec(label ?? "")?.[1];
  return said ? Number(said.replace(/,/g, "")) : groupCount(label);
}

/** The member noun a group's label states: "72 redemptions, …" → "redemptions". */
export function groupNoun(label) {
  return /^[\d,]+ ([^,]+),/.exec(label ?? "")?.[1] ?? null;
}

/** An open group past `GROUP_MEMBER_BATCH` members (group-frame.tsx) draws the
 *  ones near the window, each other a stand-in (`data-row-stand`). In a list
 *  with no scroll of its own (a still pane) it draws a batch at a time
 *  (decision 0039, rule 5): the next batch's button, under the drawn members,
 *  while more remain. */
export const GROUP_MORE = "[data-group-more] button";

/** Lets the lists drawn as a print by `drawAllMembers` draw the rows near the
 *  window again. A check of what a long list draws calls it first; a new page
 *  and `openGroup(…, { allMembers: false })` need no call. */
export async function restMembers(page) {
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.waitForTimeout(100);
}

/** Draw every member of an open group: as a print does, up to 400 of them,
 *  where it draws the ones near the window, else by its next-batch button.
 *  They stay drawn for the caller to read, until `restMembers`. A served group
 *  is waited for while its members are read. Throws where they did not load,
 *  where a part of them is still to be read or where some are not drawn; with
 *  `held`, as many of the ones the page holds as it draws at once will do. A
 *  Playwright click would scroll the button into view and trip the window's
 *  sentinel under it. */
export async function drawAllMembers(page, frameHandle, { max = 200, wait = 30_000, held: enough = false } = {}) {
  const count = () =>
    frameHandle.evaluate((el) => {
      const list = el.querySelector(":scope > [data-group-members]");
      const parts = [...el.querySelectorAll("[data-group-page]")];
      return {
        list: list != null,
        drawn: Number(list?.dataset.groupMembersDrawn ?? 0),
        of: Number(list?.dataset.groupMembers ?? 0),
        reading: parts.some((p) => ["reading", "waiting"].includes(p.dataset.groupPage)),
        later: parts.some((p) => p.dataset.groupPage === "later"),
        failed: parts.some((p) => p.dataset.groupPage === "failed"),
        // A group that is no row of its own reads its events near the window.
        first: parts.some((p) => p.dataset.groupPage === "idle" && p.dataset.groupPageLeft == null),
        // Each part names all the members not held.
        left: Math.max(0, ...parts.map((p) => Number(p.dataset.groupPageLeft ?? 0))),
      };
    });
  const no = async (why) => {
    await restMembers(page);
    throw new Error(`the open group ${why}: a check of them all cannot be made`);
  };
  const end = Date.now() + wait;
  let held = await count();
  while ((!held.list || held.reading || held.first) && Date.now() < end) {
    if (held.first)
      await frameHandle.evaluate((el) =>
        el.querySelector('[data-group-page="idle"]:not([data-group-page-left]) button')?.click(),
      );
    await page.waitForTimeout(100);
    held = await count();
  }
  if (!held.list) await no("draws no list of members");
  if (held.reading || held.first) await no("is still reading its members");
  if (held.later) await no("did not load its members, the server having asked for a wait");
  if (held.failed) await no("did not load its members");
  if (held.left > 0 && !enough) await no(`has ${held.left} members not read`);
  const whole = ({ drawn, of }) => drawn >= of;
  for (let i = 0; i < max; i++) {
    const pressed = await frameHandle.evaluate((el) => {
      const b = el.querySelector(":scope > [data-group-members] > [data-group-more] button");
      if (!b) return false;
      b.click();
      return true;
    });
    if (!pressed) {
      if (whole(await count())) return;
      await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
      await page.waitForTimeout(100);
      break;
    }
    await page.waitForTimeout(50);
  }
  const got = await count();
  if (enough || whole(got)) return;
  await no(`has ${got.drawn} of its ${got.of} members drawn`);
}

/** Open a closed group from its ⋮, or from its pill where its row draws no ⋮,
 *  as beside a pane: `frame` is a Locator on a closed `[data-group-frame]`.
 *  Retries the trigger, since a press before hydration is lost. Resolves true
 *  once the frame reads "open", with every member drawn unless `allMembers` is
 *  false, and throws where they cannot all be; "held" draws what the page
 *  holds and can draw at once. */
export async function openGroup(page, frame, { tries = 6, allMembers = true } = {}) {
  const handle = await frame.elementHandle();
  if (!handle) return false;
  // Beside a pane a group is one row that nothing opens (`chooseGroup`,
  // `readWaitingGroups`).
  if ((await handle.getAttribute("data-group-frame")) === "whole") return false;
  if (!allMembers) await restMembers(page);
  const opened = () =>
    page
      .waitForFunction((el) => el.getAttribute("data-group-frame") === "open", handle, { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
  for (let attempt = 0; attempt < tries; attempt++) {
    const menu = frame.locator('[data-event-head-menu] button[aria-haspopup="menu"]').first();
    if ((await menu.count()) === 0) {
      const pill = await handle.$('[data-group-pill="closed"]');
      await pill?.click({ timeout: 5000 }).catch(() => {});
      if (pill && (await opened())) {
        if (allMembers) await drawAllMembers(page, handle, { held: allMembers === "held" });
        return true;
      }
      await page.waitForTimeout(700);
      continue;
    }
    await menu.click().catch(() => {});
    const item = page.locator('[data-menu-item="show-group"]:visible').first();
    const shown = await item
      .waitFor({ state: "visible", timeout: 2500 })
      .then(() => true)
      .catch(() => false);
    if (shown) {
      await item.click().catch(() => {});
      if (await opened()) {
        if (allMembers) await drawAllMembers(page, handle, { held: allMembers === "held" });
        return true;
      }
    }
    await page.waitForTimeout(700);
  }
  return false;
}

/** Choose a group that is one row (`WHOLE_GROUP`) by its name, until the row is
 *  the pane's place. Its key, which names its figures in the pane
 *  (`data-pane-body`), or null where the press never chose it. */
export async function chooseGroup(page, frame, { tries = 6 } = {}) {
  const card = frame.locator("[data-pane-card]").first();
  if ((await card.count()) === 0) return null;
  const chosen = () => card.evaluate((el) => el.hasAttribute("data-pane-selected")).catch(() => false);
  for (let i = 0; i < tries; i++) {
    await card.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" })).catch(() => {});
    await page.waitForTimeout(150);
    await card
      .locator("[data-pane-title]")
      .first()
      .click({ timeout: 5000 })
      .catch(() => {});
    for (let k = 0; k < 20; k++) {
      if (await chosen()) return card.getAttribute("data-pane-card");
      await page.waitForTimeout(100);
    }
  }
  return null;
}

/** Beside a pane with grouping off (event-pane.mjs, `ungroupBesidePane`), or
 *  under a filter that takes part of a group, a served group's events stand in
 *  the list and are read as their place nears the window. */
export const WAITING_GROUP = `${OPEN_GROUP}:has([data-group-wait]:not([data-group-page-left]))`;

/** Read and draw the events of the groups still to be read, down the list as it
 *  is drawn, at most `max` of them; a large group is asked for by its button
 *  (`data-group-load`). How many were read: 0 where the list draws none that
 *  waits. Throws as `drawAllMembers` does where one did not load. */
export async function readWaitingGroups(page, { max = 12 } = {}) {
  // The stored choice is applied once the page is live: until then a group is
  // still one row.
  await page
    .waitForFunction(
      (whole) => {
        const kept = JSON.parse(localStorage.getItem("timeline-display-v3") || "{}");
        return (
          kept.groupEvents !== false ||
          [...document.querySelectorAll(`[data-flow-folder]:has(> ${whole})`)].every((f) =>
            f.querySelector("[data-group-load]"),
          )
        );
      },
      WHOLE_GROUP,
      { timeout: 60_000 },
    )
    .catch(() => {
      throw new Error("a group is still one row with grouping off: its events cannot be read");
    });
  let read = 0;
  for (; read < max; read++) {
    let frame = await page.$(WAITING_GROUP);
    if (!frame) {
      const load = page.locator("[data-group-load] button").first();
      if ((await load.count()) === 0) break;
      const group = page.locator("[data-flow-folder]").filter({ has: page.locator("[data-group-load]") });
      const id = await group.first().getAttribute("data-flow-folder");
      await load.evaluate((el) => el.click());
      frame = await page
        .locator(`[data-flow-folder="${id.replace(/"/g, '\\"')}"] ${OPEN_GROUP}`)
        .elementHandle({ timeout: 10_000 });
    }
    await drawAllMembers(page, frame, { held: true });
  }
  return read;
}
