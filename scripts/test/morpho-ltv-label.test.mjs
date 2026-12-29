// The LTV row of a Morpho event keeps its name where the read at the event's
// block is missing: the LLTV is another row's figure (ui-jobs 1244). The sheet
// is the one Ethereum's and Base's cards draw.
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
      ...["--require", "./scripts/test/yaml-require.cjs", "--import", "tsx", "--no-warnings"],
      "scripts/test/morpho-ltv-label.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

for (const [status, rows] of Object.entries(got))
  test(`${status}: the LTV and the LLTV are each called by their name`, () => {
    assert.equal(rows.ltv, "LTV");
    assert.equal(rows.lltv, "LLTV");
  });
