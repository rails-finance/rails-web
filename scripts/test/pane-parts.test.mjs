// A row with no figures takes the last row's tabs away, and they stand again
// on a row that has them (components/shared/event-card.tsx). Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("pane-parts.dom.tsx")]);
after(() => browser?.close());

test("a row or a group with no figures has no tabs", { skip: browser ? false : "no Chromium to launch" }, async () => {
  const { page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate(() => window.t.mount());
  await page.waitForFunction(() => document.querySelectorAll("[data-pane-card]").length === 4);
  const whole = ["collateral", "debt", "risk"];
  const first = await page.evaluate(() => window.t.select(0, "risk"));
  assert.deepEqual([first.held, first.stands], [whole, "risk"]);
  for (const i of [1, 3]) {
    const none = await page.evaluate((k) => window.t.select(k), i);
    assert.deepEqual([none.held, none.stands], [[], "overview"], none.text);
    const back = await page.evaluate(() => window.t.select(0));
    assert.deepEqual([back.held, back.stands], [whole, "risk"]);
  }
});

test(
  "Overview states the amounts a row holds where no dollar is read",
  { skip: browser ? false : "no Chromium to launch" },
  async () => {
    const { page } = await openPage(browser, { html: shell(""), js });
    await page.evaluate(() => window.t.mount());
    await page.waitForFunction(() => document.querySelectorAll("[data-pane-card]").length === 4);
    const { text } = await page.evaluate(() => window.t.select(2, "overview"));
    for (const said of ["46.003", "25,000", "71,606"]) assert.ok(text.includes(said), `${said} in: ${text}`);
    assert.equal(text.split("Dollar total not read").length - 1, 2);
  },
);
