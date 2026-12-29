// The share picture of a Maple position: the largest claim, or that it was not
// read; the principal never stands in for it (ui-jobs 1293).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const pool = (over) => ({ assetSymbol: "USDC", shares: 10, escrowedShares: 0, depositedPrincipal: 900, ...over });
const said = (pools) =>
  JSON.parse(
    execFileSync(
      "npx",
      [
        "tsx",
        "--input-type=module",
        "-e",
        `const m = await import("@/lib/maple/share-card");
         const { mapleShareCardModel } = m.default ?? m;
         const position = { status: "open", peakPools: [], pools: ${JSON.stringify(pools)} };
         process.stdout.write(JSON.stringify(mapleShareCardModel(position, "0x" + "1".repeat(40)).stats.map((s) => s.value)));`,
      ],
      { encoding: "utf8" },
    ),
  );

test("the largest claim that was read", () => {
  assert.deepEqual(said([pool({ currentValue: 120 }), pool({ currentValue: 450 })]), ["450.00 USDC"]);
});

test("a claim that was not read is said so, not replaced by the principal", () => {
  assert.deepEqual(said([pool({ currentValue: 120 }), pool({})]), ["not read"]);
  assert.deepEqual(said([pool({ currentValue: null })]), ["not read"]);
});

test("a pool the wallet has left is passed over", () => {
  assert.deepEqual(said([pool({ currentValue: 120 }), pool({ shares: 0 })]), ["120.00 USDC"]);
});
