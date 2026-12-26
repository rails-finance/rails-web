// "Timeline settings" by keyboard (components/shared/filter-bar/filter-sheet.tsx):
// Tab goes from the button along its row into the panel, and Escape closes the
// panel from the button, the row or the panel, with focus back on the button.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("count-strip.dom.tsx"),
  stylesheet([
    "../components/shared/timeline-*.tsx",
    "../components/shared/filter-*.tsx",
    "../components/shared/filter-bar/*.tsx",
    "../components/shared/strip-part.tsx",
    "../components/shared/event-pane.tsx",
    "../lib/shared/ui-grammar.ts",
  ]),
]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

for (const set of [false, true])
  test(`Tab enters the panel and Escape leaves it${set ? ", a filter set" : ""}`, opts, async () => {
    const { ctx, page } = await openPage(browser, {
      html: shell(css),
      js: `window.how = ${JSON.stringify({ chart: !set, set })};\n${js}`,
      viewport: { width: 1280, height: 800 },
    });
    const button = page.getByRole("button", { name: /^Timeline settings/ });
    const panel = page.getByRole("region", { name: "Timeline settings" });
    const at = () =>
      page.evaluate(() => {
        const e = document.activeElement;
        if (e.matches("[data-filter-sheet-open]")) return "button";
        return e.closest("[data-filter-sheet]") ? "panel" : e.closest("[data-filters-keep]") ? "row" : e.tagName;
      });
    const closed = async (from) => {
      await panel.waitFor({ state: "detached" });
      assert.equal(await button.getAttribute("aria-expanded"), "false", from);
      assert.equal(await at(), "button", `focus after Escape on the ${from}`);
    };
    assert.equal(await page.getByRole("heading", { name: "Timeline", exact: true }).count(), 1);
    await button.focus();
    await page.keyboard.press("Enter");
    await panel.waitFor();
    assert.equal(await button.getAttribute("aria-expanded"), "true");
    await page.keyboard.press("Escape");
    await closed("button");

    await page.keyboard.press("Enter");
    await panel.waitFor();
    const seen = [];
    do {
      await page.keyboard.press("Tab");
      seen.push(await at());
    } while (seen.at(-1) === "row" && seen.length < 8);
    assert.equal(seen.at(-1), "panel", `Tab went ${seen}`);
    assert.equal(seen.includes("row"), set, `Tab went ${seen}`);
    await page.keyboard.press("Escape");
    await closed("panel");

    if (set) {
      await page.keyboard.press("Enter");
      await panel.waitFor();
      await page.locator("[data-filters-keep] [data-pill-clear], [data-pill-row] button").first().focus();
      assert.equal(await at(), "row");
      await page.keyboard.press("Escape");
      await closed("row");
    }
    await ctx.close();
  });
