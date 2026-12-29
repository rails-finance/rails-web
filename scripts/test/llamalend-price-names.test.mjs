// LlamaLend's bands and oracle price name the collateral they price before the
// figure and the token they are counted in after it (ui-jobs 1281).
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
      "scripts/test/llamalend-price-names.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);
const price = "[\\d.,]+K?";

test("each price stands between the collateral's icon and the borrowed token's", () => {
  const { collateral, borrowed } = got;
  assert.match(got.oracle, new RegExp(`\\[${collateral}\\] ${price} \\[${borrowed}\\]`));
  assert.match(got.bands, new RegExp(`band s : \\[${collateral}\\] ${price} → ${price} \\[${borrowed}\\]`));
});
