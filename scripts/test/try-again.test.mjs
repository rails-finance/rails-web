// The button that reads a failed read again (components/shared/try-again.tsx):
// its line is read out, and the focus stays where the button stood.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("try-again.dom.tsx")]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

test("the line comes into a status that is already there", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  await page.getByText("It was not read.").waitFor();
  assert.deepEqual(await page.evaluate(() => window.said), ["It was not read."]);
  await ctx.close();
});

test("the focus goes to what the button stood in", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  await page.getByRole("button", { name: "Try again" }).focus();
  await page.keyboard.press("Enter");
  await page.getByText("Reading it…").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), "part");
  // Only while it holds it.
  const left = await page.evaluate(() => {
    document.activeElement.blur();
    const part = document.getElementById("part");
    return [part.hasAttribute("tabindex"), part.style.outline];
  });
  assert.deepEqual(left, [false, ""]);
  await ctx.close();
});
