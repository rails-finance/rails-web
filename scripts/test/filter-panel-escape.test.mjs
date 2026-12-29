// Escape in a filter's search box, in a listing's filter panel
// (components/shared/filter-bar/filter-sheet.tsx): the first press goes back to
// the filters with the edits kept, and the next closes the panel, also in a
// layer Escape closes. In a field elsewhere, Escape is the field's. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [chromium, webkit] = await Promise.all([launch("chromium"), launch("webkit")]);
after(() => Promise.all([chromium?.close(), webkit?.close()]));
const some = chromium ?? webkit;
const js = some ? await bundle("filter-panel-escape.dom.tsx") : null;
const html = some
  ? shell(await stylesheet(["../components/shared/filter-*.tsx", "../components/shared/filter-bar/*.tsx"]))
  : null;

for (const [name, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
]) {
  const opts = { skip: browser ? false : `${name} did not start` };
  const open = async (inLayer) => {
    const { ctx, page } = await openPage(browser, { html, js, viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(8000);
    await page.evaluate((x) => window.mount(x), inLayer);
    const at = {
      button: page.getByRole("button", { name: /^Filters/ }),
      panel: page.locator("[data-filter-sheet]"),
      row: page.locator('[data-filter-sheet-row="asset"]'),
      search: page.getByLabel("Filter options"),
    };
    await at.button.click();
    return { ...at, page, focused: (l) => l.evaluate((e) => e === document.activeElement), done: () => ctx.close() };
  };

  for (const inLayer of [false, true])
    test(
      `${name}${inLayer ? ", in a layer over the page" : ""}: Escape leaves a filter's search box, and then the panel`,
      opts,
      async () => {
        const { page, button, panel, row, search, focused, done } = await open(inLayer);
        const option = panel.getByRole("checkbox", { name: "Asset 13" });
        await row.click();
        await search.fill("13");
        await option.click();
        await search.focus();
        await page.keyboard.press("Escape");
        await search.waitFor({ state: "detached" });
        assert.equal(await panel.count(), 1, "the panel is still open");
        assert.equal(await focused(row), true, "focus is on the filter's row");

        await row.click();
        assert.equal(await option.getAttribute("aria-checked"), "true", "the edit is kept");
        await page.keyboard.press("Escape");
        await search.waitFor({ state: "detached" });
        await page.keyboard.press("Escape");
        await panel.waitFor({ state: "detached" });
        assert.equal(await button.count(), 1, "what the panel is in is still open");
        assert.equal(await focused(button), true, "focus is on the button");
        assert.deepEqual(await page.evaluate(() => window.applied), [], "a closed panel applies nothing");
        if (inLayer) {
          await page.keyboard.press("Escape");
          await page.getByText("The layer is closed.").waitFor();
        }
        await done();
      },
    );

  test(`${name}: Escape in a field outside the panel clears the field alone`, opts, async () => {
    const { page, panel, done } = await open(false);
    const field = page.getByLabel("Elsewhere");
    await field.focus();
    await page.keyboard.press("Escape");
    assert.equal(await field.inputValue(), "");
    assert.equal(await panel.count(), 1, "the panel is still open");
    await done();
  });
}
