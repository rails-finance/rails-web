// "Against holding" (rails-ops ui-jobs 976): every token into a position and
// every token out of it or still in it, each at today's price; result =
// (out + still in) − in, counted from the owner's side. A liquidation or a
// redemption is another party's act and counts only through the balances. No
// result where a counted token has no price or the position changed owner.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!existsSync(fileURLToPath(url)) || statSync(fileURLToPath(url)).isDirectory()) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { againstHolding, againstHoldingReceipt, signedDollars } = await import(ROOT + "lib/shared/against-holding.ts");
const { aaveV4AgainstHolding, aaveV4SharesMatch } = await import(ROOT + "lib/aave-v4/against-holding.ts");
const { liquityAgainstHolding } = await import(ROOT + "lib/liquity/against-holding.ts");

const reserve = (o) => ({
  supplied: 0,
  withdrawn: 0,
  borrowed: 0,
  repaid: 0,
  liquidatedDebt: 0,
  liquidatedCollateral: 0,
  liquidationCount: 0,
  eventCount: 0,
  debtSeries: [],
  peakDebt: 0,
  peakDebtTimestamp: 0,
  peakSupply: 0,
  flowEvents: [],
  withdrawnUsd: 0,
  repaidUsd: 0,
  liquidatedDebtUsd: 0,
  liquidatedCollateralUsd: 0,
  ...o,
});

// The Aave V4 example (Main spoke, 0xdc48…6be84): 2.8127 WETH supplied,
// 3,000 USDT borrowed, the debt cleared by a liquidation that seized most of
// the WETH, 0.3053 WETH still supplied.
const EXAMPLE = [
  reserve({
    symbol: "WETH",
    supplied: 2.8127,
    liquidatedCollateral: 2.5074,
    currentSupplied: 0.3053,
    currentBorrowed: 0,
  }),
  reserve({ symbol: "USDT", borrowed: 3000, liquidatedDebt: 3004.12, currentSupplied: 0, currentBorrowed: 0 }),
];
const PRICES = { WETH: 1321, USDT: 1 };
const v4 = (reserves, over = {}) =>
  aaveV4AgainstHolding({
    reserves,
    priceOf: (s) => PRICES[s] ?? null,
    sourceOf: () => "iaave-oracle",
    priceBlock: 24_000_000,
    pricedAt: 1_796_486_400,
    historyComplete: true,
    sharesMatch: true,
    ...over,
  });

test("the Aave V4 example comes to about −$312 at ETH $1,321", () => {
  const r = v4(EXAMPLE);
  assert.ok(r);
  const weth = r.tokens.find((t) => t.symbol === "WETH");
  const usdt = r.tokens.find((t) => t.symbol === "USDT");
  // The seized WETH never reached the owner: only what was put in and what
  // is still held count.
  assert.equal(Number(weth.net.toFixed(6)), -2.5074);
  // The liquidator's repayment is not the owner's: the 3,000 USDT borrowed
  // stays with the owner.
  assert.equal(usdt.net, 3000);
  const fig = againstHoldingReceipt(r);
  assert.equal(fig.usd, -312.28);
  assert.equal(fig.dollars, -312);
  assert.equal(signedDollars(fig.dollars), "−$312");
  // The receipt lists each token's net amount × price and the read's time.
  const labels = fig.prov.inputs.map((i) => i.label);
  assert.ok(labels.includes("WETH amount") && labels.includes("USDT amount"));
  assert.equal(fig.prov.inputs.find((i) => i.label === "WETH amount").value, "−2.5074 WETH");
  assert.match(fig.prov.summary, /block 24,000,000/);
  assert.match(fig.prov.summary, /read on \d+ \w+ 2026, \d\d:\d\d UTC/);
  assert.ok(fig.prov.source.timestamp);
});

test("a liquidation's amounts change nothing but through the balances", () => {
  const more = EXAMPLE.map((r) => ({ ...r, liquidatedDebt: r.liquidatedDebt * 2 }));
  assert.equal(againstHoldingReceipt(v4(more)).usd, -312.28);
});

test("Aave V4: no line where a token has no price, the history is cut, or the balances are unread", () => {
  assert.equal(v4(EXAMPLE, { priceOf: (s) => (s === "USDT" ? null : 1321) }), null);
  assert.equal(v4(EXAMPLE, { historyComplete: false }), null);
  const unread = EXAMPLE.map((r) => ({ ...r, currentSupplied: undefined, currentBorrowed: undefined }));
  assert.equal(v4(unread), null);
  // The overlay did not answer, or its shares are not the last events'.
  assert.equal(v4(EXAMPLE, { sharesMatch: false }), null);
  // A reserve whose flows net to nothing, unread: its interest is unknown.
  const zero = [...EXAMPLE, reserve({ symbol: "USDT2", supplied: 1, withdrawn: 1 })];
  assert.equal(v4(zero, { priceOf: () => 1 }), null);
});

// ── Aave V4: the head's shares against the last events' ─────────────────────

// The spoke's reserve ids in these cases: one asset on two hubs is two ids.
const ID = { WETH: 0, USDT: 1, DAI: 2, "USDC core": 3, "USDC prime": 4 };
let m = 0;
const v4ev = (eventType, data = {}, raw = {}) => {
  const d = { eventType, reserveSymbol: "WETH", hub: "core", raw, ...data };
  const key = (sym) => (sym === "USDC" ? `USDC ${d.hub}` : sym);
  return {
    id: `v4_${++m}`,
    blockNumber: 24_000_000 + m,
    timestamp: 1_781_568_000 + m * 3600,
    txHash: `0x${m.toString(16).padStart(64, "0")}`,
    context: {
      protocol: "aave-v4",
      data: {
        reserveId: ID[key(d.reserveSymbol)],
        ...(d.collateralSymbol ? { collateralReserveId: ID[d.collateralSymbol] } : {}),
        ...d,
      },
    },
  };
};
const headRow = (key, supplied, drawn) => ({
  reserveId: ID[key],
  suppliedSharesRaw: supplied,
  drawnSharesRaw: drawn,
});

test("Aave V4: the head's shares must equal the last events'", () => {
  const events = [
    v4ev("supply", {}, { supplySharesAfter: "1000", drawnSharesAfter: "0" }),
    v4ev("borrow", { reserveSymbol: "USDT" }, { supplySharesAfter: "0", drawnSharesAfter: "3000" }),
  ];
  assert.equal(aaveV4SharesMatch(events, [headRow("WETH", "1000", "0"), headRow("USDT", "0", "3000")]), true);
  // The interest grows the balances, never the shares: a row the head leaves
  // out holds none.
  assert.equal(aaveV4SharesMatch([events[0]], [headRow("WETH", "1000", "0")]), true);
  // An api from before the fields: no line.
  assert.equal(aaveV4SharesMatch(events, [{ reserveId: 0 }, headRow("USDT", "0", "3000")]), false);
  // An event or a head row with no reserve id: no line.
  const noId = v4ev("supply", {}, { supplySharesAfter: "1000" });
  delete noId.context.data.reserveId;
  assert.equal(aaveV4SharesMatch([noId], [headRow("WETH", "1000", "0")]), false);
  assert.equal(aaveV4SharesMatch([events[0]], [{ suppliedSharesRaw: "1000", drawnSharesRaw: "0" }]), false);
  // A share figure that is not an integer: no line, no throw.
  assert.equal(aaveV4SharesMatch([events[0]], [headRow("WETH", "1000.5", "0")]), false);
  // An event that moved shares and states none: no line.
  assert.equal(aaveV4SharesMatch([v4ev("supply")], [headRow("WETH", "1000", "0")]), false);
  // A reserve the head holds and no event names: the index lags.
  assert.equal(aaveV4SharesMatch([events[0]], [headRow("WETH", "1000", "0"), headRow("DAI", "5", "0")]), false);
});

test("Aave V4: the example's events, as the index serves them", () => {
  // Each supply states only its supply shares and each borrow its drawn
  // shares; the liquidation states both (0xdc48…6be84, Main).
  const events = [
    v4ev("supply", {}, { supplySharesAfter: "2802052134745742791" }),
    v4ev("borrow", { reserveSymbol: "USDT" }, { drawnSharesAfter: "1981420201" }),
    v4ev("borrow", { reserveSymbol: "USDT" }, { drawnSharesAfter: "2971021793" }),
    v4ev(
      "liquidation",
      { reserveSymbol: "USDT", collateralSymbol: "WETH" },
      { supplySharesAfter: "301674170447946775", drawnSharesAfter: "0" },
    ),
  ];
  // The head holds the WETH left and no USDT row.
  assert.equal(aaveV4SharesMatch(events, [headRow("WETH", "301674170447946775", "0")]), true);
  assert.equal(aaveV4SharesMatch(events, [headRow("WETH", "301674170447946776", "0")]), false);
});

test("Aave V4: one asset on two hubs is two reserves", () => {
  // USDC supplied on prime and on core; prime withdrawn on chain alone, and
  // the head drops prime's row. By symbol the core row would pass for both.
  const events = [
    v4ev("supply", { reserveSymbol: "USDC", hub: "prime" }, { supplySharesAfter: "5000" }),
    v4ev("supply", { reserveSymbol: "USDC", hub: "core" }, { supplySharesAfter: "7000" }),
  ];
  assert.equal(
    aaveV4SharesMatch(events, [headRow("USDC prime", "5000", "0"), headRow("USDC core", "7000", "0")]),
    true,
  );
  assert.equal(aaveV4SharesMatch(events, [headRow("USDC core", "7000", "0")]), false);
});

test("Aave V4: a 0.4 WETH deposit the index has not caught", () => {
  // A 1 WETH position six months old, then 0.4 WETH more on chain alone.
  const events = [v4ev("supply", {}, { supplySharesAfter: "1000000000000000000", drawnSharesAfter: "0" })];
  assert.equal(aaveV4SharesMatch(events, [headRow("WETH", "1390000000000000000", "0")]), false);
});

test("Aave V4: a missed withdrawal on a reserve with cycled volume", () => {
  // 50 WETH in and out many times, 1 WETH left, then 0.3 out on chain alone.
  const events = [];
  for (let i = 0; i < 10; i++) {
    events.push(v4ev("supply", {}, { supplySharesAfter: "5900000000000000000", drawnSharesAfter: "0" }));
    events.push(v4ev("withdraw", {}, { supplySharesAfter: "980000000000000000", drawnSharesAfter: "0" }));
  }
  assert.equal(aaveV4SharesMatch(events, [headRow("WETH", "980000000000000000", "0")]), true);
  assert.equal(aaveV4SharesMatch(events, [headRow("WETH", "690000000000000000", "0")]), false);
});

test("Aave V4: interest left after the principal nets to nothing draws a line", () => {
  // 1 WETH supplied and 1 withdrawn; 0.05 WETH of interest still held.
  const events = [
    v4ev("supply", {}, { supplySharesAfter: "1000000000000000000", drawnSharesAfter: "0" }),
    v4ev("withdraw", {}, { supplySharesAfter: "47600000000000000", drawnSharesAfter: "0" }),
  ];
  const head = [headRow("WETH", "47600000000000000", "0")];
  assert.equal(aaveV4SharesMatch(events, head), true);
  const r = v4([reserve({ symbol: "WETH", supplied: 1, withdrawn: 1, currentSupplied: 0.05, currentBorrowed: 0 })], {
    sharesMatch: aaveV4SharesMatch(events, head),
  });
  // +0.05 WETH at $1,321.
  assert.equal(againstHoldingReceipt(r).usd, 66.05);
});

test("no line where the position changed owner", () => {
  const input = {
    flows: [{ symbol: "WETH", amount: 1, dir: "in", by: "owner" }],
    now: [{ symbol: "WETH", amount: 1, side: "held" }],
    prices: { WETH: { usd: 2000, note: "x" } },
    pricedAt: null,
    ownerChanged: true,
  };
  assert.equal(againstHolding(input), null);
  assert.ok(againstHolding({ ...input, ownerChanged: false }));
  // Held what was put in: nothing gained or lost, and nothing to list.
  assert.equal(againstHoldingReceipt(againstHolding({ ...input, ownerChanged: false })), null);
});

// ── Liquity V2 ──────────────────────────────────────────────────────────────

let n = 0;
const ev = (o) => ({
  id: `e_${++n}`,
  block: 20_000_000 + n,
  ts: 1_750_000_000 + n * 86_400,
  kind: "owner",
  collOp: 0,
  debtOp: 0,
  upfrontFee: 0,
  collFromRedist: 0,
  debtFromRedist: 0,
  surplus: 0,
  price: 2000,
  rate: 5,
  fee: 0,
  ...o,
});
const lq = (events, over = {}) =>
  liquityAgainstHolding({
    events,
    collSymbol: "WETH",
    debtSymbol: "BOLD",
    live: null,
    open: false,
    collPrice: { usd: 2500, note: "WETH / USD" },
    surplusClaimed: false,
    gasComp: { symbol: "WETH", amount: 0.0375, price: { usd: 2500, note: "WETH / USD" } },
    ownerChanged: false,
    pricedAt: "page",
    ...over,
  });
const live = (coll, debt, o = {}) => ({ coll, debt, collRedist: 0, debtRecorded: debt, batched: false, ...o });

test("Liquity V2: open, borrow, repay, close leaves the interest and fees", () => {
  const events = [
    // Open: 10 WETH, 10,000 BOLD borrowed, a 50 BOLD upfront fee.
    ev({ collAfter: 10, debtAfter: 10_050, collOp: 10, debtOp: 10_000, upfrontFee: 50 }),
    // Borrow 2,000 more: 30 interest, a 10 fee.
    ev({ collAfter: 10, debtAfter: 12_090, debtOp: 2000, upfrontFee: 10 }),
    // Repay 5,000: 20 interest.
    ev({ collAfter: 10, debtAfter: 7110, debtOp: -5000 }),
    // Close: 15 interest, all repaid, the WETH back.
    ev({ collAfter: 0, debtAfter: 0, collOp: -10, debtOp: -7125 }),
  ];
  const r = lq(events);
  const fig = againstHoldingReceipt(r);
  // The WETH came back whole: only the BOLD's interest and fees remain.
  assert.deepEqual(
    r.tokens.map((t) => [t.symbol, Number(t.net.toFixed(6))]),
    [
      ["WETH", 0],
      ["BOLD", -125],
    ],
  );
  assert.equal(fig.usd, -125);
  // The debt token is counted at its $1 face, a definition.
  assert.ok(fig.prov.inputs.find((i) => i.label === "BOLD price").definition);
});

test("Liquity V2: an open Trove counts its live balances", () => {
  const events = [ev({ collAfter: 10, debtAfter: 10_050, collOp: 10, debtOp: 10_000, upfrontFee: 50 })];
  // No live read: no line.
  assert.equal(lq(events, { open: true }), null);
  const r = lq(events, { open: true, live: live(10, 10_080, { debtRecorded: 10_050 }) });
  // −80 BOLD (fee and interest), WETH even.
  const fig = againstHoldingReceipt(r);
  assert.equal(fig.usd, -80);
  assert.match(fig.prov.summary, /read with this page/);
  // The amounts are worked out, not read.
  assert.equal(fig.prov.inputs.find((i) => i.label === "BOLD amount").kind, "derived");
  // BOLD at a price the page read.
  const curve = { usd: 0.9985, note: "BOLD / USD: the Curve pool at block 1" };
  const atCurve = againstHoldingReceipt(
    lq(events, { open: true, live: live(10, 10_080, { debtRecorded: 10_050 }), debtPrice: curve }),
  );
  assert.equal(atCurve.usd, -79.88);
  // One row names a block and one does not: the summary says each row states it.
  assert.match(atCurve.prov.summary, /each price as its row states it/);
  assert.doesNotMatch(atCurve.prov.summary, /block its row names/);
  assert.equal(atCurve.prov.inputs.find((i) => i.label === "BOLD price").definition, undefined);
});

test("Liquity V2: no line where the chain is ahead of the index", () => {
  const events = [ev({ collAfter: 10, debtAfter: 10_050, collOp: 10, debtOp: 10_000, upfrontFee: 50 })];
  // 2 WETH added that the index has not caught.
  assert.equal(lq(events, { open: true, live: live(12, 10_080, { debtRecorded: 10_050 }) }), null);
  // A repayment the index has not caught.
  assert.equal(lq(events, { open: true, live: live(10, 5_030, { debtRecorded: 5_000 }) }), null);
  // Closed on chain, open in the index.
  assert.equal(lq(events, { open: true, live: live(0, 0) }), null);
});

test("Liquity V2: a batch member stands on its batch debt shares", () => {
  const events = [
    ev({ collAfter: 10, debtAfter: 10_050, collOp: 10, debtOp: 10_000, upfrontFee: 50, batchSharesAfter: "9800" }),
  ];
  const batched = (shares, debt) => live(10, debt, { debtRecorded: debt - 20, batched: true, batchShares: shares });
  // The batch's recorded debt moved with the batch; the shares did not.
  assert.ok(lq(events, { open: true, live: batched("9800", 10_090) }));
  // A borrow the index has not caught adds shares.
  assert.equal(lq(events, { open: true, live: batched("10780", 11_090) }), null);
  // A repayment smaller than the interest since takes shares away.
  assert.equal(lq(events, { open: true, live: batched("9790", 10_085) }), null);
  // No shares in the live read (an api from before the field): no line.
  assert.equal(lq(events, { open: true, live: live(10, 10_090, { batched: true }) }), null);
  // The last row states no shares (an applyPendingDebt row, whose shares are
  // the view's estimate): no line.
  const unstated = [events[0], ev({ kind: "other", collAfter: 10, debtAfter: 10_070, batchSharesAfter: undefined })];
  delete unstated[1].batchSharesAfter;
  assert.equal(lq(unstated, { open: true, live: batched("9800", 10_090) }), null);
  // A share figure that is not an integer: no line, no throw.
  assert.equal(lq(events, { open: true, live: batched("9800.5", 10_090) }), null);
});

test("Liquity V2: a redistribution counts through the balances", () => {
  const events = [
    ev({ collAfter: 10, debtAfter: 10_000, collOp: 10, debtOp: 10_000 }),
    // A liquidated neighbour's collateral and debt, applied at a touch.
    ev({ kind: "other", collAfter: 10.5, debtAfter: 10_800, collFromRedist: 0.5, debtFromRedist: 800 }),
  ];
  // Pending since: 0.2 WETH and 300 BOLD more.
  const r = lq(events, { open: true, live: live(10.7, 11_100, { collRedist: 0.2, debtRecorded: 10_800 }) });
  // WETH: 10.7 held less 10 put in → +0.7 at $2,500; BOLD: 10,000 out less
  // 11,100 owed → −1,100.
  assert.equal(againstHoldingReceipt(r).usd, 650);
});

test("Liquity V2: a zombie Trove keeps its leftover collateral", () => {
  const events = [
    ev({ collAfter: 10, debtAfter: 10_000, collOp: 10, debtOp: 10_000 }),
    // A redemption takes the whole debt for 4 WETH at $2,500.
    ev({ kind: "redemption", collAfter: 6, debtAfter: 0, collOp: -4, debtOp: -10_000 }),
  ];
  const r = lq(events, { open: true, live: live(6, 0), collPrice: { usd: 3000, note: "WETH / USD" } });
  // WETH: 6 held less 10 put in → −4 at $3,000; BOLD: +10,000.
  assert.equal(againstHoldingReceipt(r).usd, -2000);
});

test("Liquity V2: a redemption counts through the balances at today's price", () => {
  const events = [
    ev({ collAfter: 10, debtAfter: 10_050, collOp: 10, debtOp: 10_000, upfrontFee: 50 }),
    // A redeemer takes 1 WETH for 2,000 BOLD of debt at $2,000.
    ev({ kind: "redemption", collAfter: 9, debtAfter: 8050, collOp: -1, debtOp: -2000 }),
    ev({ collAfter: 0, debtAfter: 0, collOp: -9, debtOp: -8050 }),
  ];
  const r = lq(events);
  // WETH: 10 in, 9 out → −1 at $2,500. BOLD: 10,000 out, 8,050 in → +1,950.
  assert.equal(againstHoldingReceipt(r).usd, -550);
});

test("Liquity V2: a liquidation keeps the surplus and loses the gas compensation", () => {
  const events = [
    ev({ collAfter: 10, debtAfter: 15_000, collOp: 10, debtOp: 15_000 }),
    ev({ kind: "liquidation", collAfter: 0, debtAfter: 0, collOp: -10, debtOp: -15_000, surplus: 0.5 }),
  ];
  // WETH: 10 + 0.0375 in, 0.5 surplus claimable → −9.5375 at $2,500;
  // BOLD: 15,000 out → +15,000.
  assert.equal(againstHoldingReceipt(lq(events)).usd, -8843.75);
  // Claimed, the surplus is out to the owner: the same figure.
  assert.equal(againstHoldingReceipt(lq(events, { surplusClaimed: true })).usd, -8843.75);
  // A family with no gas compensation: −9.5 WETH and +15,000 BOLD.
  assert.equal(againstHoldingReceipt(lq(events, { gasComp: null })).usd, -8750);
  // No WETH price for the gas compensation on another branch: no line.
  assert.equal(
    lq(events, {
      collSymbol: "rETH",
      collPrice: { usd: 2800, note: "rETH" },
      gasComp: { symbol: "WETH", amount: 0.0375, price: null },
    }),
    null,
  );
});

test("Liquity V2: no line on a Trove that changed hands or has no price", () => {
  const events = [ev({ collAfter: 10, debtAfter: 10_000, collOp: 10, debtOp: 10_000 })];
  assert.ok(lq(events, { open: true, live: live(10, 10_000) }));
  assert.equal(lq(events, { ownerChanged: true, open: true, live: live(10, 10_000) }), null);
  assert.equal(lq(events, { collPrice: null, open: true, live: live(10, 10_000) }), null);
});

test("the receipt says what the figure is, in words with no values", async () => {
  const { againstHoldingNote } = await import(ROOT + "lib/shared/against-holding.ts");
  const { says, working } = againstHoldingNote();
  assert.match(says, /made or lost against keeping/);
  assert.doesNotMatch(says + working, /\d/);
});
