// A token whose decimals did not load has no scale: on the event sheet its
// amount, its dollars, its side's total and every figure worked out from them
// read "—", and the rest of the sheet stands (components/shared/sheet-unread.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);
const file = (p) => fileURLToPath(new URL(p, root));
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      file("node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      file("tsconfig.json"),
      file("scripts/test/sheet-unread-decimals.render.mjs"),
    ],
    { cwd: fileURLToPath(root), encoding: "utf8" },
  ),
);
/** Each family's figures: the collateral's, the debt's, those worked out from
 *  both, and those no amount enters. */
const FIGURES = {
  aave: {
    collateral: ["$3,000"],
    debt: ["−500", "−$500", "1,500", "$1,500"],
    both: ["2.49", "59%", "50.00%", "$900"],
    apart: ["80.00%", "83.00%"],
  },
  morpho: {
    collateral: ["11.21"],
    debt: ["79.87", "12,448.25", "2,500", "14,948.25"],
    both: ["40.8%", "52%", "16,554.75"],
    apart: ["2.02%", "86.0%", "3,268.44"],
  },
  pwn: { collateral: ["total, explain 2 "], debt: ["3,000"], both: [], apart: ["Running"] },
  compound: { collateral: ["0.0998", "$7,044"], debt: ["3,500", "$3,499"], both: [], apart: [] },
};

for (const [family, f] of Object.entries(FIGURES)) {
  const all = Object.values(f).flat();
  test(`${family}: with its tokens read the sheet states every figure`, () => {
    for (const x of all) assert.ok(got[family].read.includes(x), `${x} missing: ${got[family].read}`);
  });
  for (const side of ["collateral", "debt"]) {
    if (!got[family][side]) continue;
    test(`${family}: the ${side} token's decimals not read, nothing it enters is stated`, () => {
      const shown = got[family][side];
      const other = side === "collateral" ? "debt" : "collateral";
      for (const x of [...f[side], ...f.both]) assert.ok(!shown.includes(x), `${x} is stated: ${shown}`);
      for (const x of [...f[other], ...f.apart]) assert.ok(shown.includes(x), `${x} is gone: ${shown}`);
      assert.ok(shown.includes("—"));
    });
  }
}

test("the price row keeps its gas and its words and leaves out the profit", () => {
  assert.match(got.price.read, /\$3\.00 Partially liquidated Profit \+\$1,234/);
  assert.equal(got.price.unread, "$3.00 Partially liquidated");
});
