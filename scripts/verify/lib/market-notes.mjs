// Market notes on a desktop timeline, for the verifiers that read them.
// ----------------------------------------------------------------------------
// Since rails-ops TO-DO-ui-jobs item 399 every note draws its collapsed row
// (`[data-market-note]`, or `[data-market-note-run]` for a run of rate notes)
// whenever Display's "Market notes" is on; the spine markers and "Open all
// market notes" are gone.
//
//   import { showNoteRows, setMarketNotes, marketNoteCount } from "./lib/market-notes.mjs";
//
//   showNoteRows(context)       nothing since item 399: the rows draw at rest.
//                               Kept so its callers read unchanged.
//   setMarketNotes(page, on)    Display's "Market notes", ticked or not;
//                               false when the page offers no such item.
//   marketNoteCount(page)       every note the timeline places, drawn or not:
//                               `data-market-notes` on the timeline root. The
//                               toolbar's "Market notes · N" pill stated it
//                               until item 118.
//   openedNote(row)             chooses or opens a note, and gives its row's
//                               words with its panel's. Beside a pane its row
//                               is a card of the list and the pane has the
//                               panel; elsewhere it opens in its row.
//   showLiveGroup(page)         chooses the live notes' card, whose lines the
//                               pane then has; elsewhere they stand in it.

// eslint-disable-next-line no-unused-vars
export async function showNoteRows(context) {}

/** The timeline's own Display trigger; the page chrome has a Display control
 *  of its own with the same accessible name. Beside a pane its title names the
 *  timeline, elsewhere each row. */
const displayTrigger = (page) =>
  page
    .locator(
      'button[aria-label="Display"]:is([title="Choose what each timeline row shows"], [title="Choose what the timeline shows"])',
    )
    .first();

export async function setMarketNotes(page, wantOn) {
  const trigger = displayTrigger(page);
  if ((await trigger.count()) === 0) return false;
  await trigger.click();
  const item = page.locator("button.overlay-item", { hasText: /^Market Notes$/i }).first();
  const offered = await item
    .waitFor({ state: "visible", timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  if (offered) {
    const on = (await item.locator(".bg-rb-500").count()) > 0;
    if (on !== wantOn) await item.click();
  }
  // A second press of the trigger closes the menu.
  await trigger.click();
  return offered;
}

export async function marketNoteCount(page) {
  const v = await page
    .locator("[data-timeline-rows-drawn]")
    .first()
    .getAttribute("data-market-notes")
    .catch(() => null);
  return v == null ? 0 : Number(v);
}

export async function openedNote(row) {
  const page = row.page();
  const words = async (l) => ((await l.allTextContents()).join(" ") ?? "").replace(/\s+/g, " ");
  await row.scrollIntoViewIfNeeded();
  if ((await row.getAttribute("data-pane-card").catch(() => null)) != null) {
    const id = await row.getAttribute("data-pane-card");
    await row.locator(".pane-row-title").click();
    await page.waitForTimeout(250);
    const figures = page.locator("[data-event-pane] [role=tab]", { hasText: /^Figures$/ });
    if (await figures.count()) await figures.first().click();
    await page.waitForTimeout(250);
    return `${await words(row)} ${await words(page.locator(`[data-pane-body="${id}"]`))}`;
  }
  const expander = row.getByRole("button", { expanded: false }).first();
  if (await expander.count()) await expander.click().catch(() => {});
  await page.waitForTimeout(250);
  const derivation = row.getByRole("button", { name: /how this note was derived/i });
  if (await derivation.count())
    await derivation
      .first()
      .click()
      .catch(() => {});
  await page.waitForTimeout(200);
  return words(row);
}

export async function showLiveGroup(page) {
  const card = page.locator("[data-live-note-group][data-pane-card]");
  if (await card.count()) await openedNote(card.first());
}
