// The totals line's receipt counts an event once, whatever its legs: a Trove's
// borrow carries the debt, the interest since and the fee. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("two borrows of three legs are two events", () => {
  const out = execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/flows-totals-count.render.mjs"],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  assert.deepEqual(JSON.parse(out.trim().split("\n").at(-1)), {
    count: 2,
    first: 19_000 * 86_400 + 60,
    last: 19_003 * 86_400 + 60,
  });
});
