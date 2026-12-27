// An Earn Pool deposit's and a Floor Loan's timeline rows draw what they moved
// on lines from the spine, as a position's rows do: the deposit, the pETH gain
// and the collateral each in its side's colour, a repayment into the position
// and a borrow out of it. The cards are .tsx and import through `@/`, so they
// render in tsx (polaris-sp-loan-spine.render.mjs). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const R = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/polaris-sp-loan-spine.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

/** Each line's side and the way it runs, in the order drawn. */
const lines = (html) =>
  [...html.matchAll(/data-flank-line="([^"]+)" data-flank-curve="([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`).sort();

const CASES = {
  provided: ["collateral right"],
  withdrawn: ["collateral left", "neutral left", "paid-in left"],
  opened: ["collateral right", "debt left"],
  repaid: ["debt right"],
};

for (const [name, want] of Object.entries(CASES))
  test(`${name}: each amount on its own line`, () => {
    assert.deepEqual(lines(R[name]), want);
    assert.equal((R[name].match(/data-spine-junction/g) ?? []).length > 0, true, "a line meets the spine at a dot");
  });
