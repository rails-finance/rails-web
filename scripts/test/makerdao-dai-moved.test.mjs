// A MakerDAO event's flow is the DAI that moved. The index serves `dart`, the debt before its stability fee, and the
// CSV and the share image print the flow (lib/sources/api/makerdao-timeline.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/makerdao-dai-moved.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("a repayment of 20,000 DAI reads 20,000 in the CSV, the title and the image", () => {
  const [flow] = out.repaid.flows;
  assert.equal(flow.amount, "20000000000000000000000");
  assert.equal(flow.amountFormatted, 20000);
  assert.equal(out.repaid.csv, "DAI +20000");
  assert.equal(out.repaid.heading, "Repay 20K DAI");
  assert.deepEqual(out.repaid.image, [{ sign: "+", amount: "20.0K", symbol: "DAI" }]);
});

test("DAI drawn beside collateral: the collateral as it moved, the DAI with its fee", () => {
  assert.equal(out.drawn.csv, "ETH +1; DAI -10000");
  assert.equal(out.drawn.heading, "Deposit 1 ETH Generate 10K DAI");
});

test("with no rate at the block, no reader states a DAI amount", () => {
  assert.equal(out.noRate.csv, "DAI not loaded");
  assert.equal(out.noRate.heading, "Repay DAI");
  assert.equal(out.noRate.image[0].amount, "Not loaded");
  assert.equal(out.noRateBoth.csv, "ETH +1; DAI not loaded");
  assert.equal(out.noRateBoth.heading, "Deposit & Repay");
  assert.equal(out.noRateOpen.heading, "Open Deposit 1 ETH");
});

test("the saved vaults' flows carry the DAI that moved", () => {
  const dir = path.join(REPO, "scripts/fixtures/makerdao-position-page");
  let rows = 0;
  for (const file of readdirSync(dir)) {
    const { timeline } = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
    for (const e of timeline.events ?? timeline) {
      const { debtChange, collateralSymbol } = e.context.data;
      for (const f of e.flows) {
        if (f.tokenSymbol === collateralSymbol) continue;
        rows++;
        assert.ok(Math.abs(f.amountFormatted - Math.abs(Number(debtChange))) < 1e-6, `${file} ${e.id}`);
      }
    }
  }
  assert.ok(rows > 0);
});
