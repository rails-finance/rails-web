// The f(x) position page's parts beyond its overview: what the pool moved with
// no transaction of the owner's (lib/fx/pool-moved.ts), the lines that state
// it, the strip's marks under a filter, what rebalances cost, the headlines'
// tips and the fixture switch.
// The states are drawn in scripts/test/fx-position-page.render.mjs.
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
      "scripts/test/fx-position-page.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

test("what the pool moved equals the reads at the ends of every quiet stretch", () => {
  const names = Object.keys(got.totals);
  assert.equal(names.length, 8);
  for (const name of names) {
    const { replay, stretches } = got.totals[name];
    assert.ok(Math.abs(replay.collateral - stretches.collateral) < 1e-8, `${name}: collateral`);
    // On a 1.19M fxUSD debt, the replay takes a rise of 0.0009 fxUSD before
    // the liquidation at block 21,763,518 as the reads' rounding.
    const slack = name === "liquidated-many" ? 1e-3 : 1e-6;
    assert.ok(Math.abs(replay.added - replay.cleared - stretches.debt) < slack, `${name}: debt`);
  }
});

test("the latest loan's part and the earlier loans' add to the whole history's", () => {
  const [whole, latest, before] = got.marks.life;
  for (const k of ["collateral", "cleared", "added"]) {
    assert.ok(Math.abs(whole[k] - latest[k] - before[k]) < 1e-9, k);
  }
  assert.ok(before.cleared > 0 && latest.cleared > 0);
});

test("the note's line names each move once, and says what it covers", () => {
  assert.equal(
    got.lines.all,
    "With no transaction from its owner, the pool took 0.73 stETH of its collateral, cleared 1.7K fxUSD of its debt and added 5.75 fxUSD of other positions' bad debt.",
  );
  assert.match(got.lines.last, /bad debt since the position was last opened\.$/);
  assert.match(got.lines.whole, /collateral and cleared 1\.7K fxUSD of its debt over the position's whole history\.$/);
  assert.match(got.lines.one, /the pool took 0\.73 stETH of its collateral\.$/);
  assert.equal(got.lines.none, "");
});

test("without the pool's readings the line says so and gives no total", () => {
  assert.match(got.lines.failed, /is not shown, because its figures at the position's events could not be read\./);
  assert.match(got.lines.unsettled, /is not shown until its figures for the position now have been read\./);
  assert.match(got.lines.mismatch, /do not match what that event does\./);
  // A side of what the position holds now unread: what moved since is not known.
  assert.deepEqual(got.marks.halfSettled, [null, null]);
  for (const k of ["failed", "mismatch", "unsettled", "reading"]) assert.doesNotMatch(got.lines[k], /\d/);
  assert.equal(got.lines.reading, "");
});

test("funding is stated while the pool charges it; the holder with who opened the position", () => {
  assert.equal(
    got.lines.funding,
    "Funding takes collateral at 4.34% a year now, about 0.09 stETH a year on this position.",
  );
  assert.equal(got.lines.noFunding, "");
  assert.equal(got.lines.held, "Held by 0xaaaa…aaaa since 15 Jun 2025.");
  assert.equal(got.lines.heldOpened, "Held by 0xaaaa…aaaa since 15 Jun 2025, opened by 0xbbbb…bbbb.");
});

test("the strip marks the days of the rows left, at the whole history's balances", () => {
  assert.deepEqual(got.marks.days, got.marks.ownDays);
  assert.equal(got.marks.count[0], got.marks.count[1]);
  assert.deepEqual(got.marks.balances[0], got.marks.balances[1]);
  assert.equal(got.marks.none, null);
});

test("the LTV's tip names the tick and the ticks above it, and neither without the read", () => {
  assert.match(got.overview.above, /The position sits in the pool's tick #4718\..*: 12 such ticks are above it\./);
  assert.match(got.overview.top, /the highest one with debt, which is this one\./);
  assert.match(got.overview.above, /Redemption is closed now/);
  assert.doesNotMatch(got.overview.unread, /tick #|Redemption is/);
  assert.match(got.overview.unread, /A line of the page's\./);
});

test("what rebalances cost is the collateral's worth over the debt, beside the pool's bounty", () => {
  const c = got.costs.redemptions;
  assert.equal(c.rebalances, 140);
  assert.ok(Math.abs(c.cost.bounty - c.cost.cleared * 0.025) < 1e-6);
  assert.equal(
    c.words,
    "•At the oracle's min price at the block before each, the collateral rebalances took was worth 5,715.25 fxUSD, 146.31 fxUSD more than the 5,568.94 fxUSD of debt they cleared. The pool's 2.5% bounty on that debt, which the owner pays, comes to 139.22 fxUSD; the 7.08 fxUSD between the two is the price's change from that block to the rebalance's, with any funding the pool took in the rebalance's block.",
  );
  assert.match(
    got.costs["liquidated-many"].words,
    /That is the pool's 2\.5% bounty on the debt, which the owner pays\.$/,
  );
  // No rebalance, or a bounty unread: nothing is said.
  assert.equal(got.costs["closed-withdrawn"].cost, null);
  assert.equal(c.unread, null);
  // Each figure has its receipt.
  assert.equal(c.receipts, 5);
  assert.equal(got.costs["liquidated-many"].receipts, 3);
  // A redemption in a rebalance's block leaves the rebalance's part unknown.
  assert.equal(c.mixed, null);
  assert.ok(Object.values(got.costs).every((x) => x.shared === 0));
});

test("the collateral's tip gives the LTV a withdrawal can go to", () => {
  assert.match(
    got.overview.above,
    /The owner can withdraw collateral while the LTV afterwards is at or under 85(\.\d+)?% at the oracle's min price\./,
  );
});

test("the export states the collateral the pool took, and nothing of it unread", () => {
  assert.match(got.markdown.read, /\*\*Moved by the pool on collateral:\*\* took 0\.728 stETH/);
  assert.doesNotMatch(got.markdown.unread, /Moved by the pool on collateral/);
});

test("the fixtures are read for their position alone, and never in production", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(got.fixtures).map(([k, f]) => [k, f.status])), {
    sample: "open",
    open: "open",
    liquidated: "closed",
    "pool-liquidation": "closed",
    unpriced: "open",
  });
  for (const f of Object.values(got.fixtures)) assert.ok(f.events > 0 && f.other === null);
  assert.deepEqual(got.off, [null, null]);
});

test("an event with no price takes the nearest within 7 days, else its collateral has no figure", () => {
  const u = got.unpriced;
  assert.deepEqual(u.none, ["none", null, null]);
  assert.equal(u.pricing.none, 1);
  assert.deepEqual([...new Set(u.legs)], ["stETH"]);
  assert.deepEqual(u.stands, [[0, null]]);
  assert.match(u.why.join(), /stETH has no figure at an event where .*nor one within 7 days of it\./);
  assert.deepEqual(u.before, ["nearest", u.beforePrice, -4]);
  assert.deepEqual(u.far, ["none", null, null]);
});

test("with no price read now, the last one within 7 days stands and says so", () => {
  const [near, far] = got.unpriced.today;
  assert.equal(near.priced, true);
  assert.match(near.why, /its current price was not read/);
  assert.deepEqual(far, { priced: false, unpriced: true });
});

test("a rebalance run's sheet states the position after its last block, on the page's read", () => {
  const { members, after, read, panels, alone, unread } = got.runSheet;
  assert.equal(members, 4);
  assert.deepEqual(panels, ["risk", "limits"]);
  read.forEach((v, i) => assert.ok(Math.abs(after[i] - v) < 1e-9, `${after[i]} is not ${v}`));
  // The block's move counts once where two members share the block.
  const { one, sharedBlock } = got.runSheet;
  const bare = (s) => s.map(({ rows, ...x }) => ({ ...x, rows: rows.map(([amount]) => amount) }));
  assert.ok(one.some((s) => s.rows.length > 0));
  assert.deepEqual(bare(sharedBlock), bare(one));
  // A closed card outside a group reads nothing, and a missed block waits.
  assert.equal(alone, null);
  assert.equal(unread, null);
});

test("a block's figures name the block where it holds several of the position's events, of any kind", () => {
  const { single, rebalances, mixed } = got.runSheet.words;
  const lines = (coll, debt) => [
    ["Before this block", "After this block", [coll]],
    ["Before this block", "After this block", [debt]],
  ];
  const two = " · this block (2 rebalances)";
  assert.deepEqual(rebalances.sides, lines(`Taken by the rebalance${two}`, `Cleared by the rebalance${two}`));
  assert.deepEqual(mixed.sides, lines("This block’s events", "This block’s events"));
  for (const s of [rebalances, mixed]) assert.deepEqual([s.levels, s.said, s.tx], ["block", null, single.tx]);
  assert.deepEqual(single.sides, [
    ["Before this event", null, ["Taken by the rebalance"]],
    ["Before this event", null, ["Cleared by the rebalance"]],
  ]);
  assert.equal(single.levels, null);
  assert.ok(single.said.includes("The debt on the position once this event was done."));
});
