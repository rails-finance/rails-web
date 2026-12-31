// A dollar row of a group's sheet is "—" with the reason wherever one of its
// events with an amount has no worth, and never a sum of the rest; the amounts
// beside it stand (ui-jobs 1368).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decimalAdd, formatNumber } from "../../lib/utils/format.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { aaveV4, goldp, tiny, aave } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/group-worths.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);

const rowsOf = (sides, side) => Object.fromEntries(sides.find((s) => s.side === side).rows.map((r) => [r.key, r]));
const dash = (r, why) => {
  assert.equal(r?.usd, "—", JSON.stringify(r));
  assert.match(r.why, why);
};

test("Aave V4: an asset missing from one of the two balances leaves the interest and the market move unstated, on the event and its group", () => {
  const [whole, one] = aaveV4;
  assert.equal(rowsOf(whole.group, "collateral")["group-interest"].usd, "$20");
  const [interest, market] = one.carry[0];
  dash(interest, /Not stated: WETH stood in the balances/);
  dash(market, /Not stated: WETH stood in the balances/);
  const rows = rowsOf(one.group, "collateral");
  dash(rows["group-interest"], /a member's figure has none/);
  dash(rows["group-market"], /a member's figure has none/);
  assert.equal(rows["group-USDC"].usd, "$1,500");
});

test("Polaris: a GOLDp event with no gold price blanks its group's dollars and leaves the amounts", () => {
  const [whole, one] = [rowsOf(goldp.whole, "debt"), rowsOf(goldp.one, "debt")];
  for (const key of ["group-interest", "group-GOLDp"]) {
    assert.match(whole[key].usd, /^\$[\d,.]+$/);
    dash(one[key], /a member's figure has none/);
    assert.equal(one[key].amount, whole[key].amount);
  }
  const why = (rows) => rows.filter((r) => r.usd === "\u2014").map((r) => r.why);
  const [own, next] = goldp.alone.map(why);
  assert.ok(
    own.length > 1 && own.every((w) => /the (GOLDp|pETH) price at this event was not read\.$/.test(w)),
    own.join("\n"),
  );
  assert.ok(
    next.length > 0 && next.every((w) => /price at the previous event was not read\.$/.test(w)),
    next.join("\n"),
  );
  const none = why(goldp.noFeed);
  assert.ok(none.length > 1 && none.every((w) => /the prices at this event were not read\.$/.test(w)), none.join("\n"));
});

test("Polaris: a group with an interest under a millionth draws its sheet, and its interest is the sum of the full amounts", () => {
  assert.ok(
    tiny.interest.some((n) => Number(n) > 0 && Number(n) < 1e-6),
    tiny.interest.join(", "),
  );
  assert.ok(tiny.group, "the group has a sheet");
  const sum = tiny.interest.reduce((n, x) => n + Number(x), 0);
  assert.equal(rowsOf(tiny.group, "debt")["group-interest"].amount, formatNumber(sum));
  assert.equal(
    tiny.exact,
    tiny.interest.reduce((a, x) => decimalAdd(a, x), "0"),
  );
});

test("Aave V3 and SparkLend: an event with no price leaves its group's dollars a dash that says whether it was not read or there is none", () => {
  const [whole, one, none] = [aave.whole, aave.one, aave.none].map((g) => rowsOf(g, "collateral"));
  for (const key of ["interest-WETH", "group-WETH"]) {
    assert.match(whole[key].usd, /^\$[\d,.]+$/);
    for (const g of [one, none]) {
      dash(g[key], /the WETH price near this event was not read/);
      assert.equal(g[key].amount, whole[key].amount);
    }
  }
  for (const g of [one, none]) dash(g["group-market"], /has none/);
  assert.equal(aave.one[0].before.usd, "$2,000");
  dash(aave.none[0].before, /WETH price near this event was not read/);
  dash(rowsOf(aave.zero, "collateral")["group-WETH"], /WETH has no price at this block/);
});

test("an event that moved none of the asset takes nothing from the sum", () => {
  assert.equal(rowsOf(aave.still, "collateral")["group-WETH"].usd, rowsOf(aave.whole, "collateral")["group-WETH"].usd);
});

test("a family that prices no row draws no dollars and no dash", () => {
  const [side] = aave.tokensOnly;
  for (const r of [side.before, ...side.rows, ...side.breakdown]) assert.equal(r.usd, null, r.key);
});
