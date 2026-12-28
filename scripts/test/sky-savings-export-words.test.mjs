// A Sky Savings position's copy says each event in the page's own sentences
// (ui-jobs 1244): over every fixture event, the copied words equal the drawn
// ones. The rows are made in sky-savings-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("the copied sentences equal the page's, for every kind of event and each previous event", () => {
  const got = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--require",
        "./scripts/test/yaml-require.cjs",
        "--import",
        "tsx",
        "--no-warnings",
        "scripts/test/sky-savings-export-words.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    ),
  );
  assert.ok(got.count > 400, `${got.count} rows`);
  assert.deepEqual(got.kinds, ["deposit", "received", "self", "sent", "withdrawal"]);
  assert.equal(got.empty, 0);
  assert.deepEqual(got.differ, []);
});
