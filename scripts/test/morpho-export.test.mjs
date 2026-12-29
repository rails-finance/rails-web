// An Ethereum Morpho position's copy (ui-jobs 1244): the page's overview and
// what is under it, the newest events in the page's sentences, one numbered
// table, and nothing asked for at the press (export-page.mjs). That an event's
// words equal its card's is morpho-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copies, grouped, longer, section, told } from "./export-page.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/morpho-position-page");
const family = await copies("morpho-export.dom.tsx", "morpho");
const { opts, close, copyOf: copy } = family;
test.after(close);

/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut, as = name) {
  const read = JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
  const { positionId, position, timeline, chain, prices } = read;
  const md = await copy(as, {
    ...{ positionId, initialPosition: position, initialEvents: timeline.events },
    ...{ initialCutoffBlock: null, initialOpening: null, initialGrouped: null },
    ...{ fixture: { chain, prices: prices ?? [] }, marketOracle: null },
    ...cut?.(read),
  });
  return { md, read };
}

for (const name of ["sample", "repaid", "closed"])
  test(`${name}: every event carries its sentences, under the overview`, opts, async () => {
    const { md, read } = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(told(md).length, read.timeline.events.length);
  });

test("an open position keeps what the overview lacks: the debt's parts, the oracle and the market", opts, async () => {
  const { md } = await copyOf("sample");
  const beside = section(md, "Balances and market");
  assert.match(beside, /^- \*\*Debt, by part:\*\* borrowed principal 14,500 USDC, accrued 486\.065655 USDC/m);
  assert.match(beside, /^- \*\*Oracle price:\*\* 1 wstETH = 3,352\.6 USDC/m);
  assert.match(beside, /^- \*\*Market rates \(at block 26685460\):\*\* utilization 90%, fee 0%$/m);
  assert.doesNotMatch(md, /^## Headlines|^- \*\*(Loan-to-value|Liquidation Incentive Factor):/m);
  assert.match(md, /^- \*\*If the position is liquidated:\*\* The market's Liquidation Incentive Factor is 1\.0438/m);
  assert.doesNotMatch(md, /Learn more/);
});

test("a liquidation's row names both sides", opts, async () => {
  const { md } = await copyOf("sample");
  assert.match(md, /\| wstETH \/ USDC \| 4\.292376 seized \/ 10,000 repaid \|/);
});

test("an event whose market read is not in is marked", opts, async () => {
  const { md } = await copyOf("sample");
  assert.equal(told(md).filter((t) => t.includes("(some details not loaded)")).length, 8);
});

test("a closed position's peaks are the overview's, said once", opts, async () => {
  const { md } = await copyOf("closed");
  assert.match(section(md, "Overview"), /\*\*Peak debt:\*\* 37,009\.403895 USDC/);
  assert.doesNotMatch(md, /^## Largest balances|Bad debt realized/m);
});

test("a live read that failed: the overview says so, and no market figure is given", opts, async () => {
  const { md } = await copyOf("sample", (r) => ({ fixture: { chain: null, prices: r.prices } }), "no-read");
  assert.match(section(md, "Overview"), /not read/);
  assert.doesNotMatch(md, /Market rates|Oracle price|_isHealthy replica:/);
});

test("events inside a group are counted, numbered past and not said to be listed", opts, async () => {
  const events = (r) => longer(r.timeline.events, 30);
  const { md } = await copyOf(
    "sample",
    (r) => ({ initialEvents: events(r), initialGrouped: grouped(events(r), 5, 100) }),
    "group",
  );
  assert.match(md, /The newest 20 events carry their sentences from the page; the table lists 30 of 130\./);
  assert.match(told(md).at(-1), /^### 130 · /);
  assert.match(md, /^\| 5 \| [^\n]+\n\| 106 \| /m);
});

test("a long history: 20 events told, as many listed as fit, under the timeline's numbers", opts, async () => {
  const { md } = await copyOf("sample", (r) => ({ initialEvents: longer(r.timeline.events, 120) }), "long");
  assert.equal(told(md).length, 20);
  assert.match(told(md)[0], /^### 101 · /);
  const listed = Number(md.match(/the table lists (\d+) of 120\./)[1]);
  assert.equal(md.match(/^\| \d+ \| /gm).length, listed);
  assert.match(md, /^\| 120 \| /m);
});

test("older events not counted: the copy gives no total and no first date", opts, async () => {
  const { md } = await copyOf(
    "closed",
    (r) => ({ initialEvents: longer(r.timeline.events, 30), initialCutoffBlock: 25_000_000 }),
    "cut",
  );
  assert.match(md, /Earlier events are left out here; the CSV holds every event\./);
  assert.doesNotMatch(md, /\*\*First captured activity/);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("sample");
  await family.sameEvents("sample");
});
