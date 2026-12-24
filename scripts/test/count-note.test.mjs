// The line for a failed e-mode read stands under the timeline's count
// (components/shared/timeline-toolbar.tsx, CountNote): it moves neither the
// row nor the list, and keeps inside the strip and the page.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("count-note.dom.tsx"),
  stylesheet([
    "../components/shared/timeline-toolbar.tsx",
    "../components/shared/try-again.tsx",
    "../components/shared/timeline-*.tsx",
    "../components/shared/filter-*.tsx",
    "../components/shared/pill*.tsx",
    "../lib/shared/ui-grammar.ts",
    "../components/protocol/aave-v3/emode-read-line.tsx",
    "../scripts/test/count-note.dom.tsx",
  ]),
]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

for (const [width, hasTouch] of [
  [1200, false],
  [390, true],
  [320, true],
])
  test(`at ${width}px, nothing moves and the line keeps inside the strip`, opts, async () => {
    const { ctx, page } = await openPage(browser, {
      html: shell(css),
      js,
      viewport: { width, height: 800 },
      hasTouch,
    });
    await page.locator("[data-timeline-total]").waitFor();
    const box = (sel) =>
      page.evaluate((s) => {
        const { left, top, right, bottom } = document.querySelector(s).getBoundingClientRect();
        return { left, top, right, bottom };
      }, sel);
    const places = async () => [await box("button[title]"), await box("[data-date-control]"), await box("#list")];
    const was = await places();
    const says = async (words) => {
      await page.getByRole("status").getByText(words).waitFor();
      assert.deepEqual(await places(), was, `something moved at "${words}"`);
      const [note, strip, count] = [
        await box("[data-count-note]"),
        await box("#strip"),
        await box("[data-timeline-total]"),
      ];
      assert.ok(count.right - count.left > 20, `the count is hidden at "${words}"`);
      assert.ok(note.bottom <= strip.bottom, `"${words}" ends ${note.bottom - strip.bottom}px under the strip`);
      assert.ok(note.left >= 0 && note.right <= width, `"${words}" runs from ${note.left} to ${note.right}`);
      assert.ok(note.top >= count.bottom, `"${words}" is over the count`);
    };
    await page.evaluate(() => window.set("failed"));
    await says("were not read");
    await page.getByRole("button", { name: "Try again" }).click();
    await says("Reading");
    await page.evaluate(() => window.set("done"));
    await says("in the list");
    await ctx.close();
  });
