// The receipt of Base's worked-out Aave V4 health factor lists every operand its
// formula names, and says which the row does not hold. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { untracedInputs } from "../../lib/shared/prov-untraced.ts";

const read = (reserves) =>
  JSON.parse(
    execFileSync(
      "npx",
      [
        "tsx",
        "-e",
        `import { listedHealthReceipt } from "./lib/aave-v4/listed-health-receipt";
         process.stdout.write(JSON.stringify(listedHealthReceipt(${JSON.stringify(reserves)})));`,
      ],
      { encoding: "utf8", cwd: new URL("../..", import.meta.url) },
    ),
  );
const reserve = (symbol, more) => ({
  symbol,
  address: "0x1",
  decimals: 6,
  supplyBalanceRaw: "0",
  debtBalanceRaw: "0",
  isCollateral: false,
  lt: 0.8,
  usdPrice: 1,
  priceSource: "chainlink",
  ...more,
});

test("every operand is listed once, with its value and its source", () => {
  const got = read([
    reserve("WETH", { supplyBalanceRaw: "2000000", isCollateral: true, usdPrice: 3000, debtBalanceRaw: "500000" }),
    reserve("USDC", { debtBalanceRaw: "1000000000" }),
    reserve("USDT", { supplyBalanceRaw: "5000000" }),
    reserve("cbBTC", { supplyBalanceRaw: "5000000", isCollateral: true, lt: 0 }),
  ]);
  assert.deepEqual(untracedInputs(got.formula, got.inputs), []);
  assert.deepEqual(
    got.inputs.map((i) => i.label),
    ["WETH collateral", "WETH collateral factor", "WETH debt", "USDC debt", "WETH price", "USDC price"],
  );
  for (const i of got.inputs) assert.ok(i.value && i.note, i.label);
});

test("a factor the row lacks is said, and an off-chain price is named as one", () => {
  const got = read([
    reserve("WETH", { supplyBalanceRaw: "2000000", isCollateral: true, lt: null }),
    reserve("USDC", { debtBalanceRaw: "1000000", priceSource: "defillama" }),
  ]);
  const row = (label) => got.inputs.find((i) => i.label === label);
  assert.equal(row("WETH collateral factor").note, "not in this list");
  assert.equal(row("WETH collateral factor").value, undefined);
  assert.equal(row("USDC price").kind, "offchain");
});
