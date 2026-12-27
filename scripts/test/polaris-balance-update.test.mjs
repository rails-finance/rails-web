// The cdpManager's touchCDP (operation 4) reads "Balances updated" wherever a
// CDP's event is named, and its explanation names the parts that moved, with
// their figures. Drawn by polaris-balance-update.render.mjs through tsx.
// Run: npm test
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const R = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--require",
      "./scripts/test/yaml-require.cjs",
      "--import",
      "tsx",
      "--no-warnings",
      "scripts/test/polaris-balance-update.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

test("operation 4 alone reads Balances updated: label, row, heading, title and filter", () => {
  const updates = R.rows.filter((r) => r.operation === 4);
  assert.ok(updates.length > 0);
  for (const r of R.rows) assert.equal(r.update, r.operation === 4);
  for (const r of updates) assert.deepEqual(r.names, Array(5).fill("Balances updated"));
  for (const r of R.rows) if (r.operation !== 4) assert.ok(!r.names.includes("Balances updated"));
});

test("a balance update names the parts that moved, with their figures", () => {
  assert.match(R.parts, /This event brought in what had built up since the last one: /);
  assert.match(
    R.parts,
    /interest \+1\.5 USDp, stability gains −0\.25 USDp, and market trades −0\.5\d* pETH and \+20 USDp/,
  );
  assert.doesNotMatch(R.parts, /reward|PSM/);
});

test("another account's update says so, and an empty one says nothing had built up", () => {
  assert.match(R.keeper, /An account other than the holder sent this event, bringing in .*interest \+1\.5 USDp/);
  assert.match(R.empty, /moved no collateral or debt, and nothing had built up since the last one/);
});
