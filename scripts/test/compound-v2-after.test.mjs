// The Chart tab asks for a Compound V2 account after a pressed event alone
// (components/protocol/compound-v2/read-after.ts).
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("compound-v2-after.dom.tsx")]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

async function open(at = null) {
  const { page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate((at) => window.t.mount(at), at);
  const t = (name, arg) => page.evaluate(([n, a]) => window.t[n](a), [name, arg]);
  return { page, t };
}

test("a load asks for nothing, and each pressed event is asked for once", opts, async () => {
  const { page, t } = await open();
  assert.deepEqual(await t("asked"), []);
  await t("show", "e1");
  await t("show", "e2");
  assert.deepEqual(await t("asked"), ["e1", "e2"]);
  assert.equal(await t("said"), "waiting");
  await t("fail");
  assert.equal(await t("said"), "the position after this event was not read");
  assert.deepEqual(await t("asked"), ["e1", "e2"]);
  await page.close();
});

test("the event a link landed on is not asked for until another was pressed", opts, async () => {
  const { page, t } = await open("e1");
  await t("show", "e1");
  assert.deepEqual(await t("asked"), []);
  assert.equal(await t("said"), "unasked");
  await t("show", "e2");
  assert.equal(await t("said"), "waiting");
  await t("show", "e1");
  assert.deepEqual(await t("asked"), ["e2", "e1"]);
  await page.close();
});

test("an event the list's scroll chooses is not asked for", opts, async () => {
  const { page, t } = await open();
  await t("sync", true);
  await t("show", "e1");
  await t("show", "e2");
  assert.deepEqual(await t("asked"), []);
  assert.equal(await t("said"), "unasked");
  await page.close();
});
