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

test("the debt's dollars at face trace every operand, for every Liquity family's symbol", () => {
  for (const sym of ["BOLD", "LUSD", "ebUSD", "USDaf", "BD"])
    for (const which of ["before", "after"]) {
      const p = F.faceUsdProv(sym, "1,000", which);
      assert.deepEqual(untraced(p), [], `${sym} ${which}`);
      assert.equal(p.kind, "derived");
    }
});

test("the Lifetime flows receipts trace their operands", () => {
  const all = Object.entries(E).flatMap(([k, v]) => (typeof v === "function" ? [[k, v("WETH")]] : [[k, v]]));
  assert.ok(all.length > 10);
  for (const [k, p] of all) assert.deepEqual(untraced(p), [], k);
  for (const side of ["collateral", "debt"]) {
    for (const p of [
      F.flowRemainderProv("Remainder", side, "the event"),
      F.flowOpeningProv("Opening", side),
      F.flowInterestUsdProv("Interest", "the event"),
      F.ledgerAssetUsdProv("Interest", "WETH", "the event", "interest"),
      F.ledgerAssetUsdProv("Market move", "WETH", "the event", "market"),
    ])
      assert.deepEqual(untraced(p), []);
  }
});

test("a gas receipt states the gas used and the price the index's cost works out to", async () => {
  const { gasWorking } = await import("../../lib/shared/gas-working.ts");
  const one = gasWorking({ eth: 0.0045, usd: 12, gasUsed: 300_000 });
  assert.deepEqual(untraced(one), []);
  assert.equal(one.inputs.find((i) => i.label === "effective gas price").value, "15 gwei");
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
  }
});

test("a balance already grouped is printed as it stands", async () => {
  const { interestRows } = await import("../../lib/shared/interest-rows.ts");
  assert.deepEqual(
    interestRows({ interest: "0.5", before: "639,757.5" }).map((i) => i.value),
    ["639,757.5", undefined],
  );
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
  assert.deepEqual(untraced(P.blendedLtProv(spoke)), []);
  assert.deepEqual(rows(P.blendedLtProv(spoke)), collateral);
  // A supply-only position names no debt.
  assert.deepEqual(untraced(P.borrowRoomProv({ ...spoke, debtLegs: [] })), []);
  assert.deepEqual(untraced(P.borrowRateProv(0.05)), []);
  assert.deepEqual(untraced(P.yearlyCostProv(spoke, 0.05)), []);
  assert.deepEqual(rows(P.yearlyCostProv(spoke, 0.05)), ["debt: 1,000 USDC", "borrow APY: 0.051271096334"]);
  for (const side of ["supply", "debt"]) {
    const p = P.chainBalanceProv("Balance after this event", {}, side, { shares: "1234567", a: "3", b: "2" });
    assert.deepEqual(untraced(p), []);
    assert.equal(p.inputs[0].value, "1,234,567");
  }
});
