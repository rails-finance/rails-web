// A Maker vault's copy (ui-jobs 1244): the page's overview and what is under
// it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press (export-page.mjs). That an event's words equal
// its card's is makerdao-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copies, longer, section, told, sameEvent } from "./export-page.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/makerdao-position-page");
const { opts, close, copyOf: copy, eventCopyOf } = await copies("makerdao-export.dom.tsx", "makerdao");
test.after(close);

/** What a fixture's page is served. `cut` changes it. */
function served(name, cut) {
  const read = JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
  const saved = { ...read, events: read.timeline.events, timeline: undefined };
  return { ...saved, ...cut?.(saved) };
}
/** The copy of a fixture's page. */
const copyOf = (name, cut, as = name) => copy(as, served(name, cut));

for (const name of ["sample", "unpriced", "lockstake", "liquidated", "waiting", "reopened", "seized-twice"])
  test(`${name}: every event carries its sentences, under the overview`, opts, async () => {
    const md = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(told(md).length, md.match(/^\| \d+ \| /gm).length);
  });

test(
  "an open vault keeps the art, the principal, the oracle's price and the minimum debt under its overview",
  opts,
  async () => {
    const md = await copyOf("sample");
    assert.match(section(md, "Overview"), /Room to borrow:\*\* 50,\d{3}[\d.]* DAI/);
    const beside = section(md, "Vault and collateral type");
    assert.match(beside, /\(at block 26678800\)/);
    assert.match(beside, /art\):\*\* 44,279\.039808/);
    assert.match(beside, /58,000 DAI, what was drawn less what was repaid/);
    assert.match(beside, /\$2,415\.76 \/ ETH/);
    assert.match(beside, /7,500 DAI/);
    // The overview states these.
    assert.doesNotMatch(beside, /\*\*(Collateral|Debt|Stability fee|Liquidation price|Minimum collateral ratio)/);
  },
);

test("a vault used again: its last life's peaks in the overview, the whole history's beside it", opts, async () => {
  const md = await copyOf("reopened");
  assert.match(section(md, "Overview"), /Peak collateral:\*\* 60 ETH/);
  assert.match(section(md, "Largest balances over the whole history"), /100 ETH[^]*121,938\.9/);
  assert.doesNotMatch(await copyOf("waiting"), /^## (Headlines|Largest)/m);
});

test("a liquidation's row names what was seized and what was cleared", opts, async () => {
  assert.match(await copyOf("sample"), /\| -90 seized \| -104,334\.234093 cleared \|/);
});

test("an event whose read is out is marked, and says nothing of the price", opts, async () => {
  const md = await copyOf("sample", ({ reads }) => ({ reads: { ...reads, ilkAt: {}, auctions: [] } }), "no-read");
  const last = told(md).at(-1);
  assert.match(last, /\(some details not loaded\)$/m);
  assert.doesNotMatch(last, /would need to fall/);
});

test("a live read that failed: no figure of the vault's is of a block", opts, async () => {
  const md = await copyOf("sample", () => ({ chain: null }), "no-chain");
  assert.doesNotMatch(md, /at block 26678800|Minimum vault debt/);
});

test("a long history the page holds the newest part of keeps its numbers", opts, async () => {
  const cutoffBlock = 25_000_000;
  const md = await copyOf(
    "sample",
    ({ events }) => ({
      events: longer(events, 70).map((e) => ({ ...e, id: `frob:${e.txHash}:1` })),
      cutoffBlock,
      opening: {
        ...{ totalEvents: 1130, firstTimestamp: 1_700_000_000, lastTimestamp: 1_786_000_000, cutoffBlock },
        ...{
          firstBlock: 1,
          lastBlock: 2,
          byAction: [],
          byDay: [],
          byAsset: null,
          actors: null,
          flows: null,
          omitted: [],
        },
      },
    }),
    "long",
  );
  assert.match(md, /The newest 20 events carry their sentences from the page; the table lists 50 of 1,200\./);
  assert.match(told(md).at(-1), /^### 1,200 · /);
});

/** The copy of the fixture's `at`th event. */
const event = (at, name = "sample", cut, as = `${name}-${at}`) => {
  const saved = served(name, cut);
  return eventCopyOf(as, saved, saved.events.at(at).id);
};

test("one event's copy: the words the page's copy gives it, its figures and its Learn more", opts, async () => {
  const page = told(await copyOf("sample"));
  for (const at of [1, 2, 5]) sameEvent((await event(at)).md, page[at]);
});

test("one event's balances keep every digit", opts, async () => {
  const debt = section((await event(5)).md, "Figures").split("### Debt")[1];
  assert.match(debt, /\*\*Before this event:\*\* 104,334\.\d{6,} DAI/);
});

test("one event whose read failed names it", opts, async () => {
  const { md } = await event(
    -1,
    "sample",
    ({ reads }) => ({ reads: { ...reads, ilkAt: {}, auctions: [] } }),
    "no-read",
  );
  assert.match(md, /The read of ETH-A's price, minimum ratio and minimum debt at this block failed/);
});
