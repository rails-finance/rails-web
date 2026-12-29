// The Chart tab's position after an event on Moonwell, Dolomite, Compound V3,
// Aave V4, Ebisu and Asymmetry, against the totals of the event's Figures.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/after-lending.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" },
  ),
);

test("every event of the page fixtures states its figures' totals, which its assets come to", () => {
  const families = ["moonwell", "dolomite", "compound-v3", "aave-v4", "forks"];
  assert.deepEqual(Object.keys(got.events), families);
  for (const f of families) assert.ok(got.events[f] > 15, `${f}: ${got.events[f]}`);
  assert.deepEqual(got.off, []);
});

test("an event with no total gives the reason", () => {
  assert.deepEqual(got.none, {
    "aave-v4": ["it moved another account's position"],
    forks: [
      { status: "none", unpriced: ["weETH"] },
      { status: "none", why: "this event does not state the position after it" },
    ],
  });
});

test("a debt the events miss leaves the Chart and the Figures with no total", () => {
  const none = { status: "none", why: "the position has a debt its events do not show" };
  assert.deepEqual(got.missing, {
    moonwell: [none, { none: "—" }],
    dolomite: [none, { none: "—" }],
    "compound-v3": ["ready", "the position has a debt its events do not show"],
    "aave-v4": [none],
  });
});

test("the live read's debts are held against the events', unless the read is older", () => {
  assert.deepEqual(got.live.dolomite, [[], ["DAI"], []], "listed, a market more, an older read");
  // Listed, on another hub, on no named hub, an older read, too small for a snapshot to list.
  assert.deepEqual(got.live["aave-v4"], [[], ["USDC"], [], [], []]);
});

test("the totals are the amounts at their prices, worked by hand", () => {
  const near = (got, want) => got.forEach((x, i) => assert.ok(Math.abs(x - want[i]) <= 0.01, `${got} for ${want}`));
  // 0.181 WETH at $1,762.0184; then 200 USDT owed at $0.99917481.
  assert.ok(Math.abs(got.worked.moonwell[0][0] - 318.93) <= 0.01, `${got.worked.moonwell}`);
  near([got.worked.moonwell[1][1]], [199.83]);
  // 10 WETH at $2,879.3325; then 12,000 USDC owed at $1.
  near(got.worked.dolomite[0], [28_793.33, 0]);
  near([got.worked.dolomite[1][1]], [12_000]);
  // 20,000 USDC at $0.9998; later, in one transaction, 6 WETH at $2,662.76
  // and 4 wstETH at $3,221.94, with 20,900 USDC owed.
  near(got.worked["compound-v3"][0], [19_996, 0]);
  near(got.worked["compound-v3"][1], [28_864.32, 20_895.82]);
  // 24 WETH at $3,261.6168; then 30,000 USDC owed at $0.999982.
  near(got.worked["aave-v4"][0], [78_278.8, 0]);
  near([got.worked["aave-v4"][1][1]], [29_999.46]);
  // 2.338061774 at $2,641.652 (Ebisu), 0.116903089 at $52,833.03 (Asymmetry); 2,002.10956 owed.
  near(got.worked["ebisu-sample"], [6176.35, 2002.11]);
  near(got.worked["asymmetry-sample"], [6176.34, 2002.11]);
});

test("collateral with no price is named, a debt with none has no total", () => {
  const { priced, unpriced, dust, movedUnpriced, noneOfItPriced, debtUnpriced, toggle } = got.cases;
  assert.deepEqual(priced.slice(0, 3), [6000, 1500, null]);
  assert.doesNotMatch(priced[3], /without/);
  assert.deepEqual(unpriced.slice(0, 3), [6000, 1500, "without MORPHO"]);
  assert.match(unpriced[3], /leaves out 5 MORPHO/);
  assert.deepEqual(dust.slice(0, 3), [6000, 1500, "without MORPHO"]);
  assert.deepEqual(movedUnpriced, ["MORPHO"]);
  assert.deepEqual(noneOfItPriced, ["MORPHO"]);
  assert.deepEqual(debtUnpriced, ["MORPHO"]);
  assert.equal(toggle, "the event's Figures state no total");
});
