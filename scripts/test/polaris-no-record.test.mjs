// A CDP page where the index answered 404 names the read that failed, and
// never the index (ui-jobs 1218). Where the index did not answer it still
// says so.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { bundle, launch, openPage, REPO, shell } from "./dom-harness.mjs";
import { NEVER_MINTED } from "../../lib/polaris/no-record.ts";

const browser = await launch();
const js = browser ? await bundle("polaris-no-record.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

const DIR = path.join(REPO, "scripts/fixtures/polaris-position-page");
const OPEN = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(path.join(DIR, f), "utf8")).chain)
  .find((c) => c?.isOpen);
const EMPTY = { ...OPEN, isOpen: false, owner: null, entireColl: 0, entireDebt: 0 };
const NONE = [404, { error: "not found" }];
const DOWN = [502, { error: "The Sepolia read failed." }];
const NO_ROW = [200, { data: [], pagination: { total: 0 } }];

async function open(answers) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport: { width: 1280, height: 900 } });
  await page.evaluate((a) => window.t.mount(a), answers);
  const said = async () => {
    await page.waitForSelector("[data-timeline-empty]", { state: "attached" });
    await page.waitForTimeout(100);
    return page.evaluate(() => ({
      words: document.querySelector("[data-timeline-empty]").textContent,
      down: document.querySelectorAll("[data-index-down]").length,
      blamed: document.body.textContent.includes("The index did not answer"),
    }));
  };
  const retry = async (next) => {
    await page.evaluate((a) => (window.t.answer(a), window.t.reads()), next);
    await page.locator("[data-timeline-empty] button").dispatchEvent("click");
    await page.waitForTimeout(100);
    return page.evaluate(() => window.t.reads());
  };
  return { ctx, said, retry };
}

test("no record in the index and a failed live read: the live read is named, and Retry reads both", opts, async () => {
  const p = await open({ timeline: NONE, positions: NO_ROW, chain: DOWN });
  assert.deepEqual(await p.said(), {
    words: "The index has no record of this CDP, and the live read did not answer. Retry",
    down: 0,
    blamed: false,
  });
  assert.deepEqual(await p.retry({ timeline: NONE, positions: NO_ROW, chain: [200, EMPTY] }), ["chain", "timeline"]);
  assert.deepEqual(await p.said(), { words: NEVER_MINTED, down: 0, blamed: false });
  await p.ctx.close();
});

test("a CDP the chain holds and the index does not yet: its history is not there yet", opts, async () => {
  const p = await open({ timeline: NONE, positions: NO_ROW, chain: [200, OPEN] });
  assert.deepEqual(await p.said(), {
    words: "The index has no history for this CDP yet. Retry",
    down: 0,
    blamed: false,
  });
  await p.ctx.close();
});

test("an index that did not answer is still named", opts, async () => {
  const p = await open({ timeline: [500, {}], positions: [500, {}], chain: DOWN });
  const said = await p.said();
  assert.equal(said.words, "The index did not answer. Retry");
  assert.equal(said.blamed, true);
  await p.ctx.close();
});
