// A receipt's formula names only operands its input rows carry (rails-ops
// ui-jobs 618): "Debt after this event in USD" named the token ("BOLD × $1")
// beside an input labelled "debt", and the dev build flagged "Untraced input:
// BOLD". The rule is lib/shared/prov-untraced.ts, the one the receipt runs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { untracedInputs } = await import("../../lib/shared/prov-untraced.ts");
const F = await import("../../lib/shared/flows-timeline-provenance.ts");
const E = await import("../../lib/liquity/economics-provenance.ts");
const Q = await import("../../lib/liquity/trove-queue-provenance.ts");

// The receipt's leaves: its inputs less the block and tx chips (classifyValue).
const untraced = (p) =>
  untracedInputs(
    p.formula,
    (p.inputs ?? []).filter((i) => !["block", "tx"].includes(i.label.toLowerCase())),
  );

test("the rule flags a token the inputs do not carry", () => {
  assert.deepEqual(untraced({ formula: "BOLD × $1", inputs: [{ label: "debt" }] }), ["BOLD"]);
  assert.deepEqual(untraced({ formula: "shares × rate", inputs: [{ label: "borrowShares" }, { label: "rate" }] }), []);
});

test("a formula with no rows names every operand as missing", () => {
  assert.deepEqual(untraced({ formula: "debt × price" }), ["debt", "price"]);
  assert.deepEqual(untraced({ formula: "debt × price", inputs: [{ label: "block" }] }), ["debt", "price"]);
  assert.deepEqual(untraced({ rule: "The debt times the price." }), []);
});

test("a Trove's lifetime sum says when the page does not hold its events", () => {
  for (const f of [E.collClaimableProv, E.debtLiquidatedProv])
    assert.deepEqual(
      f([]).inputs.map((i) => [i.value, i.note]),
      [
        ["—", "the page does not hold every one of the events"],
        ["—", "the page does not hold the dates"],
      ],
    );
  // Two redemptions counted, one held: the debt is no figure, the count is the index's.
  const rows = (p) => p.inputs.map((i) => [i.label, i.value]);
  const one = [
    ["held redemptions added", "1"],
    ["first", "14 Nov 2023"],
    ["redemptions", "2"],
  ];
  const debt = E.troveRedemptionDebtProvFor("BOLD", 2, [1_700_000_000]);
  assert.deepEqual(rows(debt), one);
  assert.match(debt.summary, /no figure: the page holds 1 of the 2 redemptions/);
  assert.equal(E.holdsRedemptions(2, [1_700_000_000]), false);
  assert.deepEqual(rows(E.troveRedemptionCountProv(2, [1_700_000_000])), [["redemptions", "2"]]);
  // More held than counted: the printed count stands beside the events added.
  const more = [
    ["redemptions", "1"],
    ["events added", "2"],
    ["first", "14 Nov 2023"],
    ["last", "9 Mar 2024"],
  ];
  const two = [1_700_000_000, 1_710_000_000];
  const both = E.troveRedemptionsProvFor("BOLD", 1, two);
  assert.deepEqual(rows(both), more);
  assert.equal(both.formula, "redemptions · Σ redemption debt changes");
  assert.deepEqual(untraced(both), []);
  assert.match(E.troveRedemptionsProvFor("BOLD", 2, two).formula, /^count\(redemption events\)/);
  assert.deepEqual(rows(E.troveRedemptionDebtProvFor("BOLD", 1, two)), more);
  assert.equal(E.troveRedemptionCountProv(1, two).inputs[0].pclass, "indexed");
});

test("the debt's dollars at face trace every operand, for every Liquity family's symbol", () => {
  for (const sym of ["BOLD", "LUSD", "ebUSD", "USDaf", "BD"])
    for (const which of ["before", "after"]) {
      const p = F.faceUsdProv(sym, "1,000", which);
      assert.deepEqual(untraced(p), [], `${sym} ${which}`);
      assert.equal(p.kind, "derived");
    }
});

test("the Lifetime flows receipts trace their operands", () => {
  // A receipt that lists what its figure adds up takes it from the caller.
  const times = [1_700_000_000, 1_710_000_000];
  const terms = { repaid: 1, redeemed: 2, liquidated: 0, borrowed: 2.5 };
  const args = {
    debtLiquidatedProv: [times],
    collClaimableProv: [times],
    troveBorrowingFeesProv: [times],
    troveInterestPaidProv: [terms],
    troveInterestToDateProv: [terms, 1],
    troveRateChangesProv: [times],
    troveDelegateJoinsProv: [times],
    troveCollSeizedProv: [{ taken: { digits: "3" }, surplus: { digits: "1" } }],
    troveCollLeftProv: [{ taken: { digits: "3" } }],
    troveRedemptionsProvFor: ["BOLD", times.length, times],
    troveRedemptionCountProv: [times.length, times],
    troveRedemptionDebtProvFor: ["BOLD", times.length, times],
    troveInterestReplayedProv: [true, times],
    troveLiquidatedDebtProvFor: ["BOLD", "-3"],
  };
  const all = Object.entries(E)
    .filter(([k]) => k !== "holdsRedemptions")
    .flatMap(([k, v]) => (typeof v === "function" ? [[k, v(...(args[k] ?? ["WETH"]))]] : [[k, v]]));
  assert.ok(all.length > 10);
  for (const [k, p] of all) assert.deepEqual(untraced(p), [], k);
  const span = { events: 2, first: 1_700_000_000, last: 1_700_086_400 };
  for (const side of ["collateral", "debt"]) {
    for (const p of [
      F.flowRemainderProv("Remainder", side, "the event", undefined, undefined, {
        held: 9,
        lines: [
          { label: "Deposited", dollars: 7 },
          { label: "Withdrawn", dollars: -1 },
        ],
      }),
      F.flowOpeningProv(
        { label: "Opening", heldRows: [{ side, symbol: "WETH", amount: 2, usd: 6, priced: { price: 3 } }] },
        side,
      ),
      F.flowOpeningProv({ label: "Opening", unpriced: ["WETH"] }, side),
      F.flowTokenProv("Interest", "WETH", "the event", "interest", { of: { balance: 3, flows: 2 } }),
      F.flowTokenProv("Deposited", "WETH", "the event", "line", { span: () => span }),
      F.ledgerPartProv("This deposit", "WETH", "the event", "event", { moved: [{ amount: 2, usd: null }] }),
      F.ledgerPartProv("This deposit", "USD", "the event", "event", {
        moved: [
          { amount: 2, usd: 6 },
          { amount: 1, usd: 3 },
        ],
      }),
      F.ledgerPartProv("Deposited before", "WETH", "the event", "before", { span: () => span }),
      F.heldBeforeProv("Collateral", "WETH", "the event", { after: "3", moved: "2" }),
    ])
      assert.deepEqual(untraced(p), []);
    // An operand the page lacks is named: a "—" row traces nothing.
    assert.deepEqual(untraced(F.flowRemainderProv("Remainder", side, "the event")).length > 0, true);
    assert.deepEqual(untraced(F.flowOpeningProv({ label: "Opening" }, side)), ["balance", "price"]);
    // A price is the one read, never the dollars over the amount.
    const unread = { label: "Opening", heldRows: [{ side, symbol: "WETH", amount: 2, usd: 6 }] };
    assert.deepEqual(untraced(F.flowOpeningProv(unread, side)), ["price"]);
    assert.deepEqual(untraced(F.ledgerPartProv("This deposit", "WETH", "the event", "event")), ["amount"]);
    assert.ok(untraced(F.flowTokenProv("Deposited", "WETH", "the event", "line")).length > 0);
  }
});

test("a market move lists the lines it is taken from, never the figure's difference", () => {
  const p = F.flowRemainderProv("Market move", "debt", "the event", undefined, undefined, {
    held: 9,
    lines: [
      { label: "Borrowed", dollars: 7 },
      { label: "Repaid", dollars: -1 },
    ],
  });
  const flows = p.inputs.find((i) => i.label === "flows");
  assert.match(flows.value, /6/);
  assert.match(flows.note, /Borrowed .*7.*, Repaid −.*1/);
});

test("a sum with a missing first or last date is short of it", () => {
  const rows = (first, last) => [
    { label: "events added", value: "2" },
    { label: "first", value: first },
    { label: "last", value: last },
  ];
  assert.deepEqual(untracedInputs("Σ amount", rows("1 Jan 2025", "2 Jan 2025")), []);
  assert.deepEqual(untracedInputs("Σ amount", rows("—", "2 Jan 2025")), ["first"]);
  assert.deepEqual(untracedInputs("Σ amount", rows("1 Jan 2025", "—")), ["last"]);
});

test("a Fluid balance before the event leaves an unknown change unstated", async () => {
  const { colBeforeProv } = await import("../../lib/fluid/event-provenance.ts");
  const p = colBeforeProv("ETH", { blockNumber: 1, vault: "0x1", vaultId: 1 }, { after: "2", change: undefined }, true);
  assert.equal(p.inputs.find((i) => i.label === "change").value, "—");
});

test("a gas receipt states the gas used and the price the index's cost works out to", async () => {
  const { gasWorking } = await import("../../lib/shared/gas-working.ts");
  const one = gasWorking({ eth: 0.0045, usd: 12, gasUsed: 300_000 });
  assert.deepEqual(untraced(one), []);
  const price = (g) => g.inputs.find((i) => i.label === "effective gas price");
  assert.equal(price(one).value, "≈ 15 gwei");
  assert.ok(price(one).step && one.approximate);
  // The read price stands in every digit.
  const read = gasWorking({ eth: 0.0037, usd: 0, gasUsed: 300_000, gasPriceWei: "12345678901" });
  assert.equal(price(read).value, "12.345678901 gwei");
  assert.ok(!price(read).step && !read.approximate);
  assert.equal(read.inputs.find((i) => i.label === "gas cost").value, "0.0037037036703 ETH");
  // Base and Arbitrum keep the receipt they had: no price row.
  for (const chain of [8453, 42161]) {
    const p = gasWorking({ eth: 0.0045, usd: 0, gasUsed: 300_000, gasPriceWei: "15000000000" }, chain);
    assert.deepEqual(
      [p.formula, p.inputs.map((i) => i.label), p.approximate],
      ["gasUsed × effectiveGasPrice", ["gas used", "gas cost"], undefined],
    );
  }
  // No gas used, or a run of several transactions: the cost alone.
  for (const g of [
    { eth: 0.0045, usd: 0 },
    { eth: 0.0045, usd: 0, gasUsed: 300_000, run: 3 },
  ]) {
    const p = gasWorking(g);
    assert.equal(p.formula, undefined);
    assert.deepEqual(
      p.inputs.map((i) => i.label),
      ["gas cost"],
    );
  }
});

test("interest since the previous event states the balance either side, in each family", async () => {
  const V4 = await import("../../lib/aave-v4/position-provenance.ts");
  const V3 = await import("../../lib/aave-v3/event-provenance.ts");
  const FL = await import("../../lib/fluid/event-provenance.ts");
  const C3 = await import("../../lib/compound/event-provenance.ts");
  const held = { interest: "0.5", previousAfter: "1000.25" };
  for (const p of [
    V4.interestSincePreviousProv({}, "debt", held),
    V3.prevEventInterestProv("USDC", "debt", {}, held),
    FL.interestSincePreviousProv("debt", "USDC", {}, { interest: "0.5", before: "1000.75" }),
    C3.baseInterestProv("USDC", "borrow", {}, held),
  ]) {
    assert.deepEqual(untraced(p), []);
    assert.deepEqual(
      p.inputs.slice(0, 2).map((i) => i.value),
      ["1,000.75", "1,000.25"],
    );
    // The balance the page did not read is marked as worked out.
    assert.equal(p.inputs.slice(0, 2).filter((i) => i.step).length, 1);
  }
});

test("a balance already grouped is printed as it stands", async () => {
  const { interestRows } = await import("../../lib/shared/interest-rows.ts");
  assert.deepEqual(
    interestRows({ interest: "0.5", before: "639,757.5" }).map((i) => i.value),
    ["639,757.5", undefined],
  );
  // Nothing to work the other from: no row is marked as worked out.
  assert.ok(!interestRows({ interest: null, previousAfter: "5" }).some((i) => i.step));
});

test("Aave V4's position receipts carry each leg's figures", async () => {
  const P = await import("../../lib/aave-v4/position-provenance.ts");
  const spoke = {
    healthFactorBasis: "calc",
    supplyLegs: [
      { symbol: "WETH", amount: 2, price: 3000, lt: 0.83, collateralEnabled: true },
      { symbol: "USDC", amount: 50, price: 1, lt: 0.78, collateralEnabled: false },
    ],
    debtLegs: [{ symbol: "USDC", amount: 1000, price: 1 }],
  };
  const rows = (p) => p.inputs.map((i) => `${i.label}: ${i.value}`);
  const collateral = ["WETH collateral: 2 WETH", "WETH price: $3,000.00", "WETH collateral factor: 83%"];
  const debt = ["USDC debt: 1,000 USDC", "USDC price: $1.00"];
  for (const p of [P.healthFactorProv(spoke), P.borrowRoomProv(spoke)]) {
    assert.deepEqual(untraced(p), []);
    assert.deepEqual(rows(p), [...collateral, ...debt]);
  }
  assert.match(P.healthFactorProv(spoke).summary, /does not count and is not listed/);
  // One token in two reserves: each is listed, named by its hub.
  const leg = (amount, lt, hub) => ({ symbol: "WETH", amount, price: 3000, lt, hub, collateralEnabled: true });
  const two = { ...spoke, supplyLegs: [leg(1, 0.83, "core"), leg(2, 0.8, "prime")] };
  assert.deepEqual(rows(P.healthFactorProv(two)).slice(0, 5), [
    "WETH collateral (Core hub): 1 WETH",
    "WETH price: $3,000.00",
    "WETH collateral factor (Core hub): 83%",
    "WETH collateral (Prime hub): 2 WETH",
    "WETH collateral factor (Prime hub): 80%",
  ]);
  assert.deepEqual(untraced(P.healthFactorProv(two)), []);
  assert.doesNotMatch(P.healthFactorProv(two).summary, /not listed/);
  assert.deepEqual(untraced(P.blendedLtProv(spoke)), []);
  assert.deepEqual(rows(P.blendedLtProv(spoke)), collateral);
  // A supply-only position names no debt.
  assert.deepEqual(untraced(P.borrowRoomProv({ ...spoke, debtLegs: [] })), []);
  assert.deepEqual(untraced(P.borrowRateProv(0.05)), []);
  assert.deepEqual(untraced(P.yearlyCostProv(spoke, 0.05)), []);
  assert.deepEqual(rows(P.yearlyCostProv(spoke, 0.05)), ["debt: 1,000 USDC", "borrow APY: 0.051271096334"]);
  for (const side of ["supply", "debt"]) {
    const p = P.chainBalanceProv("Balance after this event", {}, side, "after", { shares: "1234567", a: "3", b: "2" });
    assert.deepEqual(untraced(p), []);
    assert.equal(p.inputs[0].value, "1,234,567");
  }
});

test("a unit after a number is no operand, and rounding is no operand", () => {
  assert.deepEqual(untraced({ formula: "debt × 1 − 12.5 USDC = 3 USDC", inputs: [{ label: "debt" }] }), []);
  assert.deepEqual(untraced({ formula: "30 days × 2 utilization × debt", inputs: [{ label: "debt" }] }), [
    "utilization",
  ]);
  assert.deepEqual(untraced({ formula: "4 alUSD + 3 mixUSDC − debt", inputs: [{ label: "debt" }] }), []);
  assert.deepEqual(untraced({ formula: "floor(shares × rate)", inputs: [{ label: "shares" }] }), ["rate"]);
  assert.deepEqual(untraced({ formula: "1 − LTV ÷ 2 × fee", inputs: [{ label: "fee" }] }), ["LTV"]);
});

test("the places a figure is cut to are no operand, and a decimals operand still is", () => {
  const cut = "fee gap ÷ trade at the clearing price × 10,000, cut to 3 decimals";
  const rows = [{ label: "fee gap" }, { label: "trade at the clearing price" }];
  assert.deepEqual(untraced({ formula: cut, inputs: rows }), []);
  assert.deepEqual(untraced({ formula: cut, inputs: rows.slice(1) }), ["fee", "gap"]);
  assert.deepEqual(untraced({ formula: "raw ÷ 10^decimals", inputs: [{ label: "raw" }] }), ["decimals"]);
});

test("a Trove's place in the redemption queue states how many Troves it adds", () => {
  for (const p of [Q.troveDebtInFrontProv("WETH", 1204), Q.troveTrovesAheadProv("WETH", 1204)]) {
    assert.deepEqual(untraced(p), []);
    assert.deepEqual(
      p.inputs.map((i) => [i.label, i.value]),
      [
        ["Troves added", "1,204"],
        ["all in", "one read"],
      ],
    );
  }
  assert.equal(Q.troveDebtInFrontProv("WETH", null).inputs[0].value, "—");
});

test("a remainder of tokens that moved names no price, and does not say that none moved", () => {
  const unit = { symbol: "ZCHF", scale: 6 };
  const of = { held: 5e6, lines: [{ label: "Deposited", dollars: 4e6 }] };
  const note = "WETH the position's balance gained or lost with no MintingUpdate recording it";
  const moved = F.flowRemainderProv("Moved without a ledger row", "collateral", "now", note, undefined, of, unit, true);
  assert.doesNotMatch(moved.summary, /oracle|price|No token moved/);
  assert.match(moved.summary, /no MintingUpdate recording it/);
  const usd = F.flowRemainderProv("Market move and interest", "collateral", "now", undefined, undefined, of);
  assert.match(usd.summary, /oracle price at its block.*No token moved\.$/);
});
