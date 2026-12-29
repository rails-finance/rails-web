// A LlamaLend position's copy (ui-jobs 1244): the page's overview and what is
// under it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press (export-page.mjs). That an event's words equal
// its card's is llamalend-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { copies, longer, section, told } from "./export-page.mjs";

registerAppResolver();
const { readLlamalendPageFixture } = await import("../../lib/llamalend/position-page-fixture.ts");

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/llamalend-position-page");
const family = await copies("llamalend-export.dom.tsx", "llamalend");
const { opts, close, copyOf: copy } = family;
test.after(close);

/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut, as = name) {
  const file = path.join(DIR, `${name}.json`);
  const { controller, user } = JSON.parse(readFileSync(file, "utf8"));
  const read = await readLlamalendPageFixture(file, controller, user);
  const md = await copy(as, {
    ...{ controller, user, initialPosition: read.position, initialEvents: read.events },
    ...{ initialCutoffBlock: read.cutoffBlock, initialOpening: null, fixtureChain: read.chain },
    fixtureReads: read.reads,
    ...cut?.(read),
  });
  return { md, read };
}

for (const name of ["sample", "closed", "unpriced", "loan-not-listed"])
  test(`${name}: every event carries its sentences, under the overview`, opts, async () => {
    const { md, read } = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(told(md).length, read.events.length);
  });

test("an open loan keeps the price and the bands' terms, which the overview does not state", opts, async () => {
  const { md } = await copyOf("sample");
  const risk = section(md, "Live risk");
  assert.match(risk, /^- \*\*Oracle price \(AMM\.price_oracle\):\*\* 2,400 crvUSD/m);
  assert.match(risk, /ticks 19…38, A = 100/);
  // The overview states these.
  assert.doesNotMatch(md, /^## Current state|Controller\.health\(user|soft-liq onset|Hard liquidations:/m);
});

test("collateral part converted reads as one phrase", opts, async () => {
  const { md } = await copyOf("loan-not-listed");
  assert.match(md, /^- \*\*Collateral:\*\* 17\.5 WETH, and 10,600 crvUSD converted;/m);
});

test("a liquidation's row names the debt cleared, the collateral and what the AMM had converted", opts, async () => {
  const { md } = await copyOf("sample");
  assert.match(md, /^\| 2 \| [^\n]*\| -3\.9 WETH, and 13,000 converted crvUSD taken \| -20,210\.4 crvUSD cleared \|/m);
});

test("an event whose card has not read its block is marked", opts, async () => {
  const { md, read } = await copyOf("sample");
  assert.equal(told(md).filter((t) => t.includes("(some details not loaded)")).length, read.events.length);
});

test("a live read that failed: its figures read not read, never 0", opts, async () => {
  const { md } = await copyOf("sample", () => ({ fixtureChain: null }), "no-read");
  assert.match(section(md, "Overview"), /^- \*\*Health:\*\* not read/m);
  assert.equal(section(md, "Live risk"), "");
});

test("a long history: 20 events told and 50 listed, under the timeline's numbers", opts, async () => {
  const { md } = await copyOf("closed", (r) => ({ initialEvents: longer(r.events, 120) }), "long");
  assert.equal(told(md).length, 20);
  assert.match(told(md)[0], /^### 101 · /);
  assert.match(md, /The newest 20 events carry their sentences from the page; the table lists 50 of 120\./);
  assert.match(md, /^\| 71 \| /m);
  assert.doesNotMatch(md, /^\| 70 \| /m);
});

test("older events not counted: the copy gives no total and no first date", opts, async () => {
  const cut = (r) => ({ initialEvents: longer(r.events, 30), initialCutoffBlock: 25_000_000 });
  const { md } = await copyOf("closed", cut, "cut");
  assert.match(md, /Earlier events are left out here/);
  assert.doesNotMatch(md, /\*\*First captured activity/);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("sample");
  await family.sameEvents("sample");
});
