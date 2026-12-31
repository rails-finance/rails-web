// "$0.00" is zero alone and "< $0.01" an amount under a cent, in every
// whole-dollar format; what is not a number has no figure (ui-jobs 1377).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/zero-dollars.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("each format tells zero, under a cent and no figure apart", () => {
  for (const [name, texts] of Object.entries(read.formats))
    assert.deepEqual(texts, ["$0.00", "< $0.01", "< $0.01", "$0.01", "$1,235", "−$5", "−< $0.01", "—", "—", "—"], name);
});

test("an Aave amount under a hundredth of a cent is not zero", () => {
  assert.equal(read.zero, 0);
  assert.ok(read.dust > 0 && read.dust < 0.0001, `${read.dust}`);
  assert.ok(read.baseDust > 0 && read.baseDust < 0.0001, `${read.baseDust}`);
  // Larger ones keep the four decimals they had.
  assert.equal(read.held, 2500.1234);
  assert.equal(read.base, 12.3456);
});
