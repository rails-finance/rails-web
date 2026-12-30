// A Polaris position's copy (ui-jobs 1244): the page's overview and what is
// under it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press (export-page.mjs). That an event's words equal
// its card's is polaris-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { copies, longer, section, told } from "./export-page.mjs";

registerAppResolver();
const { POLARIS_2026_08 } = await import("../../lib/polaris/deployments.ts");
const { polarisFilterKey } = await import("../../lib/polaris/row-kinds.ts");
const { polarisSummaryFromEvents } = await import("../../lib/polaris/summary-from-events.ts");
const { buildPolarisTimeline } = await import("../../lib/sources/api/polaris-timeline.ts");

const family = await copies("polaris-export.dom.tsx", "polaris");
const { opts, copyOf: copy, close } = family;
test.after(close);

const DIR = new URL("../fixtures/polaris-position-page/", import.meta.url);
/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut, saveAs = name) {
  const f = JSON.parse(readFileSync(new URL(`${name}.json`, DIR), "utf8"));
  const { events } = buildPolarisTimeline(POLARIS_2026_08, f.rows, f.market, f.id, f.totalEvents);
  const summary = polarisSummaryFromEvents(f.market, f.id, events);
  const seed = {
    ...{ market: f.market, cdpId: f.id, initialEvents: events, fixtureChain: f.chain, fixtureNow: f.now },
    initialSummary: summary && { ...summary, owner: summary.owner || summary.ownerAtOpen },
  };
  return { md: await copy(saveAs, { ...seed, ...cut?.(seed) }), held: events.length };
}

for (const name of ["sample", "gold", "settled", "repaid", "liquidated", "owed", "defensive"])
  test(`${name}: the newest 20 events carry their sentences, and the table lists every event`, opts, async () => {
    const { md, held } = await copyOf(name);
    assert.equal(told(md).length, Math.min(20, held));
    assert.match(md, /carr(y|ies) (its|their) sentences from the page/);
    assert.match(md, new RegExp(`^## Activity timeline \\(${held} events, oldest first\\)`, "m"));
    assert.match(md, /^\| 1 \| /m);
    assert.match(md, new RegExp(`^\\| ${held} \\| `, "m"));
  });

test("the PSM outcome is said once, in the page's words", opts, async () => {
  const { md } = await copyOf("sample");
  assert.equal(md.split("the market’s trades changed this position’s equity by").length, 2);
  assert.doesNotMatch(md, /The net PSM shares, valued at the feed/);
});

test("what peg defence is stands once in the copy, over the swaps", opts, async () => {
  const { md } = await copyOf("sample");
  const says = section(md, "Market notes").split("Peg defence keeps USDp near $1. Anyone can swap pETH for new USDp");
  assert.equal(says.length, 2);
  assert.match(says[1], /swaps? at the peg stability module \(PSM\) moved the market/);
});

test("the rate's sentence and the kinds of event name peg defence, never PSM", opts, async () => {
  const { md } = await copyOf("sample");
  const rates = md.match(/the market re-set the primary rate[^.]*\./g) ?? [];
  assert.ok(rates.length > 0);
  for (const said of rates)
    assert.match(
      said,
      /rate (once (since|in between), at a|[\d,]+ times (since|in between), once per) swap in its peg defence\.$/,
    );
  assert.doesNotMatch(md, /\b1 times\b/);
  const share = { eventType: "adjust", collChange: "1", debtChange: "1", mintRedeemCollGain: "1" };
  assert.equal(polarisFilterKey(share), "Deposit, Borrow, Peg defence");
});

test("the gaps with swaps are counted as gaps, one to each event that wrote a share", opts, async () => {
  let shares = 0;
  const { md } = await copyOf("gold", ({ initialEvents }) => {
    const wrote = ({ mintRedeemCollGain: coll, mintRedeemDebtGain: debt }) => Number(coll ?? 0) || Number(debt ?? 0);
    shares = initialEvents.filter((e) => wrote(e.context.data)).length;
  });
  assert.ok(shares > 1);
  assert.match(md, new RegExp(`^- \\*\\*Gaps with PSM swaps:\\*\\* ${shares} `, "m"));
});

test("the live section keeps what the overview does not state", opts, async () => {
  const { md } = await copyOf("sample");
  const live = section(md, "Live chain state");
  assert.match(live, /^- \*\*Market mode:\*\* normal/m);
  assert.match(live, /bonding curve 2\.8614 ETH per pETH/);
  assert.doesNotMatch(live, /Interest rate in force|not recorded yet|Equity at the feed/i);
  assert.doesNotMatch(md, /^## (Position now|Since its|Against holding)/m);
});

test("a liquidator's compensation that was not read says so, and never 0", opts, async () => {
  const cut = ({ initialEvents }) => ({
    initialEvents: initialEvents.map((e) => {
      const { collateralComp: _, ...data } = e.context.data;
      return data.eventType === "liquidate" ? { ...e, context: { ...e.context, data } } : e;
    }),
  });
  const { md } = await copyOf("liquidated", cut, "no-comp");
  assert.match(md, /liquidator's collateral compensation \(not read\)/);
  // The pool's share is worked out from it (ui-jobs 1299).
  const liq = section(md, "Liquidation");
  assert.match(liq, /^- \*\*Collateral to the Earn Pool:\*\* not read — /m);
  assert.match(liq, /^- \*\*That leg valued at the block:\*\* not read$/m);
  assert.match(liq, /^- \*\*Premium:\*\* not read — /m);
  assert.match(liq, /^- \*\*Collateral ratio at liquidation:\*\* \d/m);
});

test("a liquidation's row names the pETH taken and the debt cleared", opts, async () => {
  const { md } = await copyOf("liquidated");
  assert.match(md, /^\| 11 \| [^\n]*\| 0 \(156\.790148 pETH taken\) \| 0 \(1,031,837\.033551 USDp cleared\) \|/m);
});

test("a live read that failed: its figures read not read, never 0", opts, async () => {
  const { md } = await copyOf("unread");
  assert.match(section(md, "Overview"), /^- \*\*Collateral ratio:\*\* not read/m);
  assert.equal(section(md, "Live chain state"), "");
});

test("a long history: 20 events told, the newest rows listed, under the timeline's numbers", opts, async () => {
  const { md } = await copyOf("repaid", (s) => ({ initialEvents: longer(s.initialEvents, 120) }), "long");
  assert.equal(told(md).length, 20);
  assert.match(told(md)[0], /^### 101 · /);
  assert.match(md, /the table lists \d+ of 120\./);
  assert.match(md, /^\| 120 \| /m);
  assert.doesNotMatch(md, /^\| 70 \| /m);
  assert.match(section(md, "Activity"), /\*\*Events:\*\* 120/);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("settled");
  await family.sameEvents("settled");
});
