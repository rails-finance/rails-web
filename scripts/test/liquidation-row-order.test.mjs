// The order a liquidation's amounts stand in on the timeline (ui-jobs 1379,
// components/shared/spine-column.tsx `warningOrder`): the amount seized on the
// first line beside the debt cleared and the owner's surplus below it. A
// liquidation with no surplus keeps the spine's order. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const { rows, phone, grouped, groups } = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/liquidation-row-order.render.mjs"],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const sides = ({ left, right }) => ({ left, right });

test("Liquity V1 draws the ETH seized beside the debt, and the surplus below it", () => {
  assert.deepEqual(sides(rows.v1), { left: ["55.65", "4.35"], right: ["100K"] });
  assert.match(rows.v1.phoneName, /: 55\.65 ETH seized, 4\.35 ETH surplus, 100,000 LUSD cleared$/);
  assert.deepEqual(phone.v1, ["55.65", "100K", "4.35"]);
});

test("Liquity V2 draws the collateral liquidated beside the debt, and the surplus below it", () => {
  assert.deepEqual(sides(rows.v2), { left: ["128.91", "4.22"], right: ["97K"] });
  assert.match(rows.v2.phoneName, /: 128\.91 WETH liquidated, 4\.22 WETH surplus, 97,028 BOLD cleared$/);
  assert.deepEqual(phone.v2, ["128.91", "97K", "4.22"]);
});

test("a Liquity V2 fork draws the same order", () => {
  assert.deepEqual(sides(rows.asymmetry), { left: ["0.0949", "0.0112"], right: ["2.1K"] });
  assert.match(rows.asymmetry.phoneName, /: 0\.0949 tBTC liquidated, 0\.0112 tBTC surplus, 2,103 USDaf cleared$/);
});

test("Polaris draws the pETH seized beside the debt, its surplus in the head", () => {
  assert.deepEqual(sides(rows.polaris), { left: ["156.79"], right: ["1.0M"] });
  assert.match(rows.polaris.phoneName, /^Liquidated · 12\.7582 pETH surplus, /);
});

test("a liquidation that seized two tokens and left no surplus keeps the spine's order", () => {
  assert.deepEqual(sides(rows.llamalend), { left: ["13K", "3.9"], right: ["20K"] });
});

test("a group that sums several liquidations keeps the spine's order", () => {
  assert.deepEqual(sides(groups.llamalend), { left: ["7.8"], right: ["40K"] });
  assert.deepEqual(sides(groups.twoCollaterals), { left: ["0.5", "2"], right: ["900"] });
});

test("no Trove family groups its liquidations, so no group sums a surplus", () => {
  assert.deepEqual(grouped, { v1: false, v2: false, asymmetry: false });
});
