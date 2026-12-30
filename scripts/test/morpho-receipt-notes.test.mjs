// The words a Morpho Blue figure's receipt opens with (rails-ops ui-jobs 1242,
// lib/morpho/receipt-notes.ts): each is full sentences with no value in them,
// keeps to Morpho's terms, and is on some figure; a note picked by a case is
// picked by the condition its figure uses. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import * as NOTES from "../../lib/morpho/receipt-notes.ts";
import * as SHARED from "../../lib/shared/event-notes.ts";

registerAppResolver();

const root = new URL("../../", import.meta.url);
const sources = ["lib/morpho", "components/protocol/morpho", "components/wallet/tables"]
  .flatMap((dir) =>
    readdirSync(new URL(dir, root), { withFileTypes: true })
      .filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && f.name !== "receipt-notes.ts")
      .map((f) => readFileSync(new URL(`${dir}/${f.name}`, root), "utf8")),
  )
  .join("\n");

const holds = ({ says, working }, at) => {
  assert.match(says, /^[A-Z][^.]*\.( [A-Z][^.]*\.)*$/, `${at}: ${says}`);
  assert.doesNotMatch(`${says} ${working ?? ""}`, /undefined|\s\s|[\d$Σ]|\w\(/, at);
  assert.ok(says.split(/\. /).length <= 2, `${at} runs past two sentences`);
  // Morpho's terms: a position in a market, its oracle, its LLTV, the loan asset.
  assert.doesNotMatch(
    says,
    /\bPool\b|threshold|\baccount's\b|loan token|lltv|\bLTV limit|collateral factor|dollar|\bwallet\b|absorb|Trove/,
    at,
  );
};
const shared = new Set(Object.keys(SHARED.eventNotes("morpho")));

test("every note is one or two sentences in Morpho's terms, and some figure uses it", () => {
  for (const [set, notes] of Object.entries(NOTES).filter(([n]) => n.endsWith("_NOTES")))
    for (const [key, note] of Object.entries(notes)) {
      holds(note, `${set}.${key}`);
      if (set === "MORPHO_EVENT_NOTES" && shared.has(key)) continue;
      assert.ok(sources.includes(`${set}.${key}`), `${set}.${key} is on no figure`);
    }
});

test("the notes built from a case each say something different", () => {
  const all = [];
  for (const when of ["before", "after"]) {
    all.push(NOTES.morphoOwedNote(when), NOTES.morphoPrincipalNote(when));
    for (const metric of ["health factor", "LTV"])
      for (const none of [true, false]) all.push(NOTES.morphoHealthNote(metric, when, none));
  }
  for (const side of ["supplied", "borrowed"])
    for (const of of ["all", "lent", "alike"]) all.push(NOTES.morphoBookNote(side, of));
  for (const n of all) holds(n, n.says);
  assert.equal(new Set(all.map((n) => n.says)).size, all.length);
});

const coords = { marketId: "0x1", blockNumber: 100 };

test("an event's figures pick their words by the case they draw", async () => {
  const P = await import("../../lib/morpho/event-provenance.ts");
  const E = NOTES.MORPHO_EVENT_NOTES;
  const N = NOTES.MORPHO_POSITION_NOTES;
  assert.equal(P.assetsDeltaProv("WETH", "collateral", coords, "liquidation").words, E.seized);
  assert.equal(P.assetsDeltaProv("WETH", "collateral", coords, "supply_collateral").words, E.heldMoved);
  assert.equal(P.assetsDeltaProv("USDC", "loan", coords, "repay").words, E.owedMoved);
  assert.equal(P.assetsDeltaProv("USDC", "loan", coords, "supply").words, undefined);

  const going = P.atBlockOraclePriceProv("WETH", "USDC", coords, "2000", 99);
  assert.equal(going.words, E.priceBefore);
  assert.match(going.verify.text, /block 99 /);
  assert.match(going.summary, /end of block 99/);
  assert.match(going.inputs[0].note, /block 99$/);
  const at = P.atBlockOraclePriceProv("WETH", "USDC", coords, "2000");
  assert.equal(at.words, E.priceAt);
  assert.match(at.verify.text, /block 100 /);

  const vals = { collateral: "1", debt: "0", price: "2000", priceBlock: 99, lltv: 0.86 };
  const none = P.morphoHealthAtEventProv("LTV", "after", "WETH", "USDC", coords, { ...vals, noDebt: true });
  assert.match(none.words.says, /owed nothing/);
  assert.equal(none.formula, undefined);
  assert.ok(P.morphoHealthAtEventProv("LTV", "after", "WETH", "USDC", coords, { ...vals, debt: "9" }).formula);

  const index = { block: 90, readAt: "2026-01-01T00:00:00Z", atHead: false, stale: false };
  const debt = (i) => P.morphoCurrentDebtProv("USDC", "1", "2", "3", coords, i).words;
  assert.equal(debt(undefined), N.owed);
  assert.equal(debt({ ...index, atHead: true }), N.owed);
  assert.equal(debt(index), N.owedToRead);
  assert.equal(debt({ ...index, stale: true }), N.owedToRead);
  assert.equal(P.morphoPeakOwedProv("USDC", coords).words, N.peakOwed);
  for (const p of [P.morphoPeakOwedProv("USDC", coords, 1.6e9), P.morphoPeakCollateralProv("WETH", coords, 1.6e9)])
    assert.match(p.words.says, / since it was last opened, taken after /);
});

test("a change in the debt, and a principal, carry the values their formulas name", async () => {
  const P = await import("../../lib/morpho/event-provenance.ts");
  const row = P.debtChangeProv("USDC", coords, { debtAfter: "70.5", debtBefore: "100" });
  assert.deepEqual(
    row.inputs.slice(0, 2).map((i) => `${i.label}: ${i.value}`),
    ["debt after: 70.5 USDC", "debt before: 100 USDC"],
  );
  assert.equal(P.debtChangeProv("USDC", coords, { debtAfter: "70.5" }).inputs[1].value, "—");
  const before = P.borrowedBeforeProv("USDC", coords, { after: "50", change: "-10" });
  assert.deepEqual(
    before.inputs.slice(0, 2).map((i) => i.value),
    ["50", "-10"],
  );
});

test("a market's receipts say which markets they add up, and work out from their rows", async () => {
  const P = await import("../../lib/morpho/markets-provenance.ts");
  const { rateAtTargetYearly, adaptiveBorrowRate } = await import("../../lib/morpho/adaptive-curve.ts");
  const c = { blockNumber: 100, loanSymbol: "USDC" };
  assert.deepEqual(P.morphoGroupTotalProv("supplied", c).words, NOTES.morphoBookNote("supplied", "all"));
  assert.deepEqual(P.morphoGroupTotalProv("borrowed", c, 3).words, NOTES.morphoBookNote("borrowed", "lent"));
  const value = (p, label) => p.inputs.find((i) => i.label === label).value;
  const num = (p, label) => parseFloat(value(p, label).replace(/,/g, "").replace("−", "-"));

  const of = { totalSupply: 200, totalBorrow: 50, amountsTrusted: true };
  const free = P.morphoMarketLiquidityProv(c, P.sized(of));
  assert.equal(num(free, "totalSupplyAssets") - num(free, "totalBorrowAssets"), 150);
  const unknown = P.morphoUtilizationProv(c, P.sized({ ...of, amountsTrusted: false }));
  assert.equal(value(unknown, "totalSupplyAssets"), "—");
  assert.match(unknown.inputs[0].note, /decimals are not known/);

  // The rate at target from its rows is the rate the page draws.
  const t = { stored: "1268391679", settledUtilisation: 0.5, elapsed: 86400 };
  const r = P.morphoRateAtTargetProv(c, t);
  const YEAR = 31_536_000;
  const worked = (num(r, "rateAtTarget") / 1e18) * YEAR * Math.exp((50 / YEAR) * num(r, "err") * num(r, "elapsed"));
  const drawn = rateAtTargetYearly(t.stored, t.settledUtilisation, t.elapsed);
  assert.ok(Math.abs(worked / drawn - 1) < 1e-6, `${worked} ${drawn}`);

  const u = 0.95;
  const curve = P.morphoCurveProv(c, { rateAtTarget: 0.04, utilisation: u });
  const at = (num(curve, "u") - 90) / 10;
  assert.ok(Math.abs((num(curve, "rateAtTarget") / 100) * (1 + 3 * at) - adaptiveBorrowRate(0.04, u)) < 1e-9);
  assert.equal(value(P.morphoLiquidationIncentiveProv(c, 0.86), "lltv"), "0.86");
});

test("the feeds' age says the oldest only where there are several", async () => {
  const P = await import("../../lib/morpho/position-provenance.ts");
  const feed = {
    slot: "BASE_FEED_1",
    address: "0x1",
    description: "A",
    decimals: 8,
    answer: "1",
    roundId: "1",
    updatedAt: 1,
  };
  const of = (feeds) =>
    P.oracleFeedAgeProv({ feeds, publishedAt: 1, readTimestamp: 2, oracle: "0x2", block: 1, lane: "l" }).words;
  assert.equal(of([feed]), NOTES.MORPHO_MARKET_NOTES.priceAge);
  assert.equal(of([feed, feed]), NOTES.MORPHO_MARKET_NOTES.priceAgeOldest);
});

test("a liquidation's price is said to give the seized amount only where it does", async () => {
  const { morphoLiquidationPrice, morphoHealthMove } = await import("../../lib/morpho/use-market-at-block.ts");
  const P = await import("../../lib/morpho/event-provenance.ts");
  const ctx = (over) => ({
    eventType: "liquidation",
    assetsDelta: "-1",
    loanRepaid: "2000",
    collateralAfter: "0",
    debtBefore: "2000",
    debtAfter: "0",
    ...over,
  });
  const side = (block, price) => ({ block, price, priceExact: String(price), timestamp: 1 });
  const read = (prev, at) => ({ status: "ok", lif: 1.05, lltv: 0.86, prev: side(99, prev), at: side(100, at) });
  const used = (c, r) => morphoLiquidationPrice(c, r, 100);
  const says = (u) => P.liqPriceUsedProv("WETH", "USDC", coords, u.exact, u.block, u.gives).summary;

  // 2,000 repaid × 1.05 ÷ 1 seized is a price of 2,100.
  const own = used(ctx(), read(2500, 2100));
  assert.equal(own.gives, "seized");
  assert.match(says(own), /the liquidation's block\. It reproduces the seized amount/);
  const earlier = used(ctx(), read(2100, 2500));
  assert.deepEqual([earlier.gives, earlier.block], ["seized", 99]);
  assert.match(says(earlier), /this earlier price is the one that reproduces/);

  // The collateral ran out and was worth less than the debt cleared.
  const short = used(ctx(), read(1500, 1400));
  assert.deepEqual([short.gives, short.block], ["written-off", 100]);
  assert.match(says(short), /does not give the seized amount, because part of that debt was written off as bad debt\./);
  // Collateral is left, or the seizure was worth more: no bad debt to name.
  for (const u of [used(ctx({ collateralAfter: "3" }), read(1500, 1400)), used(ctx(), read(3000, 2900))]) {
    assert.equal(u.gives, "other");
    assert.match(says(u), /does not give the seized amount\./);
    assert.doesNotMatch(says(u), /written off/);
  }
  // With no read there is nothing to say either way.
  const stored = used(ctx({ oraclePriceAtBlock: { loanPerCollateral: 1400, block: 100 } }), { status: "miss" });
  assert.equal(stored.gives, undefined);
  assert.doesNotMatch(says(stored), /seized amount/);

  const health = (r) => {
    const m = morphoHealthMove(ctx(), r, 100);
    return P.morphoHealthAtEventProv("LTV", "before", "WETH", "USDC", coords, {
      collateral: "1",
      debt: "2000",
      price: m.price,
      priceBlock: m.priceBlock,
      lltv: m.lltv,
      liquidation: m.liquidationPrice,
      gives: m.gives,
    }).summary;
  };
  // The event's words name the call's price only where it gives the seized amount.
  const { morphoEventProse } = await import("../../lib/morpho/event-prose.ts");
  const prose = (r, over) => {
    const all = { ...ctx(over), side: "collateral", collateralSymbol: "WETH", loanSymbol: "USDC", borrowedAfter: "0" };
    const p = morphoEventProse({ ctx: all, read: r, blockNumber: 100 });
    return JSON.stringify(p);
  };
  assert.match(prose(read(2500, 2100)), /At the oracle price the call ran on, /);
  assert.doesNotMatch(prose(read(2500, 2100)), /price at this block/);
  assert.match(prose(read(1500, 1400)), /At the oracle price at this block, /);
  assert.match(prose(read(1500, 1400)), /below 1 at the oracle price at this block/);
  assert.doesNotMatch(prose(read(1500, 1400)), /the call ran on/);
  // With no read, as in a copy made before it lands: the index's price is the
  // call's only where it settled on the block before.
  const kept = (block) => prose({ status: "miss" }, { oraclePriceAtBlock: { loanPerCollateral: 1400, block } });
  assert.match(kept(100), /At the oracle price at this block, /);
  assert.match(kept(99), /At the oracle price the call ran on, /);
  assert.match(health(read(2500, 2100)), /reproduces seized/);
  assert.match(health(read(1500, 1400)), /written off as bad debt\. Both sides use that one price/);
});
