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
    forks: ["no price for its collateral", "not stated by this event"],
  });
});

test("a debt the events miss leaves the Chart and the Figures with no total", () => {
  const none = { status: "none", why: "a debt is not listed" };
  assert.deepEqual(got.missing, {
    moonwell: [none, { none: "—" }],
    dolomite: [none, { none: "—" }],
    "compound-v3": ["ready", "a debt is not listed"],
    "aave-v4": [none],
  });
});

test("the live read's debts are held against the events', unless the read is older", () => {
  assert.deepEqual(got.live.dolomite, [[], ["DAI"], []], "listed, a market more, an older read");
  // Listed, on another hub, on no named hub, an older read, too small for a snapshot to list.
  assert.deepEqual(got.live["aave-v4"], [[], ["USDC"], [], [], []]);
});
