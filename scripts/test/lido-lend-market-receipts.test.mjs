// The Lido Lend market page's worked figures list the numbers their formulas
// name (lib/lido-lend/provenance.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { LIDO_LEND_MARKETS } = await import("../../lib/lido-lend/deployment.ts");
const P = await import("../../lib/lido-lend/provenance.ts");
const { untracedInputs } = await import("../../lib/shared/prov-untraced.ts");

const m = LIDO_LEND_MARKETS[0];
const raw = { supply: "3000000000000000000", borrow: "1500000000000000000" };

test("the market's worked figures trace every number in their formulas", () => {
  for (const p of [
    P.marketFromTotalsProv("Available", m, 100, raw),
    P.marketFromTotalsProv("Utilization", m, 100, raw),
    P.marketLifProv(m),
  ]) {
    assert.ok(p.formula);
    assert.deepEqual(untracedInputs(p.formula, p.inputs), [], p.summary);
  }
});

test("the two totals print in the loan token", () => {
  assert.deepEqual(
    P.marketFromTotalsProv("Available", m, 100, raw).inputs.map((i) => [i.label, i.value]),
    [
      ["totalSupplyAssets", "3 WETH"],
      ["totalBorrowAssets", "1.5 WETH"],
    ],
  );
  assert.equal(P.marketLifProv(m).inputs[0].value, "98%");
});
