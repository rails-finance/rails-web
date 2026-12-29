// A positions table's heading sorts only by a sort its listing offers
// (`sorts`, components/shared/positions-table.tsx), and a listing's sort with no
// heading is named here with why.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const listings = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/heading-sorts.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

/** The sorts with no heading: no column prints the figure, or the order is not the figure's. */
const NO_HEADING = {
  "aave-v4": ["healthFactor"],
  // The amounts' order is of raw units, unscaled by decimals; the count is of events, the column of transactions.
  fluid: ["collateral", "debt", "events"],
  // The value at the owner's price.
  frankencoin: ["coll"],
  // The collateral's order is by the number of tokens, across different tokens (ui-jobs 1318); the count has
  // liquidations in it, the column none.
  fx: ["collateral", "created", "events"],
  "liquity-v1": ["ratio"],
  // By the number of tokens, across different tokens (ui-jobs 1318).
  "liquity-v2": ["coll"],
  morpho: ["created", "events"],
  polaris: ["ratio"],
};

for (const [name, { headings, offered }] of Object.entries(listings))
  test(`${name}: its headings and its Sort button offer the same sorts`, () => {
    assert.equal(new Set(headings).size, headings.length, "one heading for a sort");
    assert.deepEqual([...headings, ...(NO_HEADING[name] ?? [])].sort(), [...offered].sort());
  });
