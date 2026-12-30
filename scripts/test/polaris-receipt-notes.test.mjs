// Polaris's receipts open on words (rails-ops ui-jobs 1242), pick them by the
// condition the figure is read under, and list every amount their formula names
// with its value (1320). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { POLARIS_2026_08: D } = await import("../../lib/polaris/deployments.ts");
const { untracedInputs } = await import("../../lib/shared/prov-untraced.ts");
const notes = await import("../../lib/polaris/receipt-notes.ts");
const live = await import("../../lib/polaris/live-provenance.ts");
const { latestStateProv, lifetimeLegProv, peakProv } = await import("../../lib/polaris/event-provenance.ts");
const { polarisPethUsd, polarisDebtUsd } = await import("../../lib/polaris/usd-receipt.ts");
const sp = await import("../../lib/polaris/sp-loan-provenance.ts");
const N = notes.POLARIS_CDP_NOTES;

/** The formula's words are all rows, and each row has its value. */
const whole = (prov) => {
  assert.deepEqual(untracedInputs(prov.formula, prov.inputs), [], prov.formula);
  for (const row of prov.inputs) assert.ok(row.value, `${prov.formula}: ${row.label} has no value`);
};

test("a formula's amounts are all listed, each with its value", () => {
  const legs = {
    accruedInterest: 1,
    accruedStables: 2,
    bcTokenGain: 3,
    mintRedeemCollChange: 4,
    mintRedeemDebtChange: 5,
  };
  const price = { curve: 0.5, ethUsd: 3000, xauUsd: 4000 };
  for (const market of ["usdp", "goldp"]) {
    whole(live.livePendingToSettleProv(D, market, legs, 2));
    whole(live.liveIcrProv(D, market, { pethInDebt: 2, block: 1 }, { coll: 3, debt: 4 }));
    whole(live.liveRateProv(D, "combined", market, false, { primary: 0.01, secondary: 0.02 }));
    whole(live.polarisAnnualCostProv(market, { debt: 100, rate: 0.03 }));
    whole(live.livePethInDebtProv(D, market, true, 1, null, null, price));
    whole(live.listingIcrProv(D, market, { coll: 3, debt: 4, pethInDebt: 2 }));
    whole(live.holderDebtSumProv(D, market, 2));
  }
  whole(live.holderCollProv(2));
  whole(sp.spPendingLossProv(D, "usdp", "2", "1"));
  whole(sp.loanCostProv(D, "2", "1"));
  whole(sp.loanAtFloorProv(D, "2", "1"));
});

test("against holding names the terms the position has", () => {
  const none = { surplusClaimed: 0, surplusOwed: 0, surplusUnread: 0, escrowLost: 0, settled: 0 };
  const base = { collNow: 1, withdrawn: 2, deposited: 3, borrowed: 4, repaid: 5, debtNow: 6, touches: 7, gain: 1 };
  const feed = { block: 1, pethInDebt: 2 };
  const plain = live.againstHoldingProv(D, { ...base, ...none, feed }, "usdp");
  whole(plain);
  assert.doesNotMatch(plain.formula, /surplus|escrow|minted/);
  const all = { surplusClaimed: 1, surplusOwed: 1, surplusUnread: 1, escrowLost: 1, settled: 1 };
  const full = live.againstHoldingProv(D, { ...base, ...all, feed }, "usdp");
  whole(full);
  assert.equal(full.formula.match(/surplus/g).length, 3);
});

test("the words follow the condition the figure is read under", () => {
  assert.equal(live.liveEntireProv(D, "debt", "usdp").words, N.debt);
  assert.equal(latestStateProv(D, "debt", "usdp").words, N.debtLogged);
  assert.equal(peakProv(D, "coll", "usdp").words, N.peakCollateral);
  assert.equal(peakProv(D, "coll", "usdp", true).words, N.peakCollateralLiquidated);
  assert.equal(lifetimeLegProv(D, "stability gains", "USDp", "usdp").words, notes.POLARIS_LIFE_NOTES.stabilityGains);
});

test("a figure at a testnet price says so once", () => {
  const at = { what: "x", coll: 1, amountNote: "", curve: 0.5, ethUsd: 3000, block: 1, via: "" };
  const dollars = [
    polarisPethUsd(D, at),
    polarisDebtUsd(D, { market: "usdp", debt: 1, xauUsd: null, block: 1, via: "" }),
    polarisDebtUsd(D, { market: "goldp", debt: 1, xauUsd: 4000, block: 1, via: "" }),
  ];
  for (const { prov } of dollars) {
    assert.match(prov.words.says, /est tokens have no market value\.$/);
    assert.doesNotMatch(prov.summary, /test/i);
  }
});

test("PSM is spelled out in every note that names it", () => {
  for (const set of Object.values(notes))
    for (const [key, { says }] of Object.entries(set))
      if (says.includes("PSM")) assert.match(says, /peg stability module \(PSM\)/, key);
});

test("a loan event's receipt names the loans manager and its address", () => {
  const { contract } = sp.touchProv(D, "x", "0x1", "1", "loans");
  assert.deepEqual(contract, { name: "Polaris ReserveLoansManager", address: D.contracts.core.reserveLoansManager });
});

const peth = await import("../../lib/polaris/peth-provenance.ts");
const ledger = await import("../../lib/polaris/peth-ledger.ts");
const saved = (name) => {
  const file = new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url);
  const d = JSON.parse(readFileSync(file, "utf8"));
  return d["map-c513"] ?? d;
};
/** A row's value back to its raw amount. */
const raw = (prov, label) => {
  const [whole, part = ""] = prov.inputs.find((r) => r.label === label).value.split(".");
  return BigInt(whole + part.padEnd(18, "0"));
};
const E18 = BigInt(10) ** BigInt(18);

test("a pETH account's receipts list the amounts that give the figure", () => {
  const d = saved("cdp");
  const f = ledger.pethHeadlines(d);
  const p = ledger.pethPlaces(d);
  const at = { held: f.pethHeld, spot: f.spot, floor: f.floor };
  const spot = peth.pethValuedProv(D, "pethSpot", "1", at);
  const gap = peth.pethValuedProv(D, "pethGap", "1", at);
  const fp = peth.pethValuedProv(D, "fpethFloor", "1", { held: p.fpeth.raw, floor: p.fpeth.floor });
  for (const r of [spot, gap, fp, peth.pethValuedProv(D, "pethFloor", "1", at)]) whole(r);
  assert.equal((raw(spot, "pETH held") * raw(spot, "spot price")) / E18, f.atSpot);
  assert.equal((raw(fp, "fpETH held") * raw(fp, "floor price")) / E18, p.fpeth.atFloor);

  const pool = p.lp.find((x) => x.lp > 0);
  const share = peth.pethLpProv(D, pool.venue, "1", pool);
  whole(share);
  assert.equal(
    (raw(share, "pool tokens held") * raw(share, "pETH in the pool")) / raw(share, "pool token supply"),
    pool.share,
  );
  whole(peth.pethLpTotalProv("1", p.lp));
  for (const [total, items] of [
    [peth.pethCdpTotalProv(false, p.cdp.items), p.cdp.items],
    [peth.pethSpTotalProv(false, p.sp.items), p.sp.items],
    [peth.pethLoanTotalProv(false, p.loans.items), p.loans.items],
  ]) {
    assert.equal(total.inputs.length, items.length);
    if (items.length) whole(total);
  }
  whole(peth.pethSvpethRewardsProv(D, "1", { raw: E18, supply: E18, claimable: E18 }));
});

test("a trade's price lists its amounts only where they give the price", () => {
  const trades = ["cdp", "sp-trimmed", "map-c513", "light-b6a329ca"]
    .flatMap((n) => saved(n).rows ?? [])
    .filter((r) => r.event_price_raw);
  assert.ok(trades.length > 0);
  let listed = 0;
  for (const r of trades) {
    const prov = peth.pethRowPriceProv(D, r);
    if (prov.inputs.some((x) => x.value === "—")) continue;
    whole(prov);
    listed++;
  }
  assert.equal(listed, trades.length, "every saved trade is the only one in its transaction");
  const two = peth.pethRowPriceProv(D, { ...trades[0], event_price_raw: "7" });
  for (const row of two.inputs) assert.equal(row.value, "—");
  assert.equal(two.inputs[0].note, "the amounts on this page do not give this price");

  const E18 = 10n ** 18n;
  const raw = (n) => String(BigInt(n) * E18);
  const sells = [
    {
      event_price_source: "BcTokensSold: reserveOut / (bcTokenIn - feeAmount)",
      eth_out_raw: raw(6),
      lines: [{ rule: "curve_sell", token: "peth", amount_raw: raw(2) }],
    },
    { event_price_source: "MultiSwap: amountOut / amountIn", zap: { amount_in: raw(2), amount_out: raw(6) } },
  ];
  for (const sell of sells) {
    const prov = peth.pethRowPriceProv(D, { ...trades[0], lines: [], zap: null, ...sell, event_price_raw: raw(3) });
    whole(prov);
    assert.match(prov.formula, /^ETH received ÷ pETH sold/);
    assert.deepEqual(
      prov.inputs.map((x) => x.value),
      ["6", "2"],
    );
  }
  // A sell from the chain (block 11,507,407): the log's bcTokenIn is what the
  // address gave, the burn line is that less the fee, and the fee has its own line.
  const [bcTokenIn, feeAmount, reserveOut] = [206665665394557916n, 104755172158184n, 312927934490430953n];
  const real = peth.pethRowPriceProv(D, {
    ...trades[0],
    zap: null,
    event_price_source: "BcTokensSold: reserveOut / (bcTokenIn - feeAmount)",
    event_price_raw: String((reserveOut * E18) / (bcTokenIn - feeAmount)),
    eth_out_raw: String(reserveOut),
    lines: [
      { rule: "curve_sell", token: "peth", amount_raw: "206560910222399732" },
      { rule: "curve_sell_fee", token: "peth", amount_raw: "104755172158184" },
    ],
  });
  whole(real);
  assert.deepEqual(
    real.inputs.map((x) => x.value),
    ["0.312927934490430953", "0.206560910222399732"],
  );
});

test("an amount the page does not have says why", () => {
  const loan = peth.pethLoanPlaceProv(D, "3");
  assert.equal(loan.formula, undefined);
  for (const row of loan.inputs) {
    assert.equal(row.value, "—");
    assert.match(row.note, /Floor Loan #3's page/);
  }
  const valued = ["sp-trimmed", "map-c513", "light-b6a329ca"].flatMap((n) => saved(n).rows).filter((r) => r.valuation);
  for (const r of valued) {
    const [amount, price] = peth.pethRowValuationProv(
      D,
      r,
      r.valuation.kind === "peth_arrival" ? "spot" : "eth",
    ).inputs;
    assert.notEqual(amount.value, "—", r.valuation.kind);
    assert.equal(price.value, "—");
    assert.ok(price.note);
  }
});

test("an event's receipts list their amounts, and its dollars name the testnet once", async () => {
  const event = await import("../../lib/polaris/event-provenance.ts");
  const { polarisSheetUsd, shownPricesOf } = await import("../../lib/polaris/sheet-usd.ts");
  const T = notes.POLARIS_TOUCH_NOTES;
  const at = { market: "usdp", cdpId: "1", blockNumber: 5, txHash: "0x1" };
  const net = event.psmShareNetProv(D, at, { coll: 1, debt: 2, price: 3 });
  const premium = event.liqPremiumProv(D, at, { legValue: "3", clearedValue: "2", constant: "5%", fn: "f()" });
  const fired = event.liqIcrAtFireProv(D, at, { seized: "3", priceInDebt: "2", cleared: "1", mcrPct: "115%" });
  const pool = event.liqPoolLegProv(D, at, { seized: "3", surplus: "2", comp: "1" });
  for (const prov of [net, premium, fired, pool]) whole(prov);
  assert.equal(net.words, T.psmNet);
  assert.equal(event.ledgerFieldProv(D, "accruedInterest", at).words, T.interest);
  assert.equal(event.liquidationFieldProv(D, "collSurplus", at).words, T.surplus);

  const prices = (market, stableSymbol) =>
    shownPricesOf({ market, stableSymbol, priceAtBlock: { pethInDebt: 2, curve: 1, ethUsd: 3000, xauUsd: 4000 } });
  const usd = (market, stable, token) => polarisSheetUsd(prices(market, stable), "x", token, 1, 5, stable).prov;
  assert.equal(usd("usdp", "USDp", "coll").words, T.collateralAtPrice);
  assert.equal(usd("usdp", "USDp", "debt").words, T.debtAtPrice);
  assert.equal(usd("goldp", "GOLDp", "debt").words, T.debtAtPriceGold);
  for (const prov of [usd("usdp", "USDp", "coll"), usd("goldp", "GOLDp", "debt")]) {
    assert.match(prov.words.says, /test tokens have no market value\.$/);
    assert.doesNotMatch(prov.summary, /test/i);
  }
});

test("a rate's move and a stretch's time list both ends", async () => {
  const { rateStepProv, rateStepInterestProv } = await import("../../lib/polaris/market-note-provenance.ts");
  const S = notes.POLARIS_STRETCH_NOTES;
  const end = (block, value) => ({ block, value, timestamp: block * 12, txHash: `0x${block}` });
  const log = (block) => ({ block, logIndex: 0, txHash: "0x1", txFrom: "0x2" });
  const step = {
    market: "usdp",
    marketSymbol: "USDp",
    deployment: D.apiId,
    from: end(1, 0.02),
    to: end(9, 0.05),
    deltaPp: 3,
    observed: { from: { ordinal: 4, ...log(1) }, to: { ordinal: 7, ...log(9) } },
    interest: { debt: 100 },
    live: false,
  };
  for (const part of ["delta", "elapsed", "sets"]) whole(rateStepProv(step, part));
  whole(rateStepInterestProv(step, "after"));
  assert.equal(rateStepProv(step, "elapsed").words, S.elapsed);
  assert.equal(rateStepProv({ ...step, live: true }, "elapsed").words, S.elapsedNow);
  assert.equal(rateStepInterestProv({ ...step, live: true }, "after").words, S.yearNow);
});

test("a position's figures before and after an event have every protocol's words and their amounts", async () => {
  const event = await import("../../lib/polaris/event-provenance.ts");
  const E = notes.POLARIS_EVENT_NOTES;
  const at = { market: "usdp", cdpId: "1", blockNumber: 5, txHash: "0x1" };
  const raw = "1500000000000000000";
  assert.equal(event.ledgerFieldProv(D, "newColl", at).words, E.heldAfter);
  assert.equal(event.ledgerFieldProv(D, "newDebt", at).words, E.owedAfter);
  const before = event.beforeProv(D, "debt", at, raw);
  assert.equal(before.words, E.owedLast);
  assert.equal(before.inputs[0].value, "1.5");
  assert.equal(event.beforeProv(D, "coll", at, raw).words, E.heldLast);
  const opened = event.beforeProv(D, "coll", at, null, true);
  assert.equal(opened.words, E.opened);
  assert.equal(opened.inputs[0].value, "0");
  const unread = event.beforeProv(D, "coll", at).inputs[0];
  assert.equal(unread.value, "—");
  assert.ok(unread.note);

  const ends = { after: "3", before: "2" };
  const ratio = { newColl: "1", priceInDebt: "2", newDebt: "1", mcrPct: "115%" };
  for (const [prov, words] of [
    [event.netChangeProv(D, "coll", at, ends), E.change],
    [event.crChangeAtEventProv(D, at, ends), E.changeAtPrice],
    [event.crAtEventProv(D, at, ratio), E.ratio],
    [event.crBeforeAtEventProv(D, at, { collBefore: "1", priceInDebt: "2", debtBefore: "1" }), E.ratioBefore],
  ]) {
    whole(prov);
    assert.equal(prov.words, words);
  }
  assert.equal(event.crAtEventProv(D, at, { ...ratio, unread: "debt" }).words, E.noDebt);
  assert.equal(event.crAtEventProv(D, at, { ...ratio, unread: "price" }).words, E.noPrice);
  assert.equal(event.crAtEventProv(D, at, { ...ratio, unread: "figures" }).words, E.noFigures);
});
