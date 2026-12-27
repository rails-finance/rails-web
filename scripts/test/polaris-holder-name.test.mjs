// A Polaris CDP page's holder comes with its name: the heading has it when the
// page first shows, and the browser asks for neither the name nor the account
// kind (rails-ops ui-jobs 1212). Every read is answered here.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { bundle, launch, openPage, REPO, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("polaris-no-record.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

const SAVED = JSON.parse(readFileSync(path.join(REPO, "scripts/fixtures/polaris-position-page/sample.json"), "utf8"));
const OWNER = SAVED.chain.owner;
const ANSWERS = { timeline: [502, {}], positions: [502, {}], chain: [200, SAVED.chain] };

async function open(came) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport: { width: 1280, height: 900 } });
  const named = () => page.evaluate(() => document.body.textContent.includes("holder.eth"));
  await page.evaluate((a) => window.t.mount(...a), [ANSWERS, SAVED, OWNER, came]);
  const first = await named();
  // Past the live read and the names' batch.
  await page.waitForTimeout(600);
  const asked = (await page.evaluate(() => window.t.asked())).filter(
    (u) => /address-kind/.test(u) || (/\/api\/ens\//.test(u) && u.toLowerCase().includes(OWNER)),
  );
  const out = { first, later: await named(), asked };
  await ctx.close();
  return out;
}

test("the name is there as the page shows, and nothing is asked", opts, async () => {
  assert.deepEqual(await open({ name: "holder.eth" }), { first: true, later: true, asked: [] });
});

test("a name the server did not have in time is not added", opts, async () => {
  assert.deepEqual(await open({ name: undefined }), { first: false, later: false, asked: [] });
});

test("without the page's facts the browser asks for the name, and never for the kind", opts, async () => {
  const { asked } = await open(null);
  assert.ok(asked.length > 0);
  assert.ok(
    asked.every((u) => !/address-kind/.test(u)),
    asked.join(),
  );
});
