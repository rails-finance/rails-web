// The Chart tab's answer for a chosen event follows the page's replay, and
// SparkLend's is its position state's (components/shared/replay-read-after.ts,
// components/protocol/{compound,aave-v3}/read-after.ts). Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("after-answers.dom.tsx")]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

async function open(name) {
  const { page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate((n) => window.t.mount(n), name);
  const says = (text) =>
    page
      .waitForFunction((t) => document.querySelector("p")?.textContent === t, text, { timeout: 5000 })
      .catch(async () => {
        assert.equal(await page.textContent("p"), text);
      });
  return { page, says, land: (n) => page.evaluate((n) => window.t.land(n), n) };
}

test("an event chosen before the replay is answered once it lands, and again as it grows", opts, async () => {
  const { page, says, land } = await open("replay");
  await says("waiting");
  await land(2);
  await says("6000 1500");
  await land(3);
  await says("9000 1500");
  await page.close();
});

test("compound-v3: the same", opts, async () => {
  const { page, says, land } = await open("compound");
  await says("waiting");
  await land(1);
  // 20,000 USDC at $0.9998.
  await says("19996 0");
  await page.close();
});

test("spark: 2 WETH at $3,000 and 1,500.5 DAI owed, from the position read around the event", opts, async () => {
  const { page, says } = await open("spark");
  await says("6000 1500.5");
  await page.close();
});

test("spark: a sample with no position reads says so", opts, async () => {
  const { page, says } = await open("sparkUnread");
  await says("the position after this event was not read");
  await page.close();
});
