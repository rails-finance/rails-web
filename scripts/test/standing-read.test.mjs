// The position's Explanation under the overview's summary, where a page reads
// it when it is opened (`StandingWait`, components/shared/lifetime-flows-panel.tsx):
// it says it is reading, and a failed read offers another try. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/standing-read.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" },
  ),
);

test("an opened Explanation says it is reading, with nothing to press", () => {
  for (const read of ["idle", "reading"]) {
    assert.match(got[read], /role="status"[^>]*>Reading the position’s summary…/, read);
    assert.ok(!got[read].includes("<button"), read);
  }
});

test("a failed read says so and offers another try", () => {
  assert.match(got.failed, /The position’s summary did not load\./);
  assert.match(got.failed, /<button[^>]*>Try again<\/button>/);
});
