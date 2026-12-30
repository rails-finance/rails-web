// A Liquity V1 Trove's copy (ui-jobs 1244): the page's overview and what is
// under it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press (export-page.mjs). That an event's words equal
// its card's is liquity-v1-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copies, longer, section, told } from "./export-page.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/liquity-v1-trove-page");
const family = await copies("liquity-v1-export.dom.tsx", "liquity-v1");
const { opts, close, copyOf: copy } = family;
test.after(close);

/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut, as = name) {
  const saved = JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
  return copy(as, { ...saved, ...cut?.(saved) });
}

for (const name of ["sample", "closed", "liquidated"])
  test(`${name}: every event carries its sentences, under the overview`, opts, async () => {
    const md = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(told(md).length, md.match(/^\| \d+ \| /gm).length);
  });

test("an open Trove keeps the price, the system and the fees under its overview", opts, async () => {
  const md = await copyOf("sample");
  const beside = section(md, "Live read (at block 26125428)");
  assert.match(beside, /\$2,685\.17[^]*TCR 340%, normal mode, 420 open Troves[^]*borrowing 0\.5% \(one-time\)/);
  assert.doesNotMatch(md, /^## Headlines|Redemptions against it/m);
});

test("a life that ended: its peaks and its outcome once, and the claim of what was left", opts, async () => {
  const md = await copyOf("closed");
  assert.doesNotMatch(md, /^## (Outcome|Peak balances|Live read)|figures below are/m);
  assert.match(told(md).at(-1), /^### 4 · .* · Claimed collateral\n\n- 1\.9197 ETH claimed by the owner/);
  assert.match(md, /^\| 4 \| .*\[Claim collateral: 1\.919718 ETH\]/m);
  assert.match(md, /^## Activity timeline \(4 events,/m);
});

test("an earlier life's copy names that life's page and its events alone", opts, async () => {
  const md = await copyOf("closed", () => ({ epoch: "8" }), "life-8");
  assert.match(md, /this Rails page\]\(\S+\?epoch=8\)/);
  assert.match(md, /\*\*Trove life \(epoch\):\*\* 8 /);
});

test(
  "a liquidation's row names what was seized, what was set aside for the owner and what was cleared",
  opts,
  async () => {
    const md = await copyOf("liquidated");
    assert.match(md, /\| -55\.652807 seized, -4\.347193 set aside for the owner \| -100,000 cleared \|/);
    const unread = await copyOf("liquidated", ({ reads }) => ({ reads: { ...reads, surplus: {} } }), "no-surplus");
    assert.match(
      unread,
      /\| -60 left the Trove; how much was set aside for the owner was not read \| -100,000 cleared \|/,
    );
    assert.match(md, /ETH[^\n]* is left over; the wallet that held the Trove can claim it/);
    assert.match(unread, /ETH was left over for the owner; the page has not read whether it was claimed\./);
  },
);

test("a liquidated Trove's overview says when its owner claimed the ETH left over", opts, async () => {
  const md = await copyOf(
    "liquidated",
    ({ reads }) => {
      const [[tx, read]] = Object.entries(reads.surplus);
      const claimed = { block: 12_600_000, txHash: `0x${"c".repeat(64)}`, timestamp: 1_623_300_000 };
      const surplus = {
        [tx]: { ...read, balanceRaw: "0", claimableRaw: "0", claimed: { ...claimed, paidRaw: read.surplusRaw } },
      };
      return { reads: { ...reads, surplus } };
    },
    "surplus-claimed",
  );
  assert.match(
    md,
    /The owner [^\n]*LUSD[^\n]*\. 4\.3472[^\n]* ETH was left over, and the owner claimed it on 10 Jun 2021\./,
  );
  assert.doesNotMatch(md, /has not read|is left over/);
});

test(
  "past the line, the copy says who can liquidate and for what, which the page keeps behind Learn more",
  opts,
  async () => {
    const md = await copyOf("sample", ({ chain }) => ({ chain: { ...chain, icr: 1.05 } }), "past-line");
    assert.match(md, /^The Trove can be liquidated now\.$/m);
    assert.match(
      md,
      /^- \*\*Past the liquidation line:\*\* Anyone can liquidate the Trove now: .* Liquity V1 has no pause\. Where the debt and the ETH go: /m,
    );
    assert.doesNotMatch(md, /Learn more/);
  },
);

test("a live read that failed: no figure is of a block", opts, async () => {
  assert.doesNotMatch(await copyOf("sample", () => ({ chain: null }), "no-chain"), /at block 26125428|open Troves/);
});

test("an event whose receipt is not read is marked", opts, async () => {
  const md = await copyOf("liquidated", ({ reads }) => ({ reads: { ...reads, events: {} } }), "no-receipt");
  for (const event of told(md)) assert.match(event, /\(some details not loaded\)$/m);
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
