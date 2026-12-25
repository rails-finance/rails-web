// The receipts that list what a figure is worked from where the server's
// `inputs=1` answer holds it, and say what they said before where it does not;
// and the forks' prices, whose rule names both feeds. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { untracedInputs } = await import("../../lib/shared/prov-untraced.ts");
const Maker = await import("../../lib/makerdao/event-provenance.ts");
const { makerFlowChanges } = await import("../../lib/makerdao/flows-changes.ts");
const Morpho = await import("../../lib/morpho/event-provenance.ts");
const { debtFieldsOf } = await import("../../lib/sources/api/morpho-timeline.ts");
const { transferProv } = await import("../../lib/lido/provenance.ts");
const { ASYMMETRY_PRICE_GRADES } = await import("../../lib/asymmetry/price-feeds.ts");
const { EBISU_PRICE_GRADES } = await import("../../lib/ebisu/price-feeds.ts");
const { ASYMMETRY_BRANCHES } = await import("../../lib/asymmetry/asset-catalog.ts");
const { EBISU_BRANCHES } = await import("../../lib/ebisu/asset-catalog.ts");
const { forkLiveVocab, gradeWorking } = await import("../../lib/shared/liquity-fork-live-provenance.ts");

const { compoundV2TotalsData, compoundV2TotalsLife } = await import("../../lib/compound-v2/flow-totals.ts");
const { lifeTotals } = await import("../../lib/shared/ctoken-life.ts");
const { sumRows } = await import("../../lib/shared/sum-receipt.ts");

const fixture = (path) => JSON.parse(readFileSync(new URL(`../fixtures/${path}.json`, import.meta.url), "utf8"));
const untraced = (p) => untracedInputs(p.formula, p.inputs);
const raw = (p, label) => BigInt(p.inputs.find((i) => i.label === label).value.replaceAll(",", ""));
const RAY = BigInt(10) ** BigInt(27);

test("a price that takes two feeds is a rule naming both, on every such branch", () => {
  const branches = [
    ...Object.values(ASYMMETRY_BRANCHES).map((b) => ["asymmetry", b.symbol, ASYMMETRY_PRICE_GRADES[b.key]]),
    ...Object.values(EBISU_BRANCHES).map((b) => ["ebisu", b.symbol, EBISU_PRICE_GRADES[b.key]]),
  ];
  let products = 0;
  for (const [fork, key, g] of branches) {
    const v = forkLiveVocab(fork);
    const two = / × /.test(g.formula) && !g.formula.startsWith("min(");
    products += two ? 1 : 0;
    for (const p of [v.forkPriceProv(key, false), v.branchPriceProv(key, false), v.branchPriceProv(key, true)]) {
      assert.ok(p.rule ? !p.formula : p.formula, key);
      if (!two) continue;
      const [a, b] = g.formula.split(",")[0].split(" × ");
      assert.ok(p.rule.startsWith(`${a} multiplied by ${b}`), p.rule);
      assert.match(p.rule, /doesn't hold the two values/);
      // The legs stand without a value, which the receipt check counts.
      assert.ok(p.inputs.length >= 2 && p.inputs.every((i) => i.value == null), key);
    }
  }
  assert.equal(products, 5);
});

test("a price that takes the lowest of several names each", () => {
  const rule = (formula) => gradeWorking({ formula }).rule.split(".")[0];
  assert.equal(rule("min(A/USD × B/A, B/USD)"), "The lower of A/USD × B/A and B/USD");
  assert.equal(rule("min(A, min(B, C))"), "The lowest of A, B and C");
  assert.equal(rule("min(min(A, B), rate(C, 1))"), "The lowest of A, B and rate(C, 1)");
  assert.deepEqual(gradeWorking({ formula: "ETH/USD" }), { formula: "ETH/USD" });
});

test("a closed Compound V2 account's totals carry their dates where the answer has them", () => {
  const t = {
    lines: [["supplied", "eth", 1, 10, 3, 1]],
    life: { from: 1, to: 9e8, reopened: false, borrowed: true, paid: 5, earned: 0, seized: null, liquidations: 1 },
    lineDates: [
      ["supplied", "eth", 1_700_000_000, 1_710_000_000],
      ["withdrawn", "eth", 1_600_000_000, 1_720_000_000],
    ],
    lifeDates: { paid: [1_700_000_000, 1_710_000_000, 4] },
  };
  const { spans } = compoundV2TotalsLife(t);
  assert.deepEqual(
    sumRows(spans.paid).map((r) => r.value),
    ["4", "14 Nov 2023", "9 Mar 2024"],
  );
  assert.deepEqual(
    sumRows(spans.earned).map((r) => r.value),
    ["0", "none"],
  );
  assert.equal(compoundV2TotalsLife({ ...t, lifeDates: undefined }).spans, undefined);
  const data = (x) => compoundV2TotalsData(x, { borrower: false, txs: 3, now: null, words: {} }).depositedSpan;
  const totals = { ...t, priced: { own: 2, nearest: 0, none: 1 }, stories: [], collateralHigh: null };
  assert.deepEqual([data(totals).events, data(totals).first, data(totals).last], [2, 1_700_000_000, 1_710_000_000]);
  assert.equal(data({ ...totals, lineDates: undefined }).first, undefined);
});

test("a last life's totals count the priced events they add", () => {
  const rows = [
    { ts: 10, price: 2, legs: [{ bucket: "p", amount: 1 }] },
    { ts: 20, price: 0, legs: [{ bucket: "p", amount: 1 }], leftOut: "ETH" },
    { ts: 30, price: 3, legs: [{ bucket: "p", amount: 1 }] },
  ];
  const { paid, spans } = lifeTotals(rows, { paid: "p", earned: "e", seized: "s" });
  assert.equal(paid, 5);
  assert.deepEqual(spans.paid, { events: 2, first: 10, last: 30 });
  assert.equal(spans.seized.events, 0);
});

test("MakerDAO's price lists spot, par and mat where the read holds them and they give the price", () => {
  const { ilkAt } = fixture("makerdao-position-page/sample").reads;
  for (const at of Object.values(ilkAt)) {
    const coords = { ilk: "ETH-A", blockNumber: at.block, ilkAt: at };
    for (const p of [
      Maker.eventPriceProv("ETH", coords, at.priceUsd),
      Maker.atBlockPriceProv("ETH", coords, at.priceUsd),
    ]) {
      assert.deepEqual(untraced(p), []);
      const product =
        raw(p, "Vat.ilks(ilk).spot") * raw(p, "Spotter.par") * raw(p, "Spotter.ilks(ilk).mat") * BigInt(1e6);
      assert.equal(Number(product / RAY ** BigInt(3)) / 1e6, at.priceUsd);
      assert.match(p.summary, /divided by RAY and rounded down/);
    }
  }
  const at = Object.values(ilkAt)[0];
  // The price in every digit is each product rounded down, a digit off the unrounded one.
  const last = {
    spotRaw: "2106387310344827586206896551725",
    parRaw: RAY.toString(),
    matRaw: "1450000000000000000000000000",
  };
  const priced = (priceExact) => Maker.eventPriceProv("ETH", { blockNumber: 1, ilkAt: last, priceExact }, 3054.2616);
  assert.equal(priced("3054.261600000000000000000000001").inputs[0].label, "Vat.ilks(ilk).spot");
  const off = priced("3054.261600000000000000000000002");
  assert.equal(off.inputs[0].label, "ETH price");
  assert.doesNotMatch(off.summary, /rounded down/);
  assert.match(off.summary, /give \$3,054\.261600000000000000000000001, which is not the price shown/);
  // A liquidation's stored price is the whole product rounded once, to the places stored.
  const grab = (priceExact) =>
    Maker.atBlockPriceProv("ETH", { blockNumber: 1, ilkAt: last, priceExact }, Number(priceExact));
  const stored = grab("3054.2616000000000000");
  assert.equal(stored.inputs[0].label, "Vat.ilks(ilk).spot");
  assert.match(stored.summary, /rounded to 16 decimal places, as Rails stores it/);
  // A price rounded to whole dollars, or another one, is not the values' price.
  for (const other of ["3054", "3054.27"]) {
    const p = grab(other);
    assert.equal(p.inputs[0].label, "ETH price");
    assert.match(p.summary, /not the price shown, so they are not listed\. Rails stored the price/);
  }
  // Without the three values the receipt says what it said before.
  const without = Maker.eventPriceProv("ETH", { blockNumber: at.block }, at.priceUsd);
  assert.equal(without.inputs[0].label, "ETH price");
  assert.doesNotMatch(without.summary, /not listed|rounded/);
  // Another price than the three give, or a null mat, lists the price alone.
  for (const [ilk, price] of [
    [at, at.priceUsd + 1],
    [{ ...at, matRaw: null }, at.priceUsd],
  ])
    assert.equal(
      Maker.eventPriceProv("ETH", { blockNumber: at.block, ilkAt: ilk }, price).inputs[0].label,
      "ETH price",
    );
});

test("MakerDAO's fee lists duty and base where the rate log holds them", () => {
  const { rateLog } = fixture("makerdao-position-page/sample").reads;
  const changes = makerFlowChanges("ETH-A", rateLog, null);
  assert.equal(changes.length, rateLog.sets.length);
  changes.forEach(({ prov }, i) => {
    assert.deepEqual(untraced(prov), []);
    const fee = (Number(raw(prov, "duty") + raw(prov, "base")) / 1e27) ** 31_536_000 - 1;
    assert.ok(Math.abs(fee * 100 - rateLog.sets[i].aprPct) < 1e-4, String(fee));
  });
  const old = rateLog.sets.map(({ dutyRaw, baseRaw, ...s }) => (assert.ok(dutyRaw && baseRaw), s));
  assert.ok(makerFlowChanges("ETH-A", { ...rateLog, sets: old }, null).every((c) => !c.prov.inputs));
});

test("Lido's ETH worth lists the report's totals where the row holds them", () => {
  const { history } = fixture("lido-history/sample");
  let rated = 0;
  for (const row of history.rows) {
    if (!row.postTotalPooledEther) continue;
    rated++;
    const p = transferProv("eth", row, history);
    assert.deepEqual(untraced(p), []);
    const shares = raw(p, "shares");
    assert.equal(
      String((shares * raw(p, "postTotalPooledEther")) / raw(p, "postTotalShares")),
      row.eth,
      `block ${row.block}`,
    );
    const { postTotalPooledEther, postTotalShares, ...old } = row;
    assert.ok(postTotalPooledEther && postTotalShares);
    assert.deepEqual(
      transferProv("eth", old, history).inputs.map((i) => i.label),
      ["shares", "worth in ETH (wei)"],
    );
  }
  assert.ok(rated > 4);
});

test("Morpho's debt lists the shares and the market's totals where the row holds them", () => {
  const { timeline } = fixture("morpho-position-page/sample");
  let worked = 0;
  for (const e of timeline.events) {
    const c = e.context.data;
    const p = Morpho.debtAfterProv("USDC", { blockNumber: e.blockNumber }, c.debtWorking);
    worked++;
    assert.deepEqual(untraced(p), []);
    assert.doesNotMatch(p.summary, /does not hold/);
    const one = BigInt(1);
    const den = raw(p, "totalBorrowShares") + BigInt(1e6);
    const owed = (raw(p, "shares") * (raw(p, "totalBorrowAssets") + one) + den - one) / den;
    assert.equal(Number(owed) / 1e6, Number(c.debtAfter));
  }
  assert.ok(worked > 4);
  const without = Morpho.debtAfterProv("USDC", { blockNumber: 1 }, undefined);
  assert.match(without.summary, /does not hold the market's totals/);
  assert.deepEqual(
    without.inputs.map((i) => i.label),
    ["block"],
  );
  const row = { debt_before: "0", debt_after: "5", interest_prev: null, bsh_after: "7" };
  assert.equal(debtFieldsOf(row, 6).debtWorking, undefined);
  assert.deepEqual(debtFieldsOf({ ...row, market_borrow_assets: "8", market_borrow_shares: "9" }, 6).debtWorking, {
    shares: "7",
    totalBorrowAssets: "8",
    totalBorrowShares: "9",
    decimals: 6,
  });
});
