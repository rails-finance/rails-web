// An Ethereum Compound V3 account's copy (ui-jobs 1244): the page's overview
// and what is under it, the newest events in the page's sentences, one numbered
// table, and nothing asked for at the press (export-page.mjs). That an event's
// words equal its card's is compound-v3-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { copies, grouped, longer, section, told } from "./export-page.mjs";

registerAppResolver();
const { readCompoundPageFixture } = await import("../../lib/compound/position-page-fixture.ts");

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/compound-v3-position-page");
const family = await copies("compound-v3-export.dom.tsx", "compound-v3");
const { opts, close, copyOf: copy } = family;
test.after(close);

/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut, as = name) {
  const file = path.join(DIR, `${name}.json`);
  const { wallet, market } = JSON.parse(readFileSync(file, "utf8"));
  const read = await readCompoundPageFixture(file, market, wallet);
  const md = await copy(as, {
    wallet,
    market,
    initialPosition: read.position,
    initialEvents: read.events,
    initialCutoffBlock: read.cutoffBlock,
    initialOpening: null,
    initialGrouped: null,
    fixtureChain: read.chain,
    fixturePrices: read.prices,
    ...cut?.(read),
  });
  return { md, read };
}

for (const name of ["sample", "closed"])
  test(`${name}: every event carries its sentences, under the overview`, opts, async () => {
    const { md, read } = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(told(md).length, read.events.length);
    // The overview states the position once, for this market alone.
    assert.doesNotMatch(md, /Markets held|all markets|\*\*Borrow balance:\*\* [^\n]*accrued interest\)$/m);
  });

test("an open account keeps each collateral, the verdicts and the liquidation point", opts, async () => {
  const market = section((await copyOf("sample")).md, "cUSDCv3 market");
  assert.match(market, /^- \*\*Collateral:\*\* 10 WETH \(\$25,680\.70\)$/m);
  assert.match(market, /isBorrowCollateralized true, isLiquidatable false/);
  assert.match(market, /^- \*\*Liquidation point:\*\* 55,366\.24 USD, 54\.3% reached/m);
  // The borrow balance and its rate are the overview's.
  assert.doesNotMatch(market, /Borrow balance|Borrow APR/);
});

test("a closed account's other peaks are named by the overview and listed under it", opts, async () => {
  const { md } = await copyOf("closed");
  assert.match(section(md, "Overview"), /\*\*Peak collateral:\*\* 6 WETH, Also collateral: wstETH — /);
  const peaks = section(md, "Largest balances");
  assert.match(peaks, /\*\*Peak supplied \(wstETH\):\*\* 4 wstETH/);
  assert.doesNotMatch(peaks, /WETH\):\*\* 6 WETH|20,900/);
});

test("a live read that failed: the balance is the events' and says so", opts, async () => {
  const { md } = await copyOf("sample", () => ({ fixtureChain: null }), "no-read");
  assert.match(section(md, "Overview"), /29,930\.972646 USDC; \$29,924\.99/);
  assert.match(section(md, "Overview"), /not read/);
  assert.doesNotMatch(md, /isLiquidatable (true|false)$/m);
});

test("a supply another account sent is marked where its card has not read the transaction", opts, async () => {
  assert.equal(told((await copyOf("sample")).md).filter((t) => t.includes("(some details not loaded)")).length, 1);
});

test("events inside a group are counted, numbered past and not said to be listed", opts, async () => {
  const events = (t) => longer(t.events, 30);
  const { md } = await copyOf(
    "sample",
    (t) => ({ initialEvents: events(t), initialGrouped: grouped(events(t), 5, 100) }),
    "group",
  );
  assert.match(md, /The newest 20 events carry their sentences from the page; the table lists 30 of 130\./);
  assert.match(told(md).at(-1), /^### 130 · /);
  assert.match(md, /^\| 5 \| [^\n]+\n\| 106 \| /m);
});

test("older events not counted: the copy gives no total and no first date", opts, async () => {
  const { md } = await copyOf(
    "closed",
    (t) => ({ initialEvents: longer(t.events, 30), initialCutoffBlock: 25_000_000 }),
    "cut",
  );
  assert.match(md, /Earlier events are left out here; the CSV holds every event\./);
  assert.doesNotMatch(md, /\*\*First captured activity/);
});

test("long links: the table lists fewer rows and the head counts them", opts, async () => {
  const events = (t) => longer(t.events, 120).map((e) => ({ ...e, id: `${e.id}:${"7".repeat(600)}` }));
  const { md } = await copyOf("closed", (t) => ({ initialEvents: events(t) }), "long-links");
  const listed = Number(md.match(/the table lists (\d+) of 120\./)[1]);
  assert.ok(listed < 50, `${listed} rows`);
  assert.equal(md.match(/^\| \d+ \| /gm).length, listed);
  assert.match(md, new RegExp(`last ${listed} of 120 events`));
  assert.match(md, /^\| 120 \| /m);
  assert.equal(told(md).length, 20);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("sample");
  await family.sameEvents("sample");
});
