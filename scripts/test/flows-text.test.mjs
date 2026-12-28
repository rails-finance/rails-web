// The text under a lending position's summary (components/shared/flows-text.tsx):
// every line a family's bars can hold has words, in the right list, and the
// sentence says each amount once. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import "tsx";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement as h, Fragment } from "react";
import "../verify/lib/server-only-hook.mjs";

const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};

const get = async (p) => {
  const m = await import(`../../${p}`);
  return { ...(m.default ?? {}), ...m };
};
const { ChartPriceBullets, CTOKEN_PHRASES, FlowsBullets, PricingBullets, TokenFlowsBullets } = await get(
  "components/shared/flows-text.tsx",
);
const { AAVE_V3_BASE_PHRASES, AaveV3BaseFlowsNote } = await get(
  "components/protocol/aave-v3/aave-v3-base-flows-note.tsx",
);
const { compoundPhrases, CompoundFlowsNote } = await get("components/protocol/compound/compound-flows-note.tsx");
const { DOLOMITE_PHRASES, DolomiteFlowsNote } = await get("components/protocol/dolomite/dolomite-flows-note.tsx");
const { AAVE_V3_BASE_FLOW_BUCKETS } = await get("lib/aave-v3-base/flows.ts");
const { dolomiteFlowBuckets } = await get("lib/dolomite/flows.ts");
const { compoundFlowBuckets, CV3 } = await get("lib/compound/flows.ts");
const { ctokenFlowBuckets, CT } = await get("lib/shared/ctoken-flows.ts");
const { flowSums, heldNow, tokensNow, tokenSums, unpricedFlows } = await get("lib/shared/flow-sums.ts");
const { MORPHO_SIDES } = await get("components/protocol/morpho/morpho-flows-note.tsx");
const { MakerFlowsNote, makerPhrases } = await get("components/protocol/makerdao/makerdao-flows-note.tsx");
const { makerFlowBuckets, makerFlowEvents, makerFlowTimeline, makerPricing, MK, replayMaker } =
  await get("lib/makerdao/flows.ts");
const { LiquityFlowsNote, LiquityV1FlowsNote, liquityV1Phrases, liquityV2Phrases, troveLives } = await get(
  "lib/shared/liquity-flows-explanation.tsx",
);
const { liquityV1FlowEvents } = await get("lib/liquity-v1/flows.ts");
const { liquityFlowBuckets, liquityFlowTimeline, liquityForkFlowEvents } = await get("lib/shared/liquity-flows.ts");
const { dailyPricesFromAnswer } = await get("lib/api/fetch-daily-prices.ts");
const { FLUID_SIDES } = await get("components/protocol/fluid/fluid-flows-note.tsx");
const { MO, morphoFlowBuckets } = await get("lib/morpho/flows.ts");
const { fluidFlowBuckets } = await get("lib/fluid/flows.ts");
const { MAPLE_SIDE, MapleFlowsNote } = await get("components/protocol/maple/maple-flows-note.tsx");
const { mapleFlowBuckets, maplePoolReplays, MP } = await get("lib/maple/flows.ts");
const { buildMapleTimeline } = await get("lib/sources/api/maple-timeline.ts");
const { mapleNoteFacts } = await get("hooks/useMapleFlows.ts");
const { ALCHEMIX_SIDES, AlchemixFlowsNote } = await get("components/protocol/alchemix/alchemix-flows-note.tsx");
const { alchemixFlowBuckets, alchemixFlowEvents, alchemixFlowFacts, alchemixFlowReplay } =
  await get("lib/alchemix/flows.ts");
const { LLAMALEND_SIDES, LlamalendFlowsNote } = await get("components/protocol/llamalend/llamalend-flows-note.tsx");
const { llamalendFlowBuckets, llamalendFlowEvents, llamalendFlowFacts, llamalendFlowReplay } =
  await get("lib/llamalend/flows.ts");
const { POLARIS_SIDES, PolarisFlowsNote } = await get("components/protocol/polaris/polaris-flows-note.tsx");
const { polarisFlowBuckets, polarisFlowFacts, polarisFlowLive, polarisFlowRows, replayPolaris, PL_COLL_KEYS, PF } =
  await get("lib/polaris/flows.ts");
const { buildPolarisTimeline } = await get("lib/sources/api/polaris-timeline.ts");
const { POLARIS_2026_08 } = await get("lib/polaris/deployments.ts");
const { pendleExplanation } = await get("components/protocol/pendle/pendle-flows-explanation.tsx");
const { PwnFlowsNote, pwnDebtSide } = await get("components/protocol/pwn/pwn-flows-note.tsx");
const { PWN, pwnFlowBuckets, pwnFlowEvents, pwnFlowFacts, pwnFlowReplay } = await get("lib/pwn/flows.ts");
const { pwnFlowLoan } = await get("hooks/usePwnFlows.ts");
const { viewFromSummary } = await get("lib/pwn/economics.ts");
const { FRANKENCOIN_SIDES, FrankencoinFlowsNote } = await get(
  "components/protocol/frankencoin/frankencoin-flows-note.tsx",
);
const { frankencoinFlowBuckets, frankencoinFlowEvents, frankencoinFlowFacts, frankencoinFlowReplay } =
  await get("lib/frankencoin/flows.ts");

const LISTS = { collateral: { in: "collIn", out: "collOut" }, debt: { in: "debtIn", out: "debtOut" } };
const FAMILIES = {
  "Compound V2 and Moonwell": [CTOKEN_PHRASES, ctokenFlowBuckets({ brand: "Compound", receipt: "cToken" })],
  "Aave V3 on Base": [AAVE_V3_BASE_PHRASES, AAVE_V3_BASE_FLOW_BUCKETS],
  MakerDAO: [makerPhrases("DAI"), makerFlowBuckets("DAI")],
  "Liquity V1": [liquityV1Phrases(false), liquityFlowBuckets(false, "v1")],
  "Liquity V2 and its forks": [liquityV2Phrases("BOLD", false), liquityFlowBuckets(false)],
  Dolomite: [DOLOMITE_PHRASES, dolomiteFlowBuckets()],
  "Compound V3": [
    compoundPhrases("USDC"),
    compoundFlowBuckets({ collateral: true, debt: true, supply: true }, new Set(Object.values(CV3))),
  ],
};
for (const [family, [phrases, buckets]] of Object.entries(FAMILIES))
  test(`${family}: every line of the bars has words, on its side`, () => {
    const lists = Object.values(LISTS)
      .flatMap(Object.values)
      .map((list) => [list, phrases[list]]);
    for (const { key, side, dir } of buckets) {
      // Its amount is the text's sentence on the write-off.
      if (family === "Aave V3 on Base" && key === "writtenOff") continue;
      const found = lists.flatMap(([list, lines]) => lines.filter(([k]) => k === key).map(() => list));
      assert.deepEqual(found, [LISTS[side][dir]], key);
    }
    for (const [, words] of lists.flatMap(([, lines]) => lines)) assert.equal(words.split("{}").length, 2, words);
  });

const text = (el) =>
  renderToStaticMarkup(el)
    .replace(/<\/li>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/•/g, "")
    .trim();

test("the sentences: each side's lines in order, and a line with no price", () => {
  const say = (sums) => text(h(FlowsBullets, { sums, phrases: CTOKEN_PHRASES, lifetimeMarked: true }));
  assert.equal(
    say({ [CT.supplied]: 10_000, [CT.earned]: 51, [CT.withdrawn]: 965, [CT.borrowed]: 5_000, [CT.repaid]: 500 }),
    "Over its lifetime, this position supplied $10K and earned $51 of interest; $965 withdrawn.\nIt borrowed $5.0K; $500 repaid.",
  );
  assert.equal(say({ [CT.borrowed]: 5_000 }), "Over its lifetime, this position borrowed $5.0K.");
  assert.equal(say({ [CT.supplied]: null }), "Over its lifetime, this position supplied tokens with no price.");
  assert.equal(say({}), "");
});

test("the bars' last sums: a line whose events all lack a price has none", () => {
  const leg = (bucket, usd) => ({ bucket, usd });
  const days = [
    { cum: { a: 0, b: 0, c: 0 }, legs: [leg("a", null), leg("b", 5)] },
    { cum: { a: 0, b: 7, c: 0 }, legs: [leg("b", null)] },
  ];
  assert.deepEqual(flowSums({ days }), { a: null, b: 7 });
  assert.deepEqual(flowSums({ days: [] }), {});
});

test("events at another moment's price, and with none", () => {
  const say = (p) => text(h(Fragment, null, h(PricingBullets, { carried: null, ...p })));
  assert.equal(
    say({ nearest: 1, noFigure: 2 }),
    "One event with no price recorded at its block takes the nearest price on its market, within 7 days.\n2 events have no price within 7 days, so they are left out of these amounts.",
  );
  assert.equal(say({ nearest: 0, noFigure: 0 }), "");
});

test("once the live read has failed an open position says what its interest since the last event rests on", () => {
  const at = (usd) => ({
    days: [],
    live: { collateralUsd: usd, debtUsd: 0, assets: [{ side: "collateral", symbol: "USDC", amount: usd, usd }] },
  });
  const none = { block: 0, day: 0, nearest: 0, today: 0, live: 0, carried: 0, latest: 0, none: 0 };
  const facts = { between: "store", priced: none, pricing: none, writtenOff: [], transfers: 0, notAsked: 0 };
  const estimated =
    "Today's balance was not read, so interest since the last event is estimated at the market's rate and these amounts are not compared with what is held.";
  const says = [
    [DolomiteFlowsNote, estimated],
    [CompoundFlowsNote, estimated],
    [
      AaveV3BaseFlowsNote,
      "Today's balance was not read, so interest since the last event is not counted and these amounts are not compared with what is held.",
    ],
  ];
  for (const [Note, words] of says) {
    const say = (liveFailed, usd) =>
      text(h(Note, { facts: { ...facts, liveFailed }, timeline: at(usd), baseSymbol: "USDC", asksFor: "" })).replaceAll(
        "&#x27;",
        "'",
      );
    assert.equal(say(true, 100), words, Note.name);
    assert.equal(say(false, 100), "", Note.name);
    assert.equal(say(true, 0), "", Note.name);
  }
});

test("a liquidation whose amount has no price is still named", () => {
  assert.match(
    text(
      h(FlowsBullets, {
        sums: { [CT.supplied]: 9, [CT.seized]: null },
        phrases: CTOKEN_PHRASES,
        lifetimeMarked: false,
      }),
    ),
    /tokens with no price seized in liquidations\.$/,
  );
});

test("a side closes on what price moves did, and only where the sum is whole", () => {
  const say = (sums, held) => text(h(FlowsBullets, { sums, phrases: CTOKEN_PHRASES, held, lifetimeMarked: false }));
  const sums = { [CT.supplied]: 1000, [CT.withdrawn]: 200, [CT.borrowed]: 300 };
  const open = say(sums, { collateral: 900, debt: 250 });
  assert.match(open, /\$200 withdrawn\. Price moves and later interest added \$100, leaving \$900 supplied\./);
  assert.match(open, /borrowed \$300\. Price moves and later interest took away \$50, leaving \$250 owed\./);
  assert.match(
    say({ [CT.supplied]: 1000, [CT.withdrawn]: 1100 }, { collateral: 0, debt: 0 }),
    /withdrawn\. Price moves added \$100\.$/,
  );
  for (const [s, held] of [
    [sums, null],
    [sums, { collateral: 800, debt: 300 }],
    [
      { ...sums, [CT.supplied]: null },
      { collateral: 900, debt: 300 },
    ],
    [
      { ...sums, "no-words": 5 },
      { collateral: 900, debt: 250 },
    ],
  ])
    assert.doesNotMatch(say(s, held), /Price moves/);
});

test("today's worth: none before the live read answers, and a side with a missing figure says so", async () => {
  const live = (assets, collateralUsd = 100) => ({ live: { collateralUsd, debtUsd: 0, assets } });
  const usdc = { side: "collateral", symbol: "USDC", amount: 100, usd: 100 };
  assert.equal(heldNow(live([usdc]), false), null);
  assert.equal(heldNow(live([{ ...usdc, unread: true }], 0), false), null);
  assert.deepEqual(heldNow(live([], 0), false), { collateral: 0, debt: 0 });
  assert.deepEqual(heldNow(live([usdc]), true), { collateral: 100, debt: 0 });
  for (const gap of ["unread", "unpriced", "estimated"])
    assert.deepEqual(heldNow(live([{ ...usdc, [gap]: true }]), true), { collateral: null, debt: 0 }, gap);
  const say = (held, whyGiven) =>
    text(
      h(FlowsBullets, {
        sums: { [CT.supplied]: 1000 },
        phrases: CTOKEN_PHRASES,
        held,
        whyGiven,
        lifetimeMarked: false,
      }),
    );
  assert.match(
    say({ collateral: null, debt: 0 }),
    /What it holds now has no full dollar figure, so these amounts are not compared with it\.$/,
  );
  assert.doesNotMatch(say({ collateral: null, debt: 0 }, true), /compared/);
  assert.doesNotMatch(say(null), /compared|Price moves/);
});

const TOKEN_FAMILIES = {
  "Morpho and Lido Lend": [MORPHO_SIDES, morphoFlowBuckets({ borrower: true, lender: true, settled: true })],
  Fluid: [FLUID_SIDES, fluidFlowBuckets(true)],
  "PWN's debt": [{ debt: pwnDebtSide(true) }, pwnFlowBuckets().filter((b) => b.side === "debt")],
  Maple: [{ supply: MAPLE_SIDE }, mapleFlowBuckets()],
  Frankencoin: [FRANKENCOIN_SIDES, frankencoinFlowBuckets()],
  "Alchemix V3": [ALCHEMIX_SIDES, alchemixFlowBuckets()],
  Polaris: [POLARIS_SIDES, polarisFlowBuckets(new Set(Object.values(PF)))],
  // What leaves the bands is a line of the collateral's in the other token.
  LlamaLend: [
    {
      ...LLAMALEND_SIDES,
      bands: {
        into: LLAMALEND_SIDES.bands.into,
        out: LLAMALEND_SIDES.bands.out.filter(([k]) => !LLAMALEND_SIDES.collateral.out.some(([c]) => c === k)),
      },
    },
    llamalendFlowBuckets(),
  ],
};
for (const [family, [sides, buckets]] of Object.entries(TOKEN_FAMILIES))
  test(`${family}: every line of the bars has words, on its side`, () => {
    for (const { key, side, dir } of buckets) {
      const found = Object.entries(sides).flatMap(([name, s]) =>
        ["into", "out"].flatMap((d) => s[d].filter(([k]) => k === key).map(() => [name === "debt", d])),
      );
      assert.deepEqual(found, [[side === "debt", dir === "in" ? "into" : "out"]], key);
    }
  });

test("in tokens: one token to a sentence, closed on what is held of it", () => {
  const say = (sums, now, sides = ["collateral", "debt"]) =>
    text(
      h(TokenFlowsBullets, {
        sums,
        sides: sides.map((k) => ({
          ...MORPHO_SIDES[k],
          symbol: k === "collateral" ? "wstETH" : "USDC",
          now: now?.[k],
        })),
        lifetimeMarked: true,
      }),
    );
  const sums = { [MO.collIn]: 10, [MO.collOut]: 4, [MO.borrowed]: 20_000, [MO.accrued]: 30, [MO.repaid]: 5_000 };
  assert.equal(
    say(sums, { collateral: 6, debt: 15_130 }),
    "Over its lifetime, this position supplied 10.0 wstETH as collateral; 4.00 wstETH withdrawn, leaving 6.00 wstETH as collateral.\n" +
      "It borrowed 20K USDC and accrued 30.0 USDC of interest; 5.0K USDC repaid. Later interest added 100 USDC, leaving 15K USDC owed.",
  );
  assert.match(say(sums, null), /4\.00 wstETH withdrawn\.\n.*repaid\.$/);
  assert.match(say(sums, { collateral: 6, debt: null }), /repaid\.$/);
  assert.match(say(sums, { collateral: 5, debt: null }), /withdrawn\. These amounts leave 1\.00 wstETH unexplained\./);
  assert.match(say(sums, { collateral: 6, debt: 14_000 }), /repaid\. These amounts leave 1\.0K USDC unexplained\./);
  // Closed: nothing is left, and a gap is not later interest.
  assert.doesNotMatch(say({ [MO.collIn]: 10, [MO.collOut]: 10 }, { collateral: 0 }), /leaving|unexplained/);
  assert.match(say({ [MO.collIn]: 10, [MO.collOut]: 9 }, { collateral: 0 }), /leave 1\.00 wstETH unexplained/);
  assert.match(
    say({ [MO.borrowed]: 100 }, { debt: 110 }),
    /borrowed 100 USDC\. Later interest added 10\.0 USDC, leaving 110 USDC owed\.$/,
  );
  // One amount, still held: the summary states it.
  assert.equal(
    say({ [MO.collIn]: 10 }, { collateral: 10 }),
    "Over its lifetime, this position supplied 10.0 wstETH as collateral.",
  );
});

test("a term is marked once in a text", () => {
  const html = renderToStaticMarkup(
    h(TokenFlowsBullets, {
      sums: {
        [MO.supplied]: 5,
        [MO.earned]: 1,
        [MO.supplySettled]: 1,
        [MO.borrowed]: 5,
        [MO.accrued]: 1,
        [MO.debtSettled]: 1,
      },
      sides: ["supply", "debt"].map((k) => ({ ...MORPHO_SIDES[k], symbol: "WETH", now: null })),
      lifetimeMarked: false,
    }),
  );
  assert.deepEqual([...html.matchAll(/data-term="([^"]+)"/g)].map((m) => m[1]).sort(), [
    "interest-between-events",
    "settlements",
  ]);
});

test("tokens now: none while an open position's read is out, a side it leaves out is not read", () => {
  const last = { coll: 2, debt: 1, supply: 0 };
  assert.deepEqual(tokensNow(false, null, last), { collateral: 0, supply: 0, debt: 0 });
  assert.equal(tokensNow(true, null, last), null);
  assert.deepEqual(tokensNow(true, { coll: 3 }, last), { collateral: 3, supply: 0, debt: null });
  assert.deepEqual(tokenSums([{ legs: [{ bucket: "a", amount: 1 }] }, { legs: [{ bucket: "a", amount: 2 }] }]), {
    a: 3,
  });
});

test("the chart's prices, beside amounts in tokens", () => {
  const say = (p) => text(h(ChartPriceBullets, { unit: "USDC", at: "day", ...p }));
  assert.equal(
    say({ nearest: 1, noFigure: 2 }),
    "One event has no collateral price on its day, so the chart takes the nearest within 7 days.\n2 events have no collateral price within 7 days, so the chart has no USDC figure for them.",
  );
  assert.equal(say({ nearest: 0, noFigure: 0 }), "");
});

test("Aave V3 on Base: an amount with no price is named, and closes no sum", () => {
  const leg = (bucket, usd) => ({ bucket, usd, amount: 1, symbol: "WETH" });
  const timeline = {
    days: [{ day: 1, cum: { deposited: 100 }, legs: [leg("deposited", 100), leg("deposited", null)] }],
    live: { collateralUsd: 900, debtUsd: 0, assets: [] },
  };
  assert.equal(unpricedFlows(timeline), 1);
  const facts = {
    between: "unkept",
    priced: { block: 1, day: 0, nearest: 1, today: 0 },
    writtenOff: [],
    held: { collateral: 900, debt: 0 },
  };
  assert.equal(
    text(h(AaveV3BaseFlowsNote, { facts, timeline })).replaceAll("&#x27;", "'"),
    [
      "Over its lifetime, this position supplied $100.",
      "One amount with no price recorded at its block takes the nearest price in time on its reserve.",
      "One amount has no price, so it is left out of these dollar figures.",
      "No daily prices are kept for this market, so the days between events keep the price of the reserve's latest event.",
    ].join("\n"),
  );
});

test("a balance the live read has at zero is a figure, and the change is not called a price move", () => {
  const held = heldNow(
    { live: { collateralUsd: 0, debtUsd: 0, assets: [], gone: [{ side: "collateral", symbol: "DAI" }] } },
    true,
  );
  assert.equal(held.collateral, 0);
  assert.equal(
    text(h(FlowsBullets, { sums: { [CT.supplied]: 100 }, phrases: CTOKEN_PHRASES, held, lifetimeMarked: false })),
    "Over its lifetime, this position supplied $100.\nAt the latest block it holds no DAI, though the last event here left some, so these amounts are not compared with what it holds now.",
  );
});

/** A Maker sample's text, its live read answered or failed. */
function makerText(name, { live = true, daily = true, again } = {}) {
  const j = JSON.parse(
    readFileSync(new URL(`../fixtures/makerdao-position-page/${name}.json`, import.meta.url), "utf8"),
  );
  const { chain: c } = j;
  const events = makerFlowEvents(j.timeline.events);
  const o = {
    collSymbol: "ETH",
    debtSymbol: "DAI",
    now: c.blockTimestamp,
    live: live ? { price: c.priceUsd, ink: c.ink, debt: c.debtDai, rate: Number(c.rate) / 1e27, feeApr: null } : null,
    daily: daily ? dailyPricesFromAnswer(j.reads.daily)["maker:ETH-A"] : null,
    dailyUnread: !daily,
  };
  const props = {
    facts: { pricing: makerPricing(replayMaker(events, o)), live, between: daily ? "store" : "unread" },
    timeline: makerFlowTimeline(events, o),
    collSymbol: "ETH",
    debtSymbol: "DAI",
    ilk: "ETH-A",
    again,
  };
  return text(h(MakerFlowsNote, props));
}

test("MakerDAO: price moves close the collateral, stability fees the debt", () => {
  const open = makerText("sample");
  assert.match(open, /seized in liquidations\. Price moves took away \$72K, leaving \$167K supplied\./);
  assert.match(open, /generated \$195K of DAI and accrued \$6\.8K of stability fees; .* cleared in liquidations\./);
  assert.match(open, /Later stability fees added \$312, leaving \$61K owed\.$/);
  // Closed, by a liquidation or by its owner: no fee is still to come.
  for (const name of ["liquidated", "reopened"]) {
    const closed = makerText(name);
    assert.match(closed, /Price moves took away/);
    assert.doesNotMatch(closed, /leaving|Later|unexplained|not read/, name);
  }
  const unread = makerText("sample", { live: false });
  assert.match(unread, /the stability fee since the last event is estimated and these amounts are not compared/);
  assert.doesNotMatch(unread, /Price moves|leaving/);
  assert.match(
    makerText("unpriced"),
    /One event has no ETH price for its day, so it takes the nearest within 7 days\./,
  );
  const noDaily = makerText("sample", { daily: false, again: () => {} });
  assert.match(noDaily, /daily prices did not load\..*The days between events keep the last price read\./);
  assert.match(noDaily, /have no price within 7 days, so they are left out of these amounts\./);
  assert.doesNotMatch(noDaily, /supplied\./);
});

test("a debt at a fixed price: a gap its fees do not explain is said to be one", () => {
  const say = (debt) =>
    text(
      h(FlowsBullets, {
        sums: { [MK.generated]: 100 },
        phrases: makerPhrases("DAI"),
        held: { collateral: 0, debt },
        lifetimeMarked: false,
      }),
    );
  assert.match(say(110), /generated \$100 of DAI\. Later stability fees added \$10, leaving \$110 owed\.$/);
  assert.match(say(90), /These amounts leave \$10 unexplained\.$/);
  assert.match(say(0), /These amounts leave \$100 unexplained\.$/);
  assert.doesNotMatch(say(100), /Later|unexplained/);
});

/** A Liquity V1 sample's text. */
function liquityV1Text(name, { live = true } = {}) {
  const j = JSON.parse(
    readFileSync(new URL(`../fixtures/liquity-v1-trove-page/${name}.json`, import.meta.url), "utf8"),
  );
  const last = j.summaries.at(-1);
  const open = last.status === "open";
  const events = j.events.filter((e) => e.context.data.epoch === last.epoch);
  const m = liquityV1FlowEvents({
    events,
    reads: new Map(Object.entries(j.reads.events)),
    asked: null,
    daily: null,
    surplus: null,
  });
  const { chain: c } = j;
  const timeline = liquityFlowTimeline(m.events, {
    collSymbol: "ETH",
    debtSymbol: "LUSD",
    family: "v1",
    surplusClaimed: false,
    now: events.at(-1).timestamp + 90_000,
    dailyColl: null,
    live: open && live ? { price: c.price, coll: c.coll, debt: c.debt } : null,
  });
  return text(
    h(LiquityV1FlowsNote, {
      ...m,
      timeline,
      read: !open || live,
      surplusClaimed: false,
      daily: true,
      life: { n: 1, of: 1 },
    }),
  );
}

test("Liquity V1: the sums close on price moves, and LUSD's on nothing", () => {
  const open = liquityV1Text("sample");
  assert.match(open, /taken by redemptions\. Price moves added \$17K, leaving \$1\.1M supplied\./);
  assert.match(
    open,
    /was charged \$[\d.K]+ in borrowing fees and set aside \$200 as its liquidation reserve; \$167K redeemed, leaving \$166K owed\./,
  );
  assert.doesNotMatch(open, /Later|unexplained|interest/);
  assert.match(liquityV1Text("closed"), /\$200 of reserve cancelled and \$[\d.]+K redeemed\./);
  assert.match(liquityV1Text("liquidated"), /; \$100K liquidated\./);
  for (const name of ["closed", "liquidated"]) assert.doesNotMatch(liquityV1Text(name), /leaving|not compared/, name);
  assert.match(
    liquityV1Text("sample", { live: false }),
    /holds and owes now was not read, so these amounts are not compared/,
  );
});

/** A Frankencoin sample's text, its terms aside. */
function frankencoinText(name, { live, open = true, reads = true, before = (e) => e } = {}) {
  const j = JSON.parse(
    readFileSync(new URL(`../fixtures/frankencoin-position-page/${name}.json`, import.meta.url), "utf8"),
  );
  const now = live === undefined ? { coll: j.chain.collateral, debt: j.chain.minted } : live;
  const events = frankencoinFlowEvents(j.timeline.events, reads ? new Map(Object.entries(j.reads)) : null).map(before);
  const replay = frankencoinFlowReplay(events, { collSymbol: "WETH", now: 2e9, open, live: now });
  const facts = frankencoinFlowFacts(replay, now, open);
  return text(h(FrankencoinFlowsNote, { facts, collSymbol: "WETH", chain: null }));
}

test("Frankencoin: a mint's parts and the sales are named, and nothing grows between events", () => {
  const sample = frankencoinText("sample");
  assert.match(sample, /; 5\.00 WETH sold by challenge, leaving 15\.0 WETH held\./);
  assert.match(
    sample,
    /as its reserve share and was charged 4\.6K ZCHF of interest up front; .*, leaving 33K ZCHF owed\.$/,
  );
  assert.doesNotMatch(sample, /Later interest|unexplained|not read/);
  assert.match(
    frankencoinText("sample", { live: { coll: 15, debt: 34_000 } }),
    /These amounts leave 1\.0K ZCHF unexplained\.$/,
  );
  assert.match(frankencoinText("sample", { live: null }), /holds and owes now was not read/);
  assert.match(frankencoinText("sample", { reads: false }), /The receipts of 5 mints or repayments were not read/);
  const closed = frankencoinText("closed", { live: null, open: false });
  assert.match(closed, /cleared by challenge sales\.$/);
  // Its events ended, but it still holds something.
  assert.doesNotMatch(frankencoinText("expired", { open: false }), /unexplained/);
  const odd = (e, i) => (i === 1 ? { ...e, mintedBefore: BigInt(1) } : e);
  assert.match(frankencoinText("sample", { before: odd }), /starts? from a balance the event before/);
});

/** Each recorded PWN loan's text, by name. */
function pwnTexts(change = {}) {
  const { fixtures } = JSON.parse(readFileSync(new URL("../verify/fixtures/pwn-flows.json", import.meta.url), "utf8"));
  return Object.fromEntries(
    fixtures.map((f) => {
      const view = { ...viewFromSummary(f.summary), ...change };
      const loan = pwnFlowLoan(view);
      const now = 1.8e9;
      const facts = pwnFlowFacts(pwnFlowReplay(loan, pwnFlowEvents(f.events, loan.loanId), { now }), now);
      return [f.name, text(h(PwnFlowsNote, { facts, view }))];
    }),
  );
}

test("PWN: what was lent, its interest and how it ended, and who moved the deadline", () => {
  const t = pwnTexts();
  assert.match(
    t["repaid-fixed-erc20"],
    /this loan paid the borrower 4\.7K USDC and charged 100 USDC of fixed interest; 4\.8K USDC repaid\.$/,
  );
  assert.match(t["defaulted-accruing"], /cleared by the lender&#x27;s claim\.$/);
  assert.match(t["lapsed-accruing"], /Later interest added .*, leaving .* owed\.\nInterest stopped at the deadline\.$/);
  assert.match(t["lapsed-fixed"], /of fixed interest, leaving 50\.2 USDC owed\.$/);
  assert.match(t["repaid-fixed-extended"], /The holder of the loan&#x27;s NFT moved the deadline later 4 times/);
  for (const [name, words] of Object.entries(t))
    assert.doesNotMatch(words, /unexplained|missing from this record/, name);
  const late = pwnTexts({ repaidAt: 1.79e9, dueValue: "1700000000", dueKind: "expiration", extendedDueAt: null });
  assert.match(late["repaid-fixed-erc20"], /repaid after its deadline of .* an extension is missing from this record/);
});

test("in tokens: a balance one thing can lower names it, and any other gap is unexplained", () => {
  const side = { symbol: "USDC", into: [["in", "deposited {}"]], out: [], word: "in the pool", grows: true, now: 90 };
  const say = (s) =>
    text(h(TokenFlowsBullets, { sums: { in: 100 }, sides: [{ ...side, ...s }], lifetimeMarked: false }));
  assert.match(say({ falls: "a fall" }), /Since then a fall took away 10\.0 USDC, leaving 90\.0 USDC in the pool\.$/);
  assert.match(say({}), /These amounts leave 10\.0 USDC unexplained\.$/);
  assert.match(say({ falls: "a fall", now: 0 }), /unexplained\.$/);
});

/** Each recorded Maple wallet's text, by name; `live` false: no rate was read. */
function mapleTexts(live = true) {
  const { fixtures } = JSON.parse(
    readFileSync(new URL("../verify/fixtures/maple-flows.json", import.meta.url), "utf8"),
  );
  return Object.fromEntries(
    fixtures.map((f) => [
      f.name,
      text(
        h(MapleFlowsNote, {
          facts: maplePoolReplays(buildMapleTimeline(f.rows, f.wallet).events).map((r) =>
            mapleNoteFacts(r, live ? f.live[r.pool] : null),
          ),
        }),
      ),
    ]),
  );
}

test("Maple: a pool to a sentence, in its token, closed on what its shares are worth now", () => {
  const t = mapleTexts();
  assert.match(
    t["open-two-pools"],
    /leaving 40\.3 USDC in the pool\.\nIt deposited 100 USDT and earned 0\.377 USDT of interest; 101 USDT withdrawn through the queue\.$/,
  );
  // What is held shows beside flows many times its size.
  assert.match(t["transfers-router"], /; 284\.1M USDC transferred out, leaving 8\.7K USDC in the pool\.$/);
  for (const [name, words] of Object.entries(t)) assert.doesNotMatch(words, /unexplained|not read/, name);
  const unread = mapleTexts(false);
  assert.match(
    unread["small-fill-rate"],
    /The rate now of the syrupUSDC pool was not read, so interest since the last event/,
  );
  assert.doesNotMatch(unread["closed-queue"], /not read/);
});

/** Each recorded Alchemist position's text, by name; `read` false: the live read
 *  failed. */
function alchemixTexts(read = true) {
  const { fixtures } = JSON.parse(
    readFileSync(new URL("../verify/fixtures/alchemix-flows.json", import.meta.url), "utf8"),
  );
  return Object.fromEntries(
    fixtures.map((f) => {
      const rp = alchemixFlowReplay(alchemixFlowEvents(f.events, f.underlyingDecimals));
      const last = rp.replayed.at(-1);
      const live = { coll: Number(f.live.sharesRaw) / 1e18, debt: Number(f.live.debtRaw ?? 0) / 1e18 };
      const now = tokensNow(f.status !== "closed", read ? live : null, { coll: last.shares, debt: last.debt });
      return [
        f.name,
        text(h(AlchemixFlowsNote, { ...f, facts: alchemixFlowFacts(rp), now, gas: null, v2Joined: false })),
      ];
    }),
  );
}

test("Alchemix V3: the vault's shares and the token borrowed, with the market's redemptions on both sides", () => {
  const t = alchemixTexts();
  assert.match(t["open-redeemed"], /388K mixUSDC taken by redemptions, leaving 1\.3M mixUSDC deposited\./);
  assert.match(t["open-repaid"], /0\.62 alETH repaid in vault shares and 5\.94 alETH cleared by redemptions, leaving/);
  assert.match(t["closed-self-liquidated"], /0\.0541 alETH paid off at a close\.$/);
  for (const [name, words] of Object.entries(t)) assert.doesNotMatch(words, /unexplained|not read|interest/, name);
  const unread = alchemixTexts(false);
  assert.match(unread["open-redeemed"], /holds and owes now was not read/);
  assert.doesNotMatch(unread["open-redeemed"], /leaving/);
  assert.doesNotMatch(unread["closed-self-liquidated"], /not read/);
});

/** Each recorded LlamaLend position's text, by name; `stored`: with what the
 *  server keeps of its bands at each event. */
function llamalendTexts({ stored = true, read = true } = {}) {
  const json = (n) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${n}.json`, import.meta.url), "utf8"));
  const at = json("llamalend-stored").fixtures;
  return Object.fromEntries(
    json("llamalend-flows").fixtures.map((f) => {
      const events = f.events.map((e) => {
        const v = stored && e.context ? at[f.name][e.blockNumber] : null;
        if (!v) return e;
        const raw = {
          ...e.context.data.raw,
          priceAtBlock: v.price,
          stateCollateralAtBlock: v.coll,
          stateBorrowedAtBlock: v.borrowed,
          stateDebtAtBlock: v.debt,
        };
        return { ...e, context: { ...e.context, data: { ...e.context.data, raw } } };
      });
      const prices = new Map(Object.entries(f.prices).map(([b, v]) => [Number(b), v]));
      const states = new Map(
        Object.entries(f.states).map(([b, s]) => [Number(b), { coll: BigInt(s.coll), debt: BigInt(s.debt) }]),
      );
      const rp = llamalendFlowReplay(llamalendFlowEvents(events, prices, states), {
        collSymbol: f.collSymbol,
        debtSymbol: f.debtSymbol,
        now: 2e9,
        open: f.status === "open",
        live: read ? f.live : null,
      });
      return [f.name, text(h(LlamalendFlowsNote, { ...f, facts: llamalendFlowFacts(rp) }))];
    }),
  );
}

test("LlamaLend: what soft liquidation sold, what it received, and a liquidation in both tokens", () => {
  const t = llamalendTexts();
  assert.match(
    t["liquidated-twice"],
    /20\.1 WETH sold in soft liquidation and 16\.3 WETH seized in liquidations\.\nIt borrowed .* cleared by liquidations\.\nIn soft liquidation it received 57K crvUSD for the collateral sold; .* and 57K crvUSD seized in liquidations\.$/,
  );
  // The live read's trades since the last event are in the sums, so they close.
  assert.match(t["open-in-bands"], /leaving 7\.42 WETH as collateral\./);
  assert.match(t["bought-back"], /received before one closing repayment is an estimate/);
  for (const [name, words] of Object.entries(t)) assert.doesNotMatch(words, /unexplained|not read|not recorded/, name);
  const bare = llamalendTexts({ stored: false });
  assert.match(bare["liquidated-twice"], /not recorded, .*\nLiquidations also took 56,527\.306 crvUSD/);
  assert.doesNotMatch(bare["open-interest"], /not recorded/);
  const unread = llamalendTexts({ read: false });
  assert.match(unread["open-interest"], /holds and owes now was not read in full/);
  assert.doesNotMatch(unread["open-interest"], /leaving|Later/);
  assert.doesNotMatch(unread["closed-repaid"], /not read/);
});

/** A fork Trove sample's text. */
function forkText(name, { live = true, shutDown = false, change = {} } = {}) {
  const j = JSON.parse(
    readFileSync(new URL(`../fixtures/liquity-fork-trove-page/${name}.json`, import.meta.url), "utf8"),
  );
  const events = liquityForkFlowEvents(j.events, () => true);
  const chain = j.chain && { ...j.chain, ...change };
  const timeline = liquityFlowTimeline(events, {
    collSymbol: "weETH",
    debtSymbol: "ebUSD",
    surplusClaimed: false,
    now: 1.8e9,
    live:
      live && chain
        ? {
            price: chain.priceUsd,
            coll: chain.entireColl,
            debt: chain.entireDebt,
            batchFee: chain.accruedBatchManagementFee,
            redistColl: chain.redistCollGain,
            redistDebt: chain.redistDebtGain,
          }
        : null,
  });
  const props = { timeline, debtSymbol: "ebUSD", surplusClaimed: false, unpriced: 0, lives: troveLives(events) };
  return text(h(LiquityFlowsNote, { ...props, shutDown, now: !chain || live ? "known" : "unread" }));
}

test("Liquity V2's forks: the sums close on price moves and on interest, which stops at a shutdown", () => {
  const open = forkText("ebisu-sample");
  assert.match(open, /\$913 taken by redemptions\. Price moves added \$3\.6K, leaving \$8\.9K supplied\./);
  assert.match(open, /\$926 redeemed\. Later interest added \$4, leaving \$2\.1K owed\.$/);
  assert.match(forkText("ebisu-sample", { shutDown: true }), /Later interest, up to the branch&#x27;s shutdown, added/);
  assert.match(forkText("ebisu-closed"), /took in \$253 from liquidated Troves;[\s\S]* and \$3\.0K redeemed\.$/);
  const unread = forkText("asymmetry-dormant", { live: false });
  assert.match(unread, /holds and owes now was not read/);
  assert.doesNotMatch(unread, /leaving|Later|Price moves/);
  // What the live read counts since the last event is on its line, not in the interest.
  assert.match(
    forkText("ebisu-sample", { change: { redistDebtGain: 100, entireDebt: 2205.1 } }),
    /took on \$100 of debt from liquidated Troves; .*Later interest added \$4,/,
  );
});

/** A Pendle sample's text. */
function pendleText(name, change = () => {}) {
  const { market, data } = JSON.parse(
    readFileSync(new URL(`../fixtures/pendle-position-page/${name}.json`, import.meta.url), "utf8"),
  );
  const p = data.positions.find((x) => x.tokens.market.address === market);
  change(p);
  return text(h(Fragment, null, pendleExplanation(p, { block: data.block, meta: data.tokens ?? {}, undrawn: [] })));
}

test("Pendle: what the routers moved, in the market's asset and token by token", () => {
  assert.match(
    pendleText("sample"),
    /paid in 31\.35 stETH through Pendle’s routers and took out 6\.9 stETH, .*\nIn tokens, it received .* and 6\.9 WETH; it paid .* and 30\.35 WETH\.\nIt bought 21\.03 PT for 20\.25 stETH\.$/,
  );
  assert.match(pendleText("sent"), /took out nothing, .*received 1\.03 PT-stETH-24JUN2027; it paid 1 WETH\./s);
  assert.doesNotMatch(pendleText("closed"), /It bought|not read/);
  assert.match(pendleText("unread"), /What these amounts come to in stETH was not read\./);
  const zero = (p) => (p.marks.syToAsset = "0");
  assert.match(pendleText("sample", zero), /exchange rate reads 0 at block/);
});

test("Alchemix V3's Learn more states the market's redemption fee and the block it was read at", async () => {
  const { alchemixLifetimeFlows } = await get("lib/alchemix/learn-more.ts");
  const fee = (chain, line) => alchemixLifetimeFlows(chain, line).details.find((d) => d.bold === "Redemptions").text;
  assert.match(fee(1, "eth-alusd"), /fee is 0\.25% of the shares a redemption takes, .* at block 26,405,306 on 13 Nov/);
  assert.match(fee(8453, "base-alusdb"), /charges no redemption fee now, .* at block 56,868,319/);
  assert.match(fee(1, "unknown"), /redemption fee was not read\.$/);
});

test("Polaris: a position opened today says nothing of daily prices, read or not", () => {
  const row = (ts, coll) => ({ row: { ts, kind: "adjust" }, legs: [], coll, debt: 1, priceFrom: "row" });
  const between = (rows, now, dailyUnread) =>
    polarisFlowFacts({ replayed: rows }, null, null, true, { now, dailyUnread }).between;
  const D = 86_400;
  assert.equal(between([row(10 * D, 1)], 10.5 * D, false), null);
  assert.equal(between([row(10 * D, 1)], 11.5 * D, true), null);
  assert.equal(between([row(10 * D, 1)], 12.5 * D, true), "unread");
  assert.equal(between([row(10 * D, 1)], 12.5 * D, false), "empty");
  assert.equal(between([row(10 * D, 0), row(20 * D, 1)], 20.5 * D, false), null);
});

/** A Polaris sample's text. */
function polarisText(name, { daily = null, dailyUnread = false, now } = {}) {
  const j = JSON.parse(
    readFileSync(new URL(`../fixtures/polaris-position-page/${name}.json`, import.meta.url), "utf8"),
  );
  const { events } = buildPolarisTimeline(POLARIS_2026_08, j.rows, j.market, j.id, j.totalEvents);
  const live = polarisFlowLive(j.chain);
  const rp = replayPolaris(polarisFlowRows(events), live, j.now);
  const open = j.chain ? j.chain.isOpen : true;
  const facts = polarisFlowFacts(rp, live, daily, open, { now: now ?? j.now, dailyUnread });
  return text(h(PolarisFlowsNote, { facts, stable: j.market === "goldp" ? "GOLDp" : "USDp" }));
}

test("Polaris: each side in its token, with what has built up since the last event", () => {
  const open = polarisText("sample");
  assert.match(
    open,
    /and 318 USDp cleared by the market&#x27;s trades, leaving 198 USDp owed\.\nNo daily prices are stored for these days, so/,
  );
  assert.match(polarisText("sample", { dailyUnread: true }), /The daily prices did not come back, so/);
  assert.doesNotMatch(polarisText("sample", { daily: [[20000, 1]] }), /daily prices/i);
  assert.match(polarisText("settled"), /and minted 5\.9K USDp of gains to its holder;/);
  assert.match(
    polarisText("liquidated"),
    /144 pETH taken by a liquidation and 12\.8 pETH left for the holder to claim\./,
  );
  assert.match(polarisText("unread"), /was not read, so what has built up since the last event is not counted\./);
  // A debt under zero is not minted until the next event.
  assert.doesNotMatch(polarisText("owed"), /minted|\bowed/);
  assert.match(polarisText("owed"), /debt is below zero: its next event mints 25\.0 USDp to its holder\./);
  assert.doesNotMatch(polarisText("sample"), /below zero/);
  for (const n of ["sample", "gold", "settled", "repaid", "liquidated", "unread", "owed"])
    assert.doesNotMatch(polarisText(n), /unexplained/, n);
});

test("an amount under 0.000001 is said as that, and its tip has the figure to four digits", () => {
  const facts = {
    sums: { [PF.deposited]: 2, [PF.reward]: 2.320000042e-9, [PF.borrowed]: 100 },
    now: { collateral: 2.00000000232, debt: -4e-8 },
    pricing: { row: 1, nearest: 0, today: 0, none: 0 },
  };
  const markup = renderToStaticMarkup(h(PolarisFlowsNote, { facts, stable: "USDp" }));
  // What is read aloud in place of the drawn amount.
  const spoken = /<span class="sr-only"[^>]*>([^<]*)<\/span>/g;
  assert.deepEqual(
    [...markup.matchAll(spoken)].map((m) => m[1]),
    ["0.00000000232 pETH", "0.00000004 USDp"],
  );
  const drawn = markup.replace(spoken, "").replace(/<[^>]+>/g, "");
  assert.match(drawn, /earned under 0\.000001 pETH of rewards/);
  assert.match(drawn, /mints under 0\.000001 USDp to its holder/);
  // At the floor, and in a figure with a receipt.
  const at = renderToStaticMarkup(
    h(TokenFlowsBullets, {
      sums: { a: 1e-6, b: 9e-7 },
      sides: [
        {
          into: [
            ["a", "supplied {}"],
            ["b", "earned {}"],
          ],
          out: [],
          word: "held",
          symbol: "WETH",
          receipts: { b: { kind: "derived", summary: "s" } },
        },
      ],
    }),
  );
  assert.match(at, />0\.000001 WETH/);
  assert.match(at, /under 0\.000001 WETH/);
  assert.doesNotMatch(at, /sr-only|e-7/);
});
