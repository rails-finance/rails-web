// An amount shown as exact comes from the log's integer (ui-jobs 1331): the
// Aave V3 and SparkLend builders' strings, and every family's Token Flows. A
// balance that opens reads 0 before, whatever unit the token's index maths
// leaves between after and change.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { formatUnitsExact, decimalSub } = await import("../../lib/utils/format.ts");
const { drawnBefore, laneBalanceRows, placesOf, roundingLine } = await import("../../lib/aave-family/lane-rows.ts");
const { rowChainBalanceProv } = await import("../../lib/aave-v3/event-provenance.ts");
const { assertDays, assertLegs } = await import("../verify/lib/flow-day-states.ts");
const { eventMoves } = await import("../../lib/shared/event-moves.ts");
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { amounts, opened, unit } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/exact-amounts.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);

for (const family of ["aave-v3", "spark"])
  test(`${family}: each amount of the saved rows is its integer, digit for digit`, () => {
    const mine = amounts.filter((a) => a.family === family);
    assert.ok(mine.length > 100, `${mine.length} amounts`);
    assert.ok(
      mine.some((a) => a.text !== String(Number(a.text))),
      "none is past a double's digits",
    );
    for (const a of mine) assert.equal(a.text, formatUnitsExact(a.raw, a.places), `${a.id} ${a.what}`);
  });

test("a row that opens a balance draws 0 before it", () => {
  const chain = opened.filter((o) => o.basis === "chain");
  assert.ok(chain.length > 0, "no saved row opens a balance the chain valued");
  assert.deepEqual(
    chain.filter((o) => o.before !== "0"),
    [],
  );
  assert.deepEqual(unit, { derived: "0.000000000000000001", stated: "0", opening: "0" });
});

test("where 0 plus the change misses the balance after, the receipt says it is the token's rounding", () => {
  const plain = (s) => s.replace(/[,+]/g, "").replace("\u2212", "-");
  const off = (o) => decimalSub(plain(o.after), plain(o.change)) !== "0";
  const chain = opened.filter((o) => o.basis === "chain" && o.change);
  assert.ok(chain.some(off) && !chain.every(off));
  for (const o of chain)
    assert.equal(/which its rounding leaves\.$/.test(o.says), off(o), `${o.id} ${o.after} ${o.change}`);
});

test("the rounding line counts units of the token, whatever its decimals", () => {
  const says = (places, before, change, after) => roundingLine({ before, change, after, places }) !== "";
  // [decimals, one unit, two, three]
  for (const [places, one, two, three] of [
    [2, "0.01", "0.02", "0.03"],
    [6, "0.000001", "0.000002", "0.000003"],
    [18, "0.000000000000000001", "0.000000000000000002", "0.000000000000000003"],
  ]) {
    assert.ok(says(places, "0", "5", decimalSub("5", `-${one}`)), `${places}: one over`);
    assert.ok(says(places, one, "5", "5"), `${places}: one under`);
    assert.ok(says(places, two, "5", "5"), `${places}: two`);
    assert.ok(!says(places, three, "5", "5"), `${places}: three`);
    assert.ok(!says(places, "1", "5", "6"), `${places}: none`);
  }
  // A millionth of an 18-decimal token is 10^12 units, and one of 6 decimals is one.
  assert.ok(!says(18, "0.000001", "5", "5"));
  assert.ok(!says(null, "0.000001", "5", "5"));
});

test("a token's decimals are read off a balance stated both ways", () => {
  assert.equal(placesOf(["1.5", "1500000"]), 6);
  assert.equal(placesOf(["200", "200000000"]), 6);
  assert.equal(placesOf(["0", "0"], ["2.5", "2500000000000000000"]), 18);
  assert.equal(placesOf(["12.34", "1234"]), 2);
  assert.equal(placesOf(["0", "0"], [undefined, "5"], ["1.5", undefined]), null);
  // A string a double made is not its integer's.
  assert.equal(placesOf(["1.3900000000000001", "1390000000000000000"]), null);
});

test("a before worked as after − change meets the change, and no receipt says it misses", () => {
  const row = { stated: "10000.000001", after: "10050", change: "50" };
  const before = drawnBefore(row);
  assert.equal(before, "10000");
  const coords = { blockNumber: 1, txHash: "0x1" };
  const shown = { stated: before, other: row.after, change: row.change, places: 6 };
  const receipt = rowChainBalanceProv("USDC", "supply", "before", coords, shown);
  assert.equal(receipt.formula, "after − change");
  assert.doesNotMatch(receipt.summary, /rounding/);
  const after = { scaled: "1", index: "1", stated: row.after, other: before, change: row.change, places: 6 };
  assert.doesNotMatch(rowChainBalanceProv("USDC", "supply", "after", coords, after).summary, /rounding/);
  // With the scaled balance held, the row draws the balance it states, and both receipts say so.
  assert.equal(drawnBefore({ ...row, scaled: "99" }), row.stated);
  assert.equal(laneBalanceRows({ ...shown, scaled: "99", when: "before", indexWord: "i" }).inputs[0].value, "99");
  for (const [when, v] of [
    ["before", { ...shown, scaled: "99", stated: row.stated }],
    ["after", { ...after, other: row.stated }],
  ])
    assert.match(rowChainBalanceProv("USDC", "supply", when, coords, v).summary, /which its rounding leaves\.$/);
});

test("the flow-legs checks take a float's last bit, and fail on one unit of the token", () => {
  const legs = (amount) => ({ e: [{ symbol: "USDC", leg: "supplied", amount }] });
  const days = (amount) => [{ day: 1, held: { "collateral:usdc": amount }, cum: {}, cells: {} }];
  assertLegs(legs(2929.909402), legs(2929.9094020000002));
  assertDays(days(2929.909402), days(2929.9094020000002));
  assert.throws(() => assertLegs(legs(2000000.000001), legs(2000000.000002)));
  assert.throws(() => assertDays(days(2000000.000001), days(2000000.000002)));
  assert.throws(() => assertLegs({}, legs(1)));
});

/** Every saved event with flows, by family. */
const events = new Map();
const collect = (x) => {
  if (!x || typeof x !== "object") return;
  if (
    Array.isArray(x.flows) &&
    x.context?.protocol &&
    x.flows.every((f) => typeof f?.amount === "string" && typeof f.amountFormatted === "number")
  ) {
    const family = x.context.protocol;
    events.set(family, [...(events.get(family) ?? []), x]);
    return;
  }
  for (const v of Object.values(x)) collect(v);
};
for (const dir of ["scripts/fixtures", "scripts/verify/fixtures"])
  for (const f of readdirSync(path.join(REPO, dir), { recursive: true }))
    if (String(f).endsWith(".json")) collect(JSON.parse(readFileSync(path.join(REPO, dir, String(f)), "utf8")));

test("Token Flows: each family's amounts are the flows' integers, at the size and sign they had", () => {
  let flows = 0;
  for (const [family, rows] of events)
    for (const e of rows) {
      const moves = eventMoves(e);
      if (moves.length !== e.flows.length) continue;
      e.flows.forEach((f, i) => {
        const m = moves[i];
        // A liquidation's row can list its fields in place of its flows.
        if (f.decimalsUnread || m.symbol !== f.tokenSymbol || Number(m.amount) !== f.amountFormatted) {
          const near =
            Math.abs(Number(m.amount) - f.amountFormatted) <= 1e-12 * Math.max(1, Math.abs(f.amountFormatted));
          assert.ok(f.decimalsUnread || near || m.as, `${family} ${e.id}: ${m.amount} for ${f.amountFormatted}`);
          if (m.as) return;
        }
        flows++;
        assert.equal(m.amount, formatUnitsExact(f.amount, f.tokenDecimals), `${family} ${e.id}`);
        if (!m.as) assert.equal(m.sign, f.direction === "in" ? "+" : "-", `${family} ${e.id}`);
      });
    }
  assert.ok(events.size >= 18, `${events.size} families`);
  assert.ok(flows > 3000, `${flows} flows`);
});

test("no builder of the index's rows makes an amount string from a double", () => {
  const dir = path.join(REPO, "lib/sources/api");
  const bad = readdirSync(dir)
    .filter((f) => f.endsWith(".ts"))
    .flatMap((f) =>
      readFileSync(path.join(dir, f), "utf8")
        .split("\n")
        .flatMap((l, i) => (/\bString\(\s*scale\w*\(|`\$\{scale\w*\(/.test(l) ? [`${f}:${i + 1} ${l.trim()}`] : [])),
    );
  assert.deepEqual(bad, [], "use formatUnitsExact(raw, decimals) (lib/utils/format.ts)");
});
