// A Liquity pool position's CSV where the page's first read held the newest
// rows (ui-jobs 1244): the press waits for the read of the whole history the
// page makes for its flows, says when that read failed, and makes it again.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures");
const PAGES = {
  "liquity-v2": "liquity-v2-sp-page/open.json",
  ebisu: "liquity-v2-sp-page/ebisu.json",
  "liquity-v1-stability-pool": "liquity-v1-pool-pages/deposit-open.json",
  "liquity-v1-staking": "liquity-v1-pool-pages/stake-open.json",
};
const HELD = 2;
const browser = await launch();
const js = browser ? await bundle("pool-csv.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

for (const [name, file] of Object.entries(PAGES)) {
  const saved = JSON.parse(readFileSync(path.join(DIR, file), "utf8"));
  const total = saved.timeline.totalEvents;
  const open = async () => {
    const { ctx, page } = await openPage(browser, { html: shell('</style><meta charset="utf-8"><style>'), js });
    page.setDefaultTimeout(10_000);
    await page.evaluate((x) => window.probe.mount(...x), [name, saved, HELD]);
    const press = async () => {
      const row = page.getByText("Download CSV").first();
      if (!(await row.isVisible())) await page.getByRole("button", { name: "Share and export" }).first().click();
      await row.click();
    };
    const asked = () => page.evaluate(() => window.probe.asked.length);
    const answer = (ok) => page.evaluate((x) => window.probe.answer(x), ok);
    return { ctx, page, press, asked, answer };
  };
  const numbers = async (file) =>
    readFileSync(await file.path(), "utf8")
      .trim()
      .split("\r\n")
      .slice(1)
      .map((l) => Number(l.split(",")[0]));

  test(`${name}: a press while the whole read is out waits for it`, opts, async () => {
    assert.ok(total > HELD && saved.timeline.rows.length === total);
    const { ctx, page, press, asked, answer } = await open();
    const file = page.waitForEvent("download");
    await press();
    await page.getByText("Loading the whole history…").waitFor();
    await answer(true);
    assert.deepEqual(
      await numbers(await file),
      Array.from({ length: total }, (_, i) => i + 1),
    );
    assert.equal(await asked(), 1, "the page's one read");
    await ctx.close();
  });

  test(`${name}: a failed read is said, and the next press makes it again`, opts, async () => {
    const { ctx, page, press, asked, answer } = await open();
    await answer(false);
    await page.waitForTimeout(100);
    let file = page.waitForEvent("download", { timeout: 1500 }).catch(() => null);
    await press();
    await answer(false);
    await page.getByText("The whole history could not be loaded, so nothing was downloaded. Try again.").waitFor();
    assert.equal(await file, null);
    file = page.waitForEvent("download");
    await press();
    await answer(true);
    assert.equal((await numbers(await file)).length, total);
    assert.equal(await asked(), 3);
    await ctx.close();
  });
}
