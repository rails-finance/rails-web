// The Chart tab's position after an event on Liquity V1, MakerDAO, Compound V2
// and Sky Savings, against the totals of the event's Figures. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/after-stores.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" },
  ),
);

test("every event of the page fixtures states its figures' totals, which its assets come to", () => {
  const families = ["liquity-v1", "makerdao", "compound-v2", "sky-savings"];
  assert.deepEqual(Object.keys(got.events), families);
  for (const f of families) assert.ok(got.events[f] > 10, `${f}: ${got.events[f]}`);
  assert.deepEqual(got.off, []);
});

test("an event with no total gives the reason", () => {
  assert.deepEqual(got.none["liquity-v1"], ["no price for ETH"]);
});

test("the totals are the amounts at their prices, worked by hand", () => {
  const usd = Object.fromEntries(Object.entries(got.worked).map(([f, w]) => [f, w.usd]));
  assert.deepEqual(usd, {
    // 82.8 ETH at $4,567.73447926, 2,009 LUSD owed.
    "liquity-v1": [378_208.41, 2009],
    // 100 ETH at $2,592.289, 90,000 DAI owed.
    makerdao: [259_228.9, 90_000],
    // 5,000 DAI at $1.0002, nothing owed.
    "compound-v2": [5001, 0],
    // 20,000,000 USDS at $1, and no debt side.
    "sky-savings": [20_000_000],
  });
});
