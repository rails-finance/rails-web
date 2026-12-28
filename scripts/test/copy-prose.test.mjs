// The copy button under a section of prose (components/shared/copy-prose.tsx):
// what it copies, what it says, and where it does not stand. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("copy-prose.dom.tsx"),
  stylesheet(["../components/shared", "../lib/shared"]),
]);
after(() => browser?.close());
const skip = browser ? false : "no Chromium to launch";
const html = shell(css).replace("<head>", '<head><meta charset="utf-8">');

/** A page whose clipboard keeps what is written, or refuses it. */
async function open(show, { refuses = false } = {}) {
  const { page } = await openPage(browser, { html, js });
  await page.evaluate((no) => {
    const writeText = async (t) => {
      if (no) throw new Error("refused");
      window.copied = t;
    };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  }, refuses);
  await page.evaluate((s) => window.t[s](), show);
  return page;
}
const button = (page) => page.locator("[data-copy-prose]");
const copied = async (page) => {
  await button(page).click();
  await page.locator("[data-copy-prose-said]", { hasText: "Copied" }).waitFor();
  return page.evaluate(() => window.copied);
};

test("an event: its word, its moment, a sentence to a line, figures as shown", { skip }, async () => {
  const page = await open("event");
  await page.waitForFunction(() => document.querySelectorAll("[data-pane-card]").length === 2);
  await page.evaluate(() => window.t.select(0));
  // The open tip and the drawn mark's name are no part of the sentence.
  await page.locator("[role=tooltip]").first().waitFor();
  assert.equal(
    await copied(page),
    [
      "Deposit",
      "20 Sep 2026 14:05 UTC",
      "",
      "The wallet added 1.2K WETH to the pool.",
      "The rate was 1.23% a year.",
      "Fees went to the vault.",
    ].join("\n"),
  );
  await page.evaluate(() => window.t.select(1));
  await page.locator("#body", { hasText: "What happened." }).waitFor();
  assert.equal(await button(page).count(), 0, "one line has no button");
});

test("the learn-more panel: its title first, its headings apart, no links", { skip }, async () => {
  const page = await open("panel");
  assert.equal(
    await copied(page),
    [
      "How a deposit works",
      "",
      "A deposit adds collateral.",
      "It costs 0.5% at most.",
      "",
      "How it works",
      "1. The pool takes the tokens.",
      "2. The position grows.",
      "",
      "What can change",
      "Rate — It moves each day.",
    ].join("\n"),
  );
  assert.equal(await page.locator("[role=dialog] a svg[data-out-arrow]").count(), 1);
  assert.doesNotMatch(await page.locator("[role=dialog]").innerText(), /↗/);
});

test("a summary: the part behind More while it is closed", { skip }, async () => {
  const page = await open("summary");
  assert.equal(await page.getByText("It opened in May.").isVisible(), false);
  assert.equal(
    await copied(page),
    ["This position holds 1.2K WETH.", "It owes nothing.", "", "Lifetime", "It opened in May."].join("\n"),
  );
});

test("a refused copy says so, and the button's touch area is 44px", { skip }, async () => {
  const page = await open("panel", { refuses: true });
  await button(page).click();
  await page.locator("[data-copy-prose-said]", { hasText: "Not copied" }).waitFor();
  const area = await button(page).evaluate((b) => {
    const { width, height } = getComputedStyle(b, "::after");
    return [width, height];
  });
  assert.deepEqual(area, ["44px", "44px"]);
  assert.equal(await button(page).getAttribute("aria-label"), "Copy text");
});

test("words still to come hide the button; one line has none", { skip }, async () => {
  const waiting = await open("pending");
  await button(waiting).waitFor({ state: "hidden" });
  assert.equal(await button(waiting).count(), 1);
  const line = await open("line");
  await line.getByText("It holds nothing.").waitFor();
  assert.equal(await button(line).count(), 0);
});
