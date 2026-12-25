// Reaching the provenance inspector from a verifier.
// ----------------------------------------------------------------------------
// The inspector is armed in one place (rails-ops TO-DO-ui-jobs 625): the
// profile menu's switch (H20.1, `[data-profile-menu-prov]`, reading "on" or
// "off"), which saves the choice in localStorage (`rails-prov-inspector`) and
// arms the page at once, on the routes in lib/shared/prov-preference-routes.ts.
// While the inspector is armed on a page with a traced value, its indicator
// (`[data-prov-inspect-on]`, H7.4) stands beside the profile control, so its
// presence is the armed state (ui-jobs 651).
//
//   import { ARMED, armInspector } from "./lib/prov-inspector.mjs";
//
// `armInspector` leaves the tool ARMED and says so, and is idempotent. False on
// a route the switch does not arm, which is a finding, not a flake.

export const ARMED = "[data-prov-inspect-on]";
const H20 = '[data-anatomy="H20"]:visible';
const SWITCH = "[data-profile-menu-prov]";

/** Press a control where it stands. A locator's click may scroll the page
 *  first, and a page with a pane reads its event off the scroll. A control out
 *  of view takes the locator's click. */
async function pressInPlace(target) {
  const page = target.page();
  await target.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
  const box = await target.boundingBox({ timeout: 1_000 }).catch(() => null);
  const view = page.viewportSize();
  const x = box ? box.x + box.width / 2 : -1;
  const y = box ? box.y + box.height / 2 : -1;
  const inView = view && x > 0 && x < view.width && y > 0 && y < view.height;
  const onTop =
    inView &&
    (await target.evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x, y)), [x, y]).catch(() => false));
  if (onTop) await page.mouse.click(x, y);
  else await target.click({ timeout: 10_000 }).catch(() => {});
}

/** With the profile menu open, open its Advanced group where it is closed (it
 *  starts closed; Miles 13 Nov 2026), so the switch is drawn. */
export async function openAdvanced(page) {
  const head = await page
    .waitForSelector('[data-profile-menu-group-toggle="advanced"]', { timeout: 4_000 })
    .catch(() => null);
  if (head && (await head.getAttribute("aria-expanded")) === "false")
    await pressInPlace(page.locator('[data-profile-menu-group-toggle="advanced"]').first());
}

/** Turn the profile menu's switch on (where it reads off) and wait for the
 *  page to arm. The menu is closed from its control: Escape would also be the
 *  inspector's. */
export async function armInspector(page) {
  if ((await page.locator(`${ARMED}:visible`).count()) > 0) return true;
  // A press inside the hydration window is lost rather than answered late,
  // so open the menu again until the switch shows.
  for (let i = 0; i < 4; i++) {
    await pressInPlace(page.locator(H20).first());
    await openAdvanced(page);
    const sw = await page.waitForSelector(SWITCH, { timeout: 4_000 }).catch(() => null);
    if (!sw) continue;
    if ((await sw.getAttribute("data-profile-menu-prov")) === "off") await pressInPlace(page.locator(SWITCH).first());
    if (await page.$("[data-profile-menu]")) await pressInPlace(page.locator(H20).first());
    // The rail and the bar each hold the indicator, one of them hidden.
    const shown = page.locator(`${ARMED}:visible`).first();
    if (
      await shown.waitFor({ timeout: 6_000 }).then(
        () => true,
        () => false,
      )
    )
      return true;
  }
  return (await page.locator(`${ARMED}:visible`).count()) > 0;
}

/** The saved choice (`rails-prov-inspector`, lib/shared/prov-preference.ts),
 *  and whether the page shows the inspector armed. */
export async function inspectorState(page) {
  return {
    saved: await page.evaluate(() => localStorage.getItem("rails-prov-inspector")).catch(() => null),
    armed: (await page.locator(`${ARMED}:visible`).count()) > 0,
  };
}

/** Put the saved choice back to `state.saved` the way the app's own switch
 *  does (setProvPreference: write or remove the key, then its change event),
 *  so this page and the next page of the context arrive as they would have.
 *  Where it was not armed, waits for the indicator to go. */
export async function restoreInspector(page, state) {
  await page
    .evaluate((v) => {
      if (v == null) localStorage.removeItem("rails-prov-inspector");
      else localStorage.setItem("rails-prov-inspector", v);
      window.dispatchEvent(new Event("rails:prov-preference"));
    }, state.saved)
    .catch(() => {});
  if (state.armed) return;
  // A page armed on arrival keeps its mode until Escape puts it down, and an
  // Escape can be lost while a menu or dialog is open: pressed until the
  // receipt and the indicator are both gone, up to four times.
  const up = async () =>
    (await page.locator(".prov-inspect-pop").count()) > 0 || (await page.locator(`${ARMED}:visible`).count()) > 0;
  for (let i = 0; i < 4 && (await up()); i++) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
  }
}

/** The receipt behind a traced value in `scope` (a locator): the first
 *  `span.prov-locate-box` whose text matches `valueText`, or `valueText`
 *  itself where it is a locator. Arms through the switch, picks and reads the
 *  popover, shuts it with Escape, then puts the inspector back as it found
 *  it, the saved choice included, so the page and the context's next page
 *  are left as they were. `{ keep: true }` leaves it armed. Null where
 *  nothing matched or the route does not arm. Event pages are not on the
 *  switch's routes, so a card is read on its timeline. */
export async function receiptIn(scope, valueText, { keep = false } = {}) {
  const page = scope.page();
  const found = await inspectorState(page);
  if (!(await armInspector(page))) {
    if (!keep) await restoreInspector(page, found);
    return null;
  }
  try {
    const target =
      typeof valueText === "string"
        ? scope.locator("span.prov-locate-box").filter({ hasText: valueText }).first()
        : valueText;
    if ((await target.count()) === 0) return null;
    await pressInPlace(target);
    const pop = page.locator(".prov-inspect-pop");
    await pop.waitFor({ state: "visible", timeout: 10000 });
    return await pop.innerText();
  } catch {
    return null;
  } finally {
    if (await page.$(".prov-inspect-pop")) await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    if (!keep) await restoreInspector(page, found);
  }
}
