// What receipt-families.test.mjs reads from one drawn card (receipt-families.dom.tsx): every entry its registry
// holds across the card's states. A page card draws the explanation and the figures together; a timeline card is
// opened and read on each tab, with every before → after showing its change, and the entries are merged by id.

/** The card's entries, merged across its states, and whether its registry keys event-scoped; `error` where the
 *  card did not draw or holds nothing to pick. */
export async function collectFamilyCard(page, card) {
  const sec = page.locator(`[data-family-card="${card}"]`);
  if (await sec.locator("[data-render-error]").count())
    return { error: `did not draw: ${(await sec.textContent()).slice(0, 200)}`, entries: [] };
  // A failed read settles a beat after the click that starts it (the harness refuses every request).
  const settle = () => page.waitForTimeout(120);
  const closed = sec.locator('[data-row-control][aria-expanded="false"]');
  if (card.endsWith("|timeline") && (await closed.count())) await closed.first().click({ force: true });
  await settle();
  const byId = new Map();
  let eventScoped = null;
  const snapshot = async () => {
    // A pick inside the opened panel: a pick in a timeline row's head would also close the row.
    const inPanel = sec.locator('[data-anatomy="T2"] [data-prov-pickable]');
    const picks = (await inPanel.count()) ? inPanel : sec.locator("[data-prov-pickable]");
    if (!(await picks.count())) return;
    await picks.first().click({ force: true });
    const r = await page.evaluate(() => window.probe.entries());
    if (!r) return;
    eventScoped = r.eventScoped;
    for (const e of r.entries) byId.set(e.id, e);
  };
  // Before → after first, then each transition's change.
  const read = async () => {
    await snapshot();
    const show = sec.locator('button[aria-label="Show total change"]');
    for (let i = 0; i < 20 && (await show.count()); i++) await show.first().click({ force: true });
    await settle();
    await snapshot();
  };
  const tabs = sec.getByRole("tab");
  const n = await tabs.count();
  if (n === 0) await read();
  for (let i = 0; i < n; i++) {
    await tabs.nth(i).click({ force: true });
    await settle();
    await read();
  }
  if (byId.size === 0) return { error: "registered nothing", entries: [] };
  return { eventScoped, entries: [...byId.values()] };
}
