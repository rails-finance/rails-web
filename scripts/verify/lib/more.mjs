/* The overview's More: its text is on the page only while it is open. */

/** Opens More under the overview's summary; false where the page draws none. */
export async function openMore(page, { timeout = 3_000 } = {}) {
  const more = page.locator("[data-more-toggle]:not([data-event-pane] *)").first();
  const there = await more
    .waitFor({ state: "visible", timeout })
    .then(() => true)
    .catch(() => false);
  if (!there) return false;
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  return page
    .waitForFunction(() => document.querySelector('[data-more-toggle][aria-expanded="true"]') != null, null, {
      timeout,
    })
    .then(() => true)
    .catch(() => false);
}
