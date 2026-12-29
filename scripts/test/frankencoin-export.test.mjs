// A Frankencoin position's copy (ui-jobs 1244): the page's overview and what is
// under it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press (export-page.mjs). That an event's words equal
// its card's is frankencoin-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copies, longer, section, told } from "./export-page.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/frankencoin-position-page");
const family = await copies("frankencoin-export.dom.tsx", "frankencoin");
const { opts, close, copyOf: copy } = family;
test.after(close);

/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut, as = name) {
  const { timeline, ...read } = JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
  const saved = { ...read, events: timeline.events };
  return copy(as, { ...saved, ...cut?.(saved) });
}

for (const name of ["sample", "expired", "closed", "minted-again"])
  test(`${name}: every event carries its sentences, under the overview`, opts, async () => {
    const md = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(told(md).length, md.match(/^\| \d+ \| /gm).length);
  });

test("an open position keeps what its live read adds to the overview", opts, async () => {
  const md = await copyOf("sample");
  const beside = section(md, "Live chain state (at block 26671744)");
  assert.match(beside, /fixed 2% risk premium[^]*6,600 ZCHF[^]*36,000 ZCHF[^]*3 WETH of the collateral is in a live/);
  assert.doesNotMatch(md, /^## Position now|^- \*\*Challenges:\*\* 3 —|\*\*Expiration:|Show the challenges/m);
  assert.match(await copyOf("expired"), /\*\*Expiration:\*\* 2026-12-18 12:00 UTC — EXPIRED/);
});

test("the table lists the events in the page's order, under its numbers", opts, async () => {
  for (const name of ["sample", "closed"]) {
    const numbers = [...(await copyOf(name)).matchAll(/^\| (\d+) \| /gm)].map(([, n]) => Number(n));
    assert.deepEqual(
      numbers,
      [...numbers.keys()].map((i) => i + 1),
    );
  }
});

test("a sale's row names the collateral sold and what was paid or cleared", opts, async () => {
  const md = await copyOf("closed");
  assert.match(md, /\[Challenge Succeeded: 18 WETH sold for 34,200 ZCHF\]/);
  assert.match(md, /\[Auction Settlement: 18 WETH taken, 30,600 ZCHF of debt cleared\]/);
  assert.doesNotMatch(md, /^## (Largest|Live chain)/m);
  assert.equal(md.match(/Peak debt/g).length, 1);
});

test("an event whose receipt is not read is marked, and an amount from it is left out", opts, async () => {
  const md = await copyOf("sample", () => ({ reads: {} }), "no-read");
  const minted = told(md).filter((e) => /· Borrowed\b/.test(e));
  assert.ok(minted.length > 0);
  for (const e of minted) assert.match(e, /\(some details not loaded\)$/m);
  assert.doesNotMatch(md, /The wallet received/);
});

test("a live read that failed: no figure is of a block", opts, async () => {
  assert.doesNotMatch(await copyOf("sample", () => ({ chain: null }), "no-chain"), /at block 26671744/);
});

test("a long history the page holds the newest part of keeps its numbers", opts, async () => {
  const cutoffBlock = 25_000_000;
  const md = await copyOf(
    "sample",
    ({ events }) => ({
      events: longer(events, 70),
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

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("sample");
  await family.sameEvents("sample");
});
