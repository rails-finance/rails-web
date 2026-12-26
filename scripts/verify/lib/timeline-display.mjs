// The timeline's display choices for the verifiers (components/shared/timeline-toolbar.tsx).
// ----------------------------------------------------------------------------
// Beside a pane they are switches, `[data-display-switch="<key>"]`, in the panel
// (below sm the sheet) that "Timeline settings" opens; elsewhere they are the
// rows of the Display menu. The page chrome has a Display control of its own with
// the same accessible name, so the menu's button is named by its title.
//
//   const display = await openTimelineDisplay(page);   null where neither opens
//   await display.labels()             the choices' words, in order
//   display.item("Market notes")       one choice's locator, by its words
//   await display.isOn(item)           whether it is on
//   await display.close()

import { closeFilterSheet, openFilterSheet } from "./listing-toolbar.mjs";

const words = async (l) => (await l.allInnerTexts()).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
const exact = (label) => new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i");

export async function openTimelineDisplay(page) {
  const row = page.locator("[data-filters-keep]").first();
  if ((await row.count()) > 0) {
    if (!(await openFilterSheet(page, row))) return null;
    const items = page.locator("[data-filter-sheet] [data-display-switch]");
    await items.first().waitFor({ state: "visible", timeout: 5000 });
    return {
      labels: () => words(items),
      item: (label) => items.filter({ hasText: exact(label) }).first(),
      isOn: async (item) => (await item.getAttribute("aria-checked")) === "true",
      close: () => closeFilterSheet(page),
    };
  }
  const trigger = page.locator('button[aria-label="Display"][title="Choose what each timeline row shows"]').first();
  if ((await trigger.count()) === 0) return null;
  await trigger.click();
  const items = page.locator("button.overlay-item");
  const drawn = await items
    .first()
    .waitFor({ state: "visible", timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (!drawn) return null;
  return {
    labels: () => words(items),
    item: (label) => items.filter({ hasText: exact(label) }).first(),
    isOn: async (item) => (await item.locator(".bg-rb-500").count()) > 0,
    // A second press of the trigger closes the menu.
    close: () => trigger.click(),
  };
}
