// A backend with no read of the account at an event: the cards go to the whole
// history, asked for once; an event it does not know is a failed read
// (hooks/useCompoundV2Stretches.ts). Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("state-read-missing.dom.tsx")]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

async function press(answer) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  let reads = 0;
  await page.route("**/api/compound-v2/timeline/state?*", (r) => (reads++, r.fulfill({ status: 404, ...answer })));
  const button = page.locator("button");
  await button.click();
  await page.waitForFunction(() => document.querySelector("button").textContent !== "reading");
  const said = await button.textContent();
  await button.click();
  await page.waitForTimeout(100);
  const asked = await page.evaluate(() => window.asked);
  await ctx.close();
  return { said, reads, history: asked.history };
}

test("no such route: the history is asked for once, and the route no more", opts, async () => {
  const got = await press({ contentType: "text/html", body: "Cannot GET /api/compound-v2/timeline/state" });
  assert.deepEqual(got, { said: "history", reads: 1, history: 1 });
});

test("an event the route does not know fails, and is read again when asked", opts, async () => {
  const got = await press({ json: { code: "EVENT_NOT_FOUND" } });
  assert.deepEqual(got, { said: "failed", reads: 2, history: 0 });
});
