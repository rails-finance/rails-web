// An event the page's wallet sent for another owner's position: the answer has
// only that wallet's events there, so a list of what the position owes can miss
// a debt (lib/aave-v4/other-owner.ts). The moved reserve's balances stand; no
// total does, nor a figure built on one. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/aave-v4-other-owner.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" },
  ),
);
const { supply, borrow, repay, liquidation, own, summed, half, noBefore } = got.events;
const others = { supply, borrow, repay, liquidation, summed, half, noBefore };
const [C, D] = [0, 1];

test("each event sent for another owner has no list; the wallet's own keeps its lists", () => {
  for (const [name, e] of Object.entries(others)) assert.deepEqual(e.lists, [null, null], name);
  assert.equal(own.lists[0].length, 1);
  assert.equal(own.lists[1].length, 1);
});

test("no total of the position is stated, and each says why", () => {
  for (const [name, e] of Object.entries(others))
    for (const s of e.sheet.sides) {
      assert.equal(s.total, "—", `${name} ${s.side}`);
      assert.equal(s.totalAmount, null, `${name} ${s.side}`);
      // The Overview does not draw the moved balance as what the side holds.
      assert.deepEqual(s.movedOnly, { owner: e.owner?.toLowerCase() ?? null }, `${name} ${s.side}`);
      assert.match(s.tip, /^Not stated: this event moved another account's position/);
    }
  assert.equal(own.sheet.sides[D].movedOnly, null);
  assert.match(own.sheet.sides[D].total, /^\$/);
});

test("the moved reserve keeps its move and its balance after, one of 0 too", () => {
  assert.deepEqual(borrow.sheet.sides[D].assets, [{ label: "USDC", value: "1000.000001" }]);
  assert.equal(borrow.sheet.sides[D].rows.length, 1);
  assert.deepEqual(repay.sheet.sides[D].assets, [{ label: "USDC", value: "0" }]);
  assert.deepEqual(repay.sheet.sides[D].icons, []);
  assert.deepEqual(
    liquidation.sheet.sides.map((s) => s.assets[0].value),
    ["1.8", "600"],
  );
  // The side it did not move lists nothing.
  assert.deepEqual(borrow.sheet.sides[C].assets, []);
  assert.deepEqual(borrow.rates, [["USDC", "0.0470"]]);
});

test("the figures built on the lists are withheld; the spoke's own reads of the owner stand", () => {
  const { stats } = borrow.sheet;
  for (const key of ["ltv", "borrowable", "collateral-can-fall"]) {
    assert.equal(stats[key][0], "—", key);
    assert.match(stats[key][1], /another account's position/, key);
  }
  assert.notEqual(stats["health-factor"][0], "—");
  assert.equal(stats["liquidation-threshold"][0], "80.00%");
  assert.notEqual(own.sheet.stats.ltv[0], "—");
});

test("a liquidation names no owner: no account's health factor is read in its place", () => {
  assert.equal(liquidation.owner, null);
  assert.notEqual(borrow.owner, got.wallet);
  for (const key of ["health-factor", "collateral-can-fall", "liquidation-threshold"]) {
    assert.equal(liquidation.sheet.stats[key][0], "—", key);
    assert.match(liquidation.sheet.stats[key][1], /does not name the account/, key);
  }
});

test("the words say nothing of what else the position holds or owes", () => {
  assert.ok(borrow.prose.includes("borrow.what") || borrow.prose.includes("borrow.what_hub"), String(borrow.prose));
  const claims = [
    "closed",
    "hf.cleared",
    "repay.all",
    "repay.all_hub",
    "repay.other",
    "liq.cleared_only",
    "borrow.first",
  ];
  for (const [name, e] of Object.entries(others))
    assert.deepEqual(
      e.prose.filter((id) => claims.includes(id)),
      [],
      name,
    );
});

test("a balance not read from the spoke reads “—”, and the move stands", () => {
  const [row] = summed.sheet.sides[D].assets;
  assert.equal(row.label, "USDC");
  assert.equal(row.value, null);
  assert.match(row.why, /that position's balance was not read at this block/);
  assert.deepEqual(
    summed.sheet.sides[D].rows.map((r) => r.value),
    ["−600"],
  );
  // One side read, the other not.
  assert.deepEqual(half.sheet.sides[D].assets, [{ label: "USDC", value: "600" }]);
  assert.equal(half.sheet.sides[C].assets[0].value, null);
  assert.match(half.sheet.sides[C].assets[0].why, /was not read at this block/);
  assert.deepEqual(
    half.sheet.sides[C].rows.map((r) => r.value),
    ["−0.2"],
  );
});

test("with no balance before, the one after is not taken for the move", () => {
  assert.deepEqual(
    noBefore.sheet.sides[D].rows.map((r) => r.value),
    ["+1000"],
  );
  assert.equal(noBefore.sheet.sides[D].assets[0].value, null);
});

test("a group of one other owner's events states no total", () => {
  for (const g of [got.group, got.ofOne]) {
    assert.deepEqual(
      g.sides.map((s) => [s.total, s.totalAmount]),
      [
        ["—", null],
        ["—", null],
      ],
    );
    assert.equal(g.stats.ltv[0], "—");
  }
  assert.deepEqual(got.group.sides[D].movedOnly, { owner: borrow.owner.toLowerCase() });
});

test("events on two positions, or on ones not named, do not read as one sheet", () => {
  // The owner alone keeps each pair apart.
  assert.deepEqual(got.pairs, Array(4).fill([false, true]));
});
