// A page that asks for a set number of reads says which of its events it did
// not ask about, apart from those whose read failed. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import "tsx";
import { renderToStaticMarkup } from "react-dom/server";
import "../verify/lib/server-only-hook.mjs";

const get = async (p) => {
  const m = await import(`../../${p}`);
  return { ...(m.default ?? {}), ...m };
};
const { notAskedWords } = await get("lib/shared/not-asked.ts");
const { fetchCometEventPrices, cometAsksFor } = await get("lib/api/fetch-compound-event-prices.ts");
const { compoundFlowReplay, compoundFlowFacts, compoundFlowTimeline, compoundFocusEvents, compoundSideBalances } =
  await get("lib/compound/flows.ts");
const { CompoundFlowsNote } = await get("components/protocol/compound/compound-flows-note.tsx");
const { compoundFlowEvents, compoundPriceBlocks, COMPOUND_PRICE_READS } = await get("lib/compound/flows.ts");
const { compoundV2FlowRows, compoundV2PricePairs, COMPOUND_V2_PRICE_PAIRS } = await get("lib/compound-v2/flows.ts");
const { CompoundV2FlowsNote } = await get("components/protocol/compound-v2/compound-v2-flows-note.tsx");
const { LIDO_LEND_FLOW_PRICE_DAYS } = await get("lib/lido-lend/flows.ts");
const { noTotalWords } = await get("lib/shared/sheet-usd-rows.ts");
const { compoundV2PricedRows } = await get("lib/compound-v2/flow-stretch.ts");
const { MORPHO_PRICE_DAYS, morphoMissedDays, morphoPriceDayBlocks } = await get("lib/morpho/price-days.ts");
const { liquityV1FlowEvents, liquityV1FlowTxs } = await get("lib/liquity-v1/flows.ts");
const { LIQUITY_V1_RECEIPT_READS } = await get("lib/liquity-v1/receipt-reads.ts");
const { LiquityV1FlowsNote } = await get("lib/shared/liquity-flows-explanation.tsx");

const DAY = 86_400;
const T0 = 19_700 * DAY + 3_600;
const text = (el) =>
  renderToStaticMarkup(el)
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'");

test("the count names what it is a part of", () => {
  const say = (k, of) => notAskedWords(k, of, ["event", "events"], "the price at the block", "the newest 36 blocks");
  assert.equal(say(0, 4), "");
  assert.equal(
    say(3, 5),
    "The page did not ask for the price at the block of 3 of those 5 events: it asks for the newest 36 blocks.",
  );
  assert.match(say(1, 1), /of that event: /);
  assert.match(say(5, 5), /of any of those 5 events: /);
});

test("Compound V3 names the blocks it left out, and not the ones that failed", async (t) => {
  const missing = Array.from({ length: 14 }, (_, i) => 500 - i);
  t.mock.method(globalThis, "fetch", async (url) =>
    String(url).includes("/prices-at?") ? Response.json({ blocks: {}, missing }) : Response.json({ reads: {} }),
  );
  const read = (deployment, viewed = null) =>
    fetchCometEventPrices({
      deployment,
      market: { key: `n${deployment}`, comet: "0xc" },
      blocks: missing,
      assets: ["0xb"],
      viewed,
    });
  assert.deepEqual([...(await read("ethereum")).notAsked], [488, 487]);
  assert.deepEqual([...(await read("ethereum", 487)).notAsked], [489, 488]);
  assert.equal((await read("base")).notAsked.size, 0);
  assert.match(cometAsksFor("ethereum", 250), /newest 250 blocks with an event, and of those .* the newest 12$/);
  assert.doesNotMatch(cometAsksFor("base", 250), /12/);
});

test("a Compound V3 event past them says so on its row, its card and the Explanation", () => {
  const coll = "0xcoll";
  const o = {
    baseToken: "0xbase",
    baseSymbol: "USDC",
    baseDecimals: 6,
    now: T0 + 200 * DAY,
    live: null,
    comet: "cUSDCv3",
    quoteUnit: "USD",
  };
  const rows = [
    [0, null, true],
    [37, null, true],
    [40, { [coll]: 4000 }, false],
    [80, null, false],
  ].map(([day, prices, notAsked], i) => ({
    id: `e${i}`,
    tx: `t${i}`,
    ts: T0 + day * DAY,
    block: 1000 + day * 7200,
    kind: "supply_collateral",
    isBase: false,
    token: coll,
    symbol: "WETH",
    delta: 1,
    baseAfter: 0,
    baseInterest: 0,
    units: { delta: 0n, after: 0n, interest: 0n },
    baseUnsettled: false,
    collAfter: i + 1,
    usdValue: null,
    prices,
    factors: null,
    ...(notAsked ? { notAsked } : {}),
  }));
  const rp = compoundFlowReplay(rows, o);
  const notes = compoundFocusEvents(rp).map((e) => e.legs[0].priceNote);
  assert.match(notes[1], /^The page did not ask for the WETH price at this block: .* the nearest read;/);
  const why = compoundFlowTimeline(rows, o).days.flatMap((d) => (d.unsure ?? []).map((u) => u.why));
  assert.equal(
    why[0],
    "left out of the dollar figures: the page did not ask for the WETH price at this block, and read none within 7 days of it.",
  );
  assert.match(why.at(-1), /the WETH price at this block was not read, nor one within 7 days of it\.$/);
  const alone = compoundFlowReplay(rows.slice(0, 1), o);
  assert.match(compoundFocusEvents(alone)[0].legs[0].priceNote, /did not ask for the WETH .*, and read none near it$/);
  assert.equal(
    noTotalWords("Collateral", compoundSideBalances(alone, "e0", "collateral").balances),
    "Collateral. No dollar figure: the page did not ask for the WETH price at this event, and read none near it.",
  );
  const facts = compoundFlowFacts(rp);
  assert.deepEqual([facts.nearest, facts.noFigure, facts.notAsked], [1, 2, 2]);
  const props = { baseSymbol: "USDC", timeline: compoundFlowTimeline(rows, o), asksFor: cometAsksFor("ethereum", 250) };
  assert.match(
    text(CompoundFlowsNote({ ...props, facts })),
    /did not ask for the prices at the block of 2 of those 3 events: /,
  );
  assert.doesNotMatch(text(CompoundFlowsNote({ ...props, facts: { ...facts, notAsked: 0 } })), /did not ask/);
});

test("Compound V2: only the page's whole read marks a row outside it", () => {
  const row = (block, price = null) => ({ block, market: "eth", price });
  const got = { prices: new Map(), none: new Set() };
  const why = (whole) =>
    compoundV2PricedRows([row(1), row(2), row(3, 9)], new Set(["2:eth"]), got, whole).map((r) => r.noPrice);
  assert.deepEqual(why(true), ["unasked", "unread", undefined]);
  assert.deepEqual(why(false), [undefined, "unread", undefined]);
});

test("Morpho: a day past the cap was not asked for, one that failed was not read, one that answered none is neither", () => {
  const rows = [0, 1, 2, 3].map((d) => ({ ts: T0 + d * DAY, block: 100 + d, price: d === 0 ? 5 : null, collDelta: 1 }));
  const wanted = morphoPriceDayBlocks(rows, 2);
  assert.deepEqual(wanted, [102, 103]);
  const day = Math.floor(T0 / DAY);
  assert.deepEqual(
    [...morphoMissedDays(rows, wanted, (b) => b === 103)],
    [
      [day + 1, "unasked"],
      [day + 2, "unread"],
    ],
  );
  assert.equal(morphoMissedDays(rows, wanted, () => true, new Map([[day + 1, 7]])).size, 0);
});

const EMPTY = { days: [], live: { collateralUsd: 0, debtUsd: 0 } };

test("Liquity V1: draws, prices and gas past the cap are counted apart from a failed read", () => {
  const events = [1, 2, 3].map((n) => ({
    id: `e${n}`,
    txHash: `0x0${n}`,
    blockNumber: n,
    timestamp: T0 + n * DAY,
    context: {
      protocol: "liquity-v1",
      data: {
        eventType: n === 1 ? "openTrove" : "adjustTrove",
        collAfter: "10",
        debtAfter: String(2000 + n * 100),
        debtDelta: "100",
      },
    },
  }));
  const flows = (asked) => liquityV1FlowEvents({ events, reads: new Map(), asked, daily: null, surplus: null });
  const f = flows(new Set(["0x01"]));
  assert.equal(f.feesUnread, 3);
  assert.deepEqual(f.notAsked, { fees: 2, prices: 2, gas: 2 });
  assert.deepEqual(flows(null).notAsked, { fees: 0, prices: 0, gas: 0 });
  const said = text(LiquityV1FlowsNote({ ...f, timeline: EMPTY, read: true, daily: false, life: null }));
  for (const noun of ["draws", "events"])
    assert.match(said, new RegExp(`did not ask for the transaction of 2 of those 3 ${noun}: it asks for at most 250 `));
});

test("Liquity V1's gas line reads right for one transaction and for several", () => {
  const say = (unread, notAsked) =>
    text(
      LiquityV1FlowsNote({
        timeline: EMPTY,
        read: true,
        prices: { block: 1, dayClose: 0, nearest: 0 },
        daily: false,
        feesUnread: 0,
        life: null,
        gas: { eth: 0, txs: 4, unread },
        notAsked: { fees: 0, prices: 0, gas: notAsked },
      }),
    );
  assert.match(say(1, 0), /The gas of 1 of the owner's 4 transactions was not read, so no total is given here\.$/);
  assert.match(say(1, 1), /The gas of 1 of .* was not read, .* The page did not ask for that transaction: /);
  assert.match(say(3, 2), /The gas of 3 of .* was not read, .* did not ask for 2 of those 3 transactions: /);
});

test("Compound V2 keeps the reason of the rows it did ask about", () => {
  const facts = { priced: 5, nearest: 10, nearestWhy: "stored", ethEra: 0, sums: {}, fixed: [], between: "store" };
  const say = (notAsked) => text(CompoundV2FlowsNote({ facts: { ...facts, notAsked } }));
  assert.match(say(0), /^•?\s*10 events with no price recorded at their blocks take the nearest price on their market/);
  assert.match(say(3), /with no price recorded or asked for at their blocks .* 3 of those 10 events/);
  assert.match(say(10), /10 events not priced at their blocks .* any of those 10 events/);
});

// Each family at its limit, and one past it.
const many = (n, data, protocol) =>
  Array.from({ length: n }, (_, i) => ({
    id: `e${i}`,
    txHash: `0x${String(i).padStart(64, "0")}`,
    blockNumber: 1000 + i,
    timestamp: T0 + i * DAY,
    flows: [],
    context: { protocol, data: data(i) },
  }));
const LIMITS = {
  "Compound V3": [
    COMPOUND_PRICE_READS,
    250,
    (n) => {
      const events = many(
        n,
        () => ({ eventType: "supply", assetSymbol: "USDC", assetsDelta: "1", isBase: true }),
        "compound",
      );
      const asked = new Set(compoundPriceBlocks(compoundFlowEvents(events, "0xb", 6)));
      return compoundFlowEvents(events, "0xb", 6, null, null, asked).filter((e) => e.notAsked).length;
    },
  ],
  "Compound V2": [
    COMPOUND_V2_PRICE_PAIRS,
    400,
    (n) => {
      const events = many(
        n,
        () => ({ eventType: "mint", market: "eth", marketSymbol: "ETH", side: "supply" }),
        "compound-v2",
      );
      const got = { prices: new Map(), none: new Set() };
      const asked = new Set(compoundV2PricePairs(events, new Map()));
      const rows = compoundV2PricedRows(compoundV2FlowRows(events, null), asked, got, true);
      return rows.filter((r) => r.noPrice === "unasked").length;
    },
  ],
  ...Object.fromEntries(
    [
      ["Morpho", MORPHO_PRICE_DAYS, 250],
      ["Lido Lend", LIDO_LEND_FLOW_PRICE_DAYS, 12],
    ].map(([name, cap, limit]) => [
      name,
      [
        cap,
        limit,
        (n) => {
          const rows = Array.from({ length: n }, (_, i) => ({ ts: T0 + i * DAY, block: i, price: null, collDelta: 1 }));
          const missed = morphoMissedDays(rows, morphoPriceDayBlocks(rows, cap), () => false);
          assert.equal(missed.size, n);
          return [...missed.values()].filter((m) => m === "unasked").length;
        },
      ],
    ]),
  ),
  "Liquity V1": [
    LIQUITY_V1_RECEIPT_READS,
    250,
    (n) => {
      const events = many(
        n,
        (i) => ({
          eventType: i ? "adjustTrove" : "openTrove",
          collAfter: "10",
          debtAfter: String(2000 + i * 100),
          debtDelta: "100",
        }),
        "liquity-v1",
      );
      const asked = new Set(liquityV1FlowTxs(events));
      const f = liquityV1FlowEvents({ events, reads: new Map(), asked, daily: null, surplus: null });
      assert.equal(f.feesUnread, n);
      assert.deepEqual(f.notAsked, { fees: f.notAsked.fees, prices: f.notAsked.fees, gas: f.notAsked.fees });
      return f.notAsked.fees;
    },
  ],
};
for (const [name, [cap, limit, left]] of Object.entries(LIMITS))
  test(`${name}: nothing is left out at ${limit}, and one is at ${limit + 1}`, () => {
    assert.equal(cap, limit);
    assert.equal(left(limit), 0);
    assert.equal(left(limit + 1), 1);
  });
