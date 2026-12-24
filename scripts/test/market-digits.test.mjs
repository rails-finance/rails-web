// The market loaders' digits: each is the number of the same name in full. The
// market pages' receipts state them, and from an answer kept from before they
// were sent state the same figures as approximate.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const answers = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/market-digits.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] },
  )
    .trim()
    .split("\n")
    .at(-1),
);

/** The figures each loader sends digits for. */
const FIELDS = {
  compoundV3: [
    "baseBorrowMin",
    "borrowApr",
    "reservesBase",
    "suppliedValue",
    "supplyApr",
    "targetReservesBase",
    "totalBorrowBase",
    "totalBorrowValue",
    "totalCollateralValue",
    "totalSupplied",
    "totalSupplyBase",
    "totalSupplyValue",
    "utilization",
  ],
  compoundV2: [
    "borrowed",
    "cash",
    "cashUnderlying",
    "priceUsd",
    "supplied",
    "totalBorrowsUnderlying",
    "totalSupplyUnderlying",
  ],
  moonwell: [
    "borrowed",
    "cash",
    "cashUnderlying",
    "priceUsd",
    "supplied",
    "totalBorrowsUnderlying",
    "totalSupplyUnderlying",
  ],
  aave: ["borrowed", "priceUsd", "supplied", "virtualBalance"],
  dolomite: ["borrowAprPct", "priceUsd", "totalBorrowUnderlying", "totalSupplyUnderlying"],
  fluid: ["borrowable", "oraclePriceLiquidate", "totalBorrow", "totalSupply"],
  llamalend: ["available", "borrowAprPct", "chargedAprPct", "debtCeiling", "lendAprPct", "priceOracle", "totalDebt"],
  morpho: ["available", "oraclePriceExact", "totalBorrow", "totalSupply"],
  maple: [
    "cash",
    "exitRate",
    "fixedTermAum",
    "loansAum",
    "navRate",
    "openTermAum",
    "queueShares",
    "strategiesAum",
    "totalAssets",
    "totalSupply",
    "unrealizedLosses",
  ],
  aaveV4: ["available", "hubBorrowed", "hubSupplied", "price", "spokeBorrowed", "spokeSupplied"],
};

for (const [family, fields] of Object.entries(FIELDS))
  test(`${family}: every digit string is its number in full`, () => {
    const got = answers[family]?.digits ?? [];
    assert.deepEqual([...new Set(got.map(([field]) => field))].sort(), fields);
    for (const [field, digits, number] of got) {
      assert.match(digits, /^-?\d+(\.\d+)?$/, field);
      // Morpho's available is stated from the digits' difference; the row has no such number.
      if (family === "morpho" && field === "available") {
        assert.equal(digits, "1000");
        continue;
      }
      assert.ok(Math.abs(Number(digits) - number) <= 1e-12 * Math.abs(number), `${field}: ${digits} / ${number}`);
    }
  });

const number = (s) => Number(s.replaceAll(",", ""));
/** The pages drawn, and how many of their receipts state every digit. */
const FULL = { compoundV3: 14, compoundV2: 8, moonwell: 45, dolomite: 6, fluid: 4, llamalend: 6, morpho: 4 };
const drawn = Object.entries(answers).filter(([, a]) => a.held);

test("each market page states its reads in full", () => {
  assert.deepEqual(
    Object.fromEntries(drawn.map(([k, a]) => [k, a.held.filter(([, approximate]) => !approximate).length])),
    FULL,
  );
});

for (const [family, { held, kept }] of drawn)
  test(`${family}: without the digits the same figures are approximate`, () => {
    assert.equal(kept.length, held.length);
    held.forEach(([v, approximate], i) => {
      const [bare, marked] = kept[i];
      if (v !== bare || approximate) assert.ok(marked, `${v} / ${bare}`);
      assert.ok(Math.abs(number(v) - number(bare)) <= 1e-5 * Math.abs(number(v)), `${v} / ${bare}`);
    });
  });
