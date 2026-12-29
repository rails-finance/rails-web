// An Earn Pool deposit's, a Floor Loan's and a pETH account's page comes with
// its wallet's name, as a CDP's does (polaris-holder-name.test.mjs): the
// heading has it when the page first shows, and the browser does not ask for
// it (rails-ops ui-jobs 1212).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";
import { PAGES } from "./polaris-holder-reads.mjs";

const browser = await launch();
const js = browser ? await bundle("polaris-holder-pages.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

async function open(name, came) {
  const { holder, initial } = PAGES[name];
  const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const named = () => page.evaluate(() => document.body.textContent.includes("holder.eth"));
  await page.evaluate((a) => window.t.mount(...a), [name, holder, initial, came]);
  const first = await named();
  // Past the names' batch.
  await page.waitForTimeout(600);
  const asked = (await page.evaluate(() => window.t.asked())).filter(
    (u) => /address-kind/.test(u) || (/\/api\/ens\//.test(u) && u.toLowerCase().includes(holder)),
  );
  const out = { first, later: await named(), asked };
  await ctx.close();
  assert.deepEqual(errors, []);
  return out;
}

for (const name of Object.keys(PAGES)) {
  test(`${name}: the name is there as the page shows, and nothing is asked`, opts, async () => {
    assert.deepEqual(await open(name, { name: "holder.eth" }), { first: true, later: true, asked: [] });
  });

  test(`${name}: a name the server did not have in time is not added`, opts, async () => {
    assert.deepEqual(await open(name, { name: undefined }), { first: false, later: false, asked: [] });
  });

  test(`${name}: without the page's facts the browser asks for the name`, opts, async () => {
    const { asked } = await open(name, null);
    assert.ok(asked.some((u) => /\/api\/ens\//.test(u)));
  });
}
