// The wallet's Debt tile takes the rate each explorer's page states: SparkLend's
// borrow APY (each reserve compounded, then weighted by debt dollars) and
// Morpho's Borrow APY (rails-ops ui-jobs 909). Aave V3's tile and page both
// keep the stored APR. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";

const { aprToApy } = await import("../../lib/aave-family/apy.ts");
const { morphoApy } = await import("../../lib/morpho/terms.ts");
const { weightedRate } = await import("../../lib/wallet/weighted-rate.ts");

// The tile's figure (components/wallet/wallet-view.tsx, `pct`).
const tile = (x) => `${(x * 100).toFixed(1)}%`;

test("SparkLend: the tile's rate is the position page's borrow APY", () => {
  const WETH = "0x1111111111111111111111111111111111111111";
  const DAI = "0x2222222222222222222222222222222222222222";
  // The Pool's variable borrow rates as APRs, as getReserveData returns them ÷ RAY.
  const apr = { [WETH]: 0.12, [DAI]: 0.3 };
  const legs = [
    { address: WETH, amount: 2 },
    { address: DAI, amount: 5000 },
  ];
  const price = { [WETH]: 3000, [DAI]: 1 };

  // The page (lib/spark/economics.ts → computeAaveV3CardCaptions): each
  // reserve's rate compounded, then the debt-USD-weighted average.
  const usd = legs.map((l) => l.amount * price[l.address]);
  const page = legs.reduce((s, l, i) => s + aprToApy(apr[l.address]) * usd[i], 0) / (usd[0] + usd[1]);

  // The wallet (lib/wallet/families/aave.ts, spark.head).
  const wallet = weightedRate(legs, price, (x) => aprToApy(apr[x]) ?? undefined);
  assert.ok(Math.abs(wallet - page) < 1e-12);
  assert.equal(tile(wallet), tile(page));
  assert.equal((wallet * 100).toFixed(2), (page * 100).toFixed(2));

  // The raw APR the tile used before differs at the tile's precision.
  const before = weightedRate(legs, price, (x) => apr[x]);
  assert.notEqual(tile(before), tile(page));
});

test("Morpho: the tile's rate is the position card's Borrow APY", () => {
  // A rate a year (rate per second × 31,536,000), as the chain read holds it.
  const borrowApr = 0.2;
  // The card (morpho-position-card.tsx): `${(morphoApy(apr) * 100).toFixed(2)}%`.
  const card = `${(morphoApy(borrowApr) * 100).toFixed(2)}%`;
  assert.equal(card, "22.14%");
  // The wallet (lib/wallet/families/ethereum-single.ts, morphoEthereum.head).
  const wallet = morphoApy(borrowApr) ?? undefined;
  assert.equal(`${(wallet * 100).toFixed(2)}%`, card);
  assert.equal(tile(wallet), "22.1%");
  assert.notEqual(tile(borrowApr), tile(wallet));
});

test("Aave V3 keeps the stored APR: the weighting passes rates through unchanged", () => {
  const A = "0x3333333333333333333333333333333333333333";
  assert.equal(
    weightedRate([{ address: A, amount: 10 }], { [A]: 1 }, () => 0.05),
    0.05,
  );
  assert.equal(
    weightedRate([{ address: A, amount: 10 }], {}, () => 0.05),
    undefined,
  );
});
