// A debt move too small for a row on a Liquity V1, Liquity fork, MakerDAO or
// f(x) sheet: the side keeps its before and after, and reads "Not changed" only
// where nothing moved (ui-jobs 1371). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/small-debt-sheets.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

for (const [name, { small, none }] of Object.entries({
  ...OUT,
  fork: { small: OUT.fork.small.debt, none: OUT.fork.none.debt },
}))
  test(`${name}: a repayment of 0.003 has no row, and the side is not called unchanged`, () => {
    assert.equal(small.rows, 0);
    assert.ok(small.before, "the debt before is stated");
    assert.ok(small.total, "the debt after is stated");
    assert.equal(small.untouched, "After this event");
    assert.equal(none.untouched, null);
  });

test("a fork's adjustment under 0.01 is a small one, and says what it repaid", () => {
  const { small, none } = OUT.fork;
  assert.deepEqual(small.titles, ["Small adjustment", "Small adjustment"]);
  assert.match(small.said, /repaid 0\.003 ebUSD/);
  assert.deepEqual(none.titles, ["No change", "No change"]);
  assert.match(none.said, /unchanged/);
});
