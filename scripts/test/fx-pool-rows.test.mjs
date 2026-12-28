// A rebalance, a redemption and a pool-wide liquidation say what this position
// lost before what the run did across the pool or the tick (rails-ops ui-jobs
// 1243). The rows are recorded ones, drawn in fx-pool-rows.render.mjs.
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
      "scripts/test/fx-pool-rows.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const own = (rows) => rows.find((r) => r.startsWith("This position"));
const whole = (rows) => rows.find((r) => r.startsWith("The whole "));
/** A wei integer to three places, as the page prints it. */
const three = (wei) => (Number(wei) / 1e18).toLocaleString("en-US", { maximumFractionDigits: 3 });
const fell = (side, { before, after }) => three(BigInt(before[side]) - BigInt(after[side]));

test("the position's sentence comes before the pool's, with the falls between its two reads", () => {
  for (const [name, unit] of [
    ["pool", "stETH"],
    ["tick", "stETH"],
    ["wbtc", "WBTC"],
    ["redemption", "stETH"],
  ]) {
    const [rows, raw] = [got[name], got.raw[name]];
    assert.ok(rows.indexOf(own(rows)) < rows.indexOf(whole(rows)), name);
    assert.ok(
      own(rows).startsWith(
        `This position: its debt fell by ${fell("debts", raw)} fxUSD to ${three(raw.after.debts)}, and its collateral by ${fell("colls", raw)} ${unit} to ${three(raw.after.colls)}. Its LTV went from `,
      ),
      own(rows),
    );
    assert.match(own(rows), /%, and it stays open\.$/);
  }
});

test("a fall is taken from the reads' digits: one wei is a fall, a rise is a rise", () => {
  assert.match(own(got.wei), /its debt fell by &lt;0\.000001 fxUSD to/);
  assert.match(own(got.rose), /its debt rose by 1 fxUSD to 44,998\.768, and its collateral fell by/);
});

test("the second label is the tick's only where the run covered one tick", () => {
  for (const name of ["pool", "wbtc", "redemption", "liquidation"]) assert.match(whole(got[name]), /^The whole pool: /);
  assert.match(whole(got.tick), /^The whole tick: a keeper \(0x[^)]+\) rebalanced tick #5158,/);
  assert.match(whole(got.pool), /from the top tick down, including tick #5091, where this position’s shares sat\./);
  assert.match(
    whole(got.redemption),
    /redeemed fxUSD .* repaid 999,075\.881 fxUSD of debt and paid out 433\.532 wstETH/,
  );
});

test("the pool's collateral is also in the position's unit, at that block's rate alone", () => {
  assert.match(whole(got.pool), /took 39\.787 wstETH of collateral \(48\.771 stETH\)\.$/);
  // The block before's rate stands in for nothing.
  assert.match(whole(got.noRate), /took 39\.787 wstETH of collateral\.$/);
  assert.match(whole(got.wbtc), /took 2\.528 WBTC of collateral\.$/);
});

test("a read that did not answer gives no fall and says so; one still out says nothing", () => {
  for (const rows of [got.unread, got.noBefore])
    assert.equal(own(rows), "This position: how far its debt and collateral fell was not read. It stays open.");
  assert.match(own(got.noColl), /to 42,772\.512\. How far its collateral fell was not read\./);
  assert.equal(own(got.reading), undefined);
});

test("rows sharing a block say the falls are the block's", () => {
  assert.match(own(got.peers), /^This position, over this block with its 2 rebalances: its debt fell by/);
});

test("a pool-wide liquidation says an emptied position fell to 0, and one it left open stays open once", () => {
  assert.equal(
    own(got.liquidation),
    "This position: its debt fell by 2.105 fxUSD to 0, and its collateral stayed at 0 stETH.",
  );
  assert.doesNotMatch(got.liquidation.join(" "), /stays open/);
  for (const rows of [got.partLiquidated, got.pool, got.tick, got.redemption])
    assert.equal(rows.join(" ").match(/stays open/g).length, 1);
});

test("the event's title carries no figure of the pool's", () => {
  assert.equal(got.headings[0], "A keeper’s rebalance of the wstETH pool reached this position.");
  for (const h of got.headings) assert.doesNotMatch(h, /fxUSD|of collateral/);
});

test("the export names whose amount each is, and says where the position's was not read", () => {
  assert.match(
    got.md.pool,
    /\| this position −0\.97\d* stETH; whole pool −39\.787\d* wstETH \(48\.771\d* stETH\) \| this position −2,225\.25\d* fxUSD; whole pool repaid 112,024\.66\d* \|/,
  );
  assert.match(got.md.tick, /; whole tick −/);
  assert.doesNotMatch(got.md.wbtc, /\(\d/);
  assert.match(got.md.unread, /this position not read; whole pool −39\.787\d* wstETH \| this position not read; whole/);
});
