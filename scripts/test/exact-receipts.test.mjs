// A card's receipt states an amount in every digit its log or read holds. A
// double holds about 15, so each family is drawn from its saved histories
// (scripts/verify/fixtures) and the amounts whose integer goes past a double's
// digits are looked for among the card's receipts, digit for digit.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatExact } from "../../lib/utils/format.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { morphoSays, fxDust, ...families } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/exact-receipts.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  ),
);

/** The amounts past a double's digits that each family's saved events hold. */
const HELD = { aaveV3: 3, fx: 5004, liquityV2: 66, pwn: 3, llamalend: 3, morpho: 2 };

const rounded = (exact) => formatExact(Number(exact)).replace(/,/g, "");

for (const family of ["aaveV3", "fx", "liquityV2", "pwn", "llamalend", "morpho"])
  test(`${family}: a receipt holds every digit of its amount`, () => {
    const long = families[family].filter((r) => rounded(r.exact) !== r.exact);
    assert.equal(long.length, HELD[family]);
    const missing = long.filter((r) => !r.drawn.includes(r.exact));
    assert.deepEqual(
      missing.map(
        (r) => `${r.event} ${r.what} ${r.exact}: ${r.drawn.includes(rounded(r.exact)) ? "rounded" : "absent"}`,
      ),
      [],
    );
  });

test("f(x): a balance that moved by less than it prints draws no change", () => {
  assert.deepEqual(fxDust.moved.slice(0, 2), [
    ["collateral", "+1"],
    ["debt", "+1"],
  ]);
  assert.deepEqual(fxDust.dust.slice(0, 2), [
    ["collateral", null],
    ["debt", null],
  ]);
});

test("morpho: a price held without its digits says so", () => {
  assert.deepEqual(morphoSays, { exact: false, rounded: true });
});
