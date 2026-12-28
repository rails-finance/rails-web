// The f(x) exports say each event in the page's own sentences (ui-jobs 1244):
// over every recorded event, the exported words equal the drawn ones. The rows
// are made in fx-export-words.render.mjs.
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
      "scripts/test/fx-export-words.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);

test("the exported sentences equal the page's, for every recorded event, read and unread", () => {
  assert.ok(got.count > 1000, `${got.count} rows`);
  assert.deepEqual(got.kinds.sort(), ["liquidation", "operate", "tickRebalance"]);
  assert.deepEqual(got.empty, []);
  assert.deepEqual(got.differ, []);
  assert.ok(got.moved.words.length > 0);
  assert.deepEqual(got.moved.words, got.moved.page);
});

test("a sentence with a part that cannot be read is not given at all", () => {
  assert.equal(got.opaque, null);
});
