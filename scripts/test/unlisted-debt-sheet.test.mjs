// A past event does not say the account owed nothing where the live read finds
// a debt the events do not show (components/shared/unlisted-debt-context.ts).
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
      "scripts/test/unlisted-debt-sheet.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

test("with a debt the events miss, the figures against debt read — and open the reason", () => {
  assert.equal(got.repaid.split("No debt").length - 1, 2, "how far collateral can fall, and the limit used");
  assert.ok(!got.repaidUnlisted.includes("No debt"));
  // Those two and the debt side's total.
  assert.equal((got.repaidUnlisted.match(/>—</g) ?? []).length - (got.repaid.match(/>—</g) ?? []).length, 3);
});

test("an event that leaves a debt the events show reads as it did", () => {
  assert.equal(got.owingUnlisted, got.owing);
});
