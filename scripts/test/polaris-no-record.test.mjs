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
const ROW = {
  market: "usdp",
  stableSymbol: "USDp",
  cdpId: "999999",
  owner: "0x" + "11".repeat(20),
  ownerAtOpen: "0x" + "11".repeat(20),
  status: "open",
  liquidated: false,
  coll: 2,
  collRaw: "2000000000000000000",
  debt: 1000,
  debtRaw: "1000000000000000000000",
  peakColl: 2,
  peakDebt: 1000,
  sumAccruedInterest: 0,
  sumStableGain: 0,
  sumBcTokenGain: 0,
  firstBlock: 1,
  firstTs: 1_760_000_000,
  firstTxHash: null,
  lastBlock: 1,
  lastTs: 1_760_000_000,
  lastTxHash: null,
  eventCount: 1,
  transferCount: 0,
  liqCount: 0,
};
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
  const retry = async (next, presses = 1) => {
    await page.evaluate((a) => (window.t.answer(a), window.t.reads()), next);
    await page.evaluate((n) => {
      for (let i = 0; i < n; i++) document.querySelector("[data-timeline-empty] button").click();
    }, presses);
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

test(
  "a CDP the index lists without a history, its live read failed: two quick presses on Retry read each once",
  opts,
  async () => {
    const p = await open({ timeline: NONE, positions: [200, { data: [ROW], pagination: { total: 1 } }], chain: DOWN });
    assert.deepEqual(await p.said(), {
      words: "The index has no history for this CDP yet. Retry",
      down: 0,
      blamed: false,
    });
    const twice = await p.retry({ timeline: NONE, positions: NO_ROW, chain: DOWN }, 2);
    assert.deepEqual(twice, ["chain", "timeline"]);
    await p.ctx.close();
  },
);

test("an index that did not answer is still named", opts, async () => {
  const p = await open({ timeline: [500, {}], positions: [500, {}], chain: DOWN });
  const said = await p.said();
  assert.equal(said.words, "The index did not answer. Retry");
  assert.equal(said.blamed, true);
  await p.ctx.close();
});
