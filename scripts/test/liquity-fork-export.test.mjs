// An Ebisu or Asymmetry Trove's copy (ui-jobs 1244): the page's overview and
// what is under it, the newest events in the page's sentences, one numbered
// table, and nothing asked for at the press (export-page.mjs). That an event's
// words equal its card's is liquity-fork-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { copies, grouped, longer, section, told } from "./export-page.mjs";

const family = await copies("liquity-fork-export.dom.tsx", "liquity-fork");
const { opts, copyOf: copy, close } = family;
test.after(close);

const DIR = new URL("../fixtures/liquity-fork-trove-page/", import.meta.url);
/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut, saveAs = name) {
  const f = JSON.parse(readFileSync(new URL(`${name}.json`, DIR), "utf8"));
  const md = await copy(saveAs, {
    ...{ fork: name.split("-")[0], collateralType: f.collateralType, troveId: f.troveId },
    ...{ initialTrove: f.trove, initialEvents: f.events, initialChain: f.chain },
    ...{ initialCutoffBlock: null, initialOpening: null, initialGrouped: null },
    ...cut?.(f),
  });
  return { md, f };
}

for (const name of ["ebisu-sample", "asymmetry-sample", "asymmetry-delegate"])
  test(`${name}: every event carries its sentences, under the overview`, opts, async () => {
    const { md, f } = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(told(md).length, f.events.length);
  });

test("an open Trove keeps what the overview does not state, and repeats none of what it does", opts, async () => {
  const { md } = await copyOf("asymmetry-sample");
  const live = section(md, "Live read");
  assert.match(live, /^- \*\*tBTC price:\*\* \$83,462\.75/m);
  assert.match(live, /^- \*\*Within the debt:\*\* \*\*3\.627215 USDaf\*\* is interest accrued/m);
  assert.match(live, /^- \*\*Branch:\*\* Total Collateral Ratio \(TCR\) 210%/m);
  assert.doesNotMatch(live, /Liquidat(es|ion price)|in front|\*\*LTV:|Interest rate:/);
  assert.doesNotMatch(md, /^## Current state/m);
});

test("each headline amount names its token, with every digit", opts, async () => {
  const { md } = await copyOf("ebisu-sample");
  assert.match(md, /^- \*\*Collateral:\*\* 2\.1212\d+ weETH/m);
  assert.match(md, /^- \*\*Debt:\*\* 2,105\.109060270920327249 ebUSD/m);
  const closed = (await copyOf("ebisu-closed")).md;
  assert.match(closed, /^- \*\*Peak collateral:\*\* [\d.,]+ weETH/m);
  assert.match(closed, /^- \*\*Peak debt:\*\* [\d.,]+ ebUSD/m);
});

test("a debt taken on from liquidated neighbours is named, inside the total", opts, async () => {
  const more = { redistDebtGain: 120.5, redistCollGain: 0.004 };
  const { md } = await copyOf("asymmetry-sample", (f) => ({ initialChain: { ...f.chain, ...more } }), "redist");
  assert.match(
    section(md, "Live read"),
    /^- \*\*Included from liquidated neighbours:\*\* 0\.004 tBTC \/ 120\.5 USDaf, pending/m,
  );
});

test("a closed Trove: the newest 20 of its 33 events told, all of them listed", opts, async () => {
  const { md } = await copyOf("ebisu-closed");
  assert.equal(told(md).length, 20);
  assert.match(told(md)[0], /^### 14 · /);
  assert.match(md, /The newest 20 events carry their sentences from the page/);
  assert.match(md, /^\| 1 \| /m);
  assert.match(md, /^\| 33 \| /m);
  assert.equal(section(md, "Live read"), "");
});

/** The Trove liquidated at its last event, `surplus` of its collateral left for the owner. */
const liquidated = (surplus) => (f) => {
  const last = f.events.at(-1);
  const legs = {
    ...{ debtOffsetBySP: "2100", debtRedistributed: "0", collSentToSP: "0.09", collRedistributed: "0" },
    ...{ collSurplus: surplus, collGasCompensation: "0.0005" },
  };
  const data = {
    ...last.context.data,
    ...{ eventType: "liquidate", collBefore: "0.106", debtBefore: "2100", collAfter: "0", debtAfter: "0" },
    ...{ collDelta: "-0.106", debtDelta: "-2100", liquidation: legs, redemption: undefined, operation: undefined },
  };
  const event = { ...last, context: { ...last.context, data } };
  const status = {
    status: "liquidated",
    collateral: 0,
    debt: 0,
    liquidationCount: 1,
    collateralRaw: "0",
    debtRaw: "0",
  };
  return {
    initialTrove: { ...f.trove, ...status, owner: null, lastOwner: last.wallet },
    initialEvents: [...f.events.slice(0, -1), { ...event, actionType: "liquidate", actionLabel: "Liquidated" }],
    initialChain: null,
  };
};

test("a liquidation's row names the collateral taken and the debt cleared", opts, async () => {
  const { md } = await copyOf("asymmetry-sample", liquidated("0"), "liquidated");
  assert.match(md, /^\| 13 \| [^\n]*\| −0\.106 tBTC taken \| −2,100 cleared \| 0 \|/m);
});

test("a claim of the surplus is an event of its own, after the liquidation that left it", opts, async () => {
  const claimed = { block: 23_900_000, txHash: `0x${"ab".repeat(32)}`, timestamp: 1_764_300_000, logIndex: 3 };
  const surplus = {
    ...{ blockNumber: 23_950_000, pool: `0x${"cc".repeat(20)}`, surplusRaw: "15500000000000000", decimals: 18 },
    ...{ balanceRaw: "0", claimableRaw: "0", claimed: { ...claimed, paidRaw: "15500000000000000" } },
  };
  const { md } = await copyOf("asymmetry-sample", (f) => ({ ...liquidated("0.0155")(f), surplus }), "claimed");
  assert.match(
    md,
    /^\| 13 \| [^\n]*\| −0\.106 tBTC left the Trove, 0\.0155 of it the owner's to claim \| −2,100 cleared \|/m,
  );
  assert.equal(told(md).length, 14);
  assert.match(told(md).at(-1), /^### 14 · 2025-11-28 [^\n]*laim/);
  assert.match(md, /^\| 14 \| 2025-11-28 [^\n]*\| — \| — \| — \|/m);
  assert.match(section(md, "Lifetime"), /\*\*Events:\*\* 14/);
});

test("a dormant Trove says it is redeemed first", opts, async () => {
  const { md } = await copyOf("asymmetry-dormant");
  assert.match(section(md, "Overview"), /Redeemed first/);
});

test("a live read that failed: no live figure is given", opts, async () => {
  const { md } = await copyOf("asymmetry-sample", () => ({ initialChain: null }), "no-read");
  assert.equal(section(md, "Live read"), "");
});

test("a long history: 20 events told and 50 listed, under the timeline's numbers", opts, async () => {
  const { md } = await copyOf("asymmetry-dormant", (f) => ({ initialEvents: longer(f.events, 120) }), "long");
  assert.equal(told(md).length, 20);
  assert.match(told(md)[0], /^### 101 · /);
  assert.match(md, /the table lists \d+ of 120\./);
  assert.match(md, /^\| 120 \| /m);
  assert.doesNotMatch(md, /^\| 70 \| /m);
});

test("a grouped history keeps the page's numbers past its groups", opts, async () => {
  const { md } = await copyOf("ebisu-sample", (f) => ({ initialGrouped: grouped(f.events, 3, 400) }), "grouped");
  assert.match(told(md).at(-1), /^### 413 · /);
  assert.match(md, /^\| 413 \| /m);
  assert.match(md, /413/);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("asymmetry-sample");
  await family.sameEvents("asymmetry-sample");
});
