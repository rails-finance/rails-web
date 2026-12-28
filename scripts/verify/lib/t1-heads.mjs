// A timeline row's T1 head as the disclosure verifiers read it: its visible
// items left to right and whether the chevron ends them
// (verify-disclosure-grammar.mjs, verify-cards-in-place.mjs).

/** A T1 head's visible leaf items, left to right: the words, the icons ("IMG")
 *  and the chevron ("CHEV"), up to the date. `last` is whether the chevron is
 *  the last of them on the left cluster (before the right end's date/time). */
export const headItems = (t1) =>
  t1.evaluate((el) => {
    const vis = (e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
    };
    const chev = el.querySelector("[data-evt-head-chev]");
    const meta = el.querySelector(".evt-meta");
    const items = [...el.querySelectorAll("span, img")]
      .filter((e) => vis(e) && !e.querySelector("span, img") && !(meta && meta.contains(e)))
      .map((e) => {
        if (chev && chev.contains(e)) return "CHEV";
        if (e.tagName === "IMG") return e.hasAttribute("data-party-icon") ? "PARTY" : "IMG";
        return e.textContent.trim();
      })
      .filter((t, i, a) => t && !(t === "CHEV" && a[i - 1] === "CHEV"));
    return { items, chev: !!chev && vis(chev), last: items.length > 0 && items[items.length - 1] === "CHEV" };
  });

/** Every T1 on the page that has a chevron: [number, words] with the images
 *  counted, so a family-wide "no icon" and "chevron last" reads in one call. */
export async function allHeads(page) {
  const heads = page.locator('[data-anatomy="T1"]');
  const n = Math.min(await heads.count(), 40);
  const out = [];
  for (let i = 0; i < n; i++) {
    const h = await headItems(heads.nth(i)).catch(() => null);
    if (h && h.chev) out.push(h);
  }
  return out;
}

/** Wait for the first T1 head, then for the rows under it to settle. */
export async function waitHeads(page) {
  await page
    .locator('[data-anatomy="T1"]')
    .first()
    .waitFor({ timeout: 180000 })
    .catch(() => {});
  await page.waitForTimeout(3000);
}
