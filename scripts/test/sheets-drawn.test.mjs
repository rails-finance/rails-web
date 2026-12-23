// A sheet worked out on first read (components/shared/sheet-on-read.ts) still
// draws its two sides, and the test for having one, asked before any figure is
// worked out, answers for each kind of row. The rows are drawn in
// scripts/test/sheets-drawn.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/sheets-drawn.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const twoSides = (s, what) => {
  assert.deepEqual(s?.sides, ["collateral", "debt"], what);
  assert.equal(s.totals, 2, what);
};

test("Fluid: every row that states both balances draws two sides, an NFT move none", () => {
  for (const { kind, sheet } of got.fluid)
    if (kind === "mint" || kind === "transfer") assert.equal(sheet, null, kind);
    else twoSides(sheet, kind);
});

test("Fluid: a row lacking a balance draws no sheet, and a balance of 0 is stated", () => {
  assert.equal(got.noCollateral, null);
  assert.equal(got.noDebt, null);
  twoSides(got.zeroDebt);
});

test("PWN: a loan's creation, repayment and default draw two sides, its other rows none", () => {
  for (const k of ["created", "paidBack", "defaulted"]) twoSides(got.pwn[k], k);
  for (const k of ["claimed", "minted", "noReplay"]) assert.equal(got.pwn[k], null, k);
});
