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

/** The member noun a group's label states: "72 redemptions, …" → "redemptions". */
export function groupNoun(label) {
  return /^[\d,]+ ([^,]+),/.exec(label ?? "")?.[1] ?? null;
}

/** An open group draws its members a batch at a time (decision 0039, rule 5;
 *  `GROUP_MEMBER_BATCH` in group-frame.tsx): the next batch's button, under
 *  the drawn members, while more remain. */
export const GROUP_MORE = "[data-group-more] button";

/** Press an open group's next-batch button from inside the page until every
 *  member is drawn (`data-group-members-drawn` reaches `data-group-members`).
 *  A Playwright click would scroll the button into view and trip the
 *  window's sentinel under it. */
export async function drawAllMembers(page, frameHandle, { max = 200 } = {}) {
  for (let i = 0; i < max; i++) {
    const pressed = await frameHandle.evaluate((el) => {
      const b = el.querySelector(":scope > [data-group-members] > [data-group-more] button");
      if (!b) return false;
      b.click();
      return true;
    });
    if (!pressed) return true;
    await page.waitForTimeout(50);
  }
  return false;
}

/** Open a closed group from its ⋮, or from its pill where its row draws no ⋮,
 *  as beside a pane: `frame` is a Locator on a closed `[data-group-frame]`.
 *  Retries the trigger, since a press before hydration is lost. Resolves true
 *  once the frame reads "open", with every member drawn unless `allMembers` is
 *  false. */
export async function openGroup(page, frame, { tries = 6, allMembers = true } = {}) {
  const handle = await frame.elementHandle();
  if (!handle) return false;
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
        if (allMembers) await drawAllMembers(page, handle);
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
        if (allMembers) await drawAllMembers(page, handle);
        return true;
      }
    }
    await page.waitForTimeout(700);
  }
  return false;
}
