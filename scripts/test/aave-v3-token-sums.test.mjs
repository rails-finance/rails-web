// What came in, plus interest, less what left reaches what is held, asset by
// asset, or the tower says which asset does not (lib/aave-v3/chain-truth-tower.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { computeAaveV3Economics } = await import("../../lib/aave-v3/chain-truth-tower.ts");

const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const E18 = "000000000000000000";
/** 100 WETH supplied and 105 withdrawn, each at $2,000; 10 earned, 5 held at $3,000. */
const view = {
  wallet: "0x0000000000000000000000000000000000000003",
  market: "core",
  status: "open",
  supplies: [{ symbol: "WETH", address: WETH, decimals: 18, amount: 5, amountRaw: `5${E18}` }],
  borrows: [],
  peakSupplies: [],
  peakBorrows: [],
  priceByAddress: { [WETH]: 3000 },
  healthFactor: null,
};
const at = (amount) => ({ amount, usd: amount * 2000 });
const flows = [
  {
    symbol: "WETH",
    address: WETH,
    supplied: 100,
    withdrawn: 105,
    borrowed: 0,
    repaid: 0,
    liquidatedCollateral: 0,
    liquidatedDebt: 0,
    writtenOff: 0,
    atEvent: { supplied: at(100), withdrawn: at(105) },
  },
];
const lane = {
  market: "aave-v3-core",
  reserve: WETH,
  axis: "supply",
  balance: `5${E18}`,
  net: `-5${E18}`,
  interest: `10${E18}`,
  block: 1,
};
const tower = (lanes) => computeAaveV3Economics(view, [], undefined, flows, lanes);

test("a supply that withdrew more than it put in keeps its interest, and the sum holds", () => {
  const { collateral, unexplained } = tower([lane]);
  assert.deepEqual(
    collateral.earned.map((l) => [l.symbol, l.amount, l.usd]),
    [["WETH", 10, 30_000]],
  );
  // 200,000 in + 30,000 interest − 210,000 out = 20,000; 5 WETH now is 15,000.
  assert.equal(collateral.priceChange.usd, -5_000);
  assert.equal(unexplained, undefined);
});

test("an asset whose events do not reach what is held is named, with no price change", () => {
  const short = [{ ...flows[0], supplied: 1, withdrawn: 0, atEvent: { supplied: at(1) } }];
  const { collateral, unexplained } = computeAaveV3Economics(view, [], undefined, short, []);
  assert.equal(collateral.priceChange, null);
  assert.deepEqual(unexplained, [{ side: "supply", symbol: "WETH", amount: 4 }]);
});
