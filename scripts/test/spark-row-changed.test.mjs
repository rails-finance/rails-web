// A SparkLend listing row says its account has moved since the index refreshed,
// so a fresh borrow is not left out unsaid (ui-jobs 1270). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const stdout = execFileSync(
  process.execPath,
  ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/spark-row-changed.render.mjs"],
  { cwd: join(import.meta.dirname, "..", ".."), encoding: "utf8", maxBuffer: 1 << 26 },
);
const got = JSON.parse(stdout.slice(stdout.lastIndexOf("OUT") + 3));

test("the card and the table mark a row whose account has a later event, and no other", () => {
  for (const at of ["card", "table"]) {
    assert.match(got.later[at], /changed since the refresh/, at);
    assert.doesNotMatch(got.level[at], /changed since the refresh/, at);
    assert.doesNotMatch(got.unsent[at], /changed since the refresh/, at);
  }
});
