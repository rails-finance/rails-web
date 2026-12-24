// The line for a failed e-mode read stands in the room over the list's first
// row (components/shared/over-rows.tsx): no row moves as it comes in, is
// pressed, or answers, and it does not reach what is above the room.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("over-rows.dom.tsx"),
  stylesheet([
    "../components/shared/over-rows.tsx",
    "../components/shared/try-again.tsx",
    "../components/protocol/aave-v3/emode-read-line.tsx",
    "../scripts/test/over-rows.dom.tsx",
  ]),
]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

for (const [width, hasTouch] of [
  [1200, false],
  [390, true],
  [320, true],
])
  test(`at ${width}px, no row moves and the line keeps to its room`, opts, async () => {
    const { ctx, page } = await openPage(browser, {
      html: shell(`<style>${css}</style>`),
      js,
      viewport: { width, height: 800 },
      hasTouch,
    });
    await page.locator("#r1").waitFor();
    const at = () => page.evaluate(() => document.getElementById("r1").getBoundingClientRect().top);
    const was = await at();
    const says = async (words) => {
      await page.getByRole("status").getByText(words).waitFor();
      assert.equal(await at(), was, `the rows moved at "${words}"`);
      const [line, card] = await page.evaluate(() => [
        document.querySelector("[data-over-rows]").getBoundingClientRect().top,
        document.getElementById("card").getBoundingClientRect().bottom,
      ]);
      assert.ok(line >= card, `"${words}" reaches ${card - line}px over the card`);
    };
    await page.evaluate(() => window.set("failed"));
    await says("were not read");
    await page.getByRole("button", { name: "Try again" }).click();
    await says("Reading");
    await page.evaluate(() => window.set("done"));
    await says("in the list");
    await ctx.close();
  });
