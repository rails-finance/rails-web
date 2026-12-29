// A Lido Lend position's copy (ui-jobs 1244): the page's overview and what is
// under it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press (export-page.mjs). That an event's words equal
// its card's is lido-lend-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copies, section, told } from "./export-page.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/lido-lend-position-page");
const family = await copies("lido-lend-export.dom.tsx", "lido-lend");
const { opts, close, copyOf: copy } = family;
test.after(close);

/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut, as = name) {
  const read = JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
  return copy(as, { ...read, ...cut?.(read) });
}

for (const name of ["sample", "closed", "repaid", "vault", "unpriced"])
  test(`${name}: every event carries its sentences, under the overview`, opts, async () => {
    const md = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(told(md).length, md.match(/^\| \d+ \| /gm).length);
  });

test("an open position keeps the oracle, the split, the capacity and the queue under its overview", opts, async () => {
  const beside = section(await copyOf("sample"), "Balances and market");
  assert.match(beside, /^- \*\*Collateral split [^\n]*active 95\.9, activating 20, dust 0 wstETH; /m);
  assert.match(beside, /room to borrow 9\.977579 WETH/);
  assert.match(beside, /next in the settlement queue/);
  // The overview states these.
  assert.doesNotMatch(beside, /Borrow APY|\*\*(Collateral|Debt|LTV|Liquidation price)\b[^:]*:\*\* (1|7|9)/);
});

test("a settlement's and a liquidation's row name both sides", opts, async () => {
  const md = await copyOf("closed");
  assert.match(md, /\| 2 wstETH taken \/ 2\.439 WETH cancelled \|/);
  assert.match(md, /\| 13 wstETH seized \/ 15\.361 WETH repaid \|/);
  assert.doesNotMatch(md, /^## (Headlines|Balances)/m);
});

test("shares sent with no value stated are no zero", opts, async () => {
  assert.doesNotMatch(await copyOf("vault"), /\| 0 WETH \|/);
});

test("a live read that failed: the figures are the events', and no market figure is given", opts, async () => {
  const md = await copyOf("sample", () => ({ head: null }), "no-read");
  assert.match(section(md, "Overview"), /not read/);
  assert.doesNotMatch(md, /at block|Oracle price/);
});

test("a page holding part of the history: the head says which, and that the CSV holds no more", opts, async () => {
  const part = (cut) => (r) => ({
    timeline: { ...r.timeline, truncated: true, cut, selfTransfersOnce: true, totalActions: 900 },
  });
  const older = await copyOf("closed", part("older"), "older-out");
  assert.match(older, /Every event listed carries its sentences from the page; the table lists 8 of 900\. The rest /);
  assert.match(told(older).at(-1), /^### 900 · /);
  assert.match(older, /^## Recent activity \(last 8 of 900 events, oldest first\)$/m);
  const newer = await copyOf("closed", part("newer"), "newer-out");
  assert.match(told(newer)[0], /^### 1 · /);
  assert.match(newer, /^## Activity \(8 of 900 events, oldest first; later events are not listed\)$/m);
  for (const md of [older, newer]) assert.doesNotMatch(md, /the CSV holds every event/);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("sample");
  await family.sameEvents("sample");
});
