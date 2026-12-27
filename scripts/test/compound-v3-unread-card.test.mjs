// The card and the sheet of a Compound V3 withdrawal that states no balance after
// it: neither side reads "None" or $0, and the events around it keep theirs.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const at = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/compound-v3-unread-card.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 },
  )
    .trim()
    .split("\n")
    .at(-1),
);
const NOT_READ = { none: "not read, reload to try again" };

test("the card and the sheet say the balance was not read, on both sides", () => {
  const { cells, sides } = at.b30;
  assert.deepEqual(
    cells.map((c) => c.value),
    [NOT_READ, NOT_READ],
  );
  assert.deepEqual(
    sides.map((s) => s.total),
    [NOT_READ, NOT_READ],
  );
});

test("the events before and after it keep their figures", () => {
  for (const [id, after] of [
    ["b0", "500,000"],
    ["b60", "100"],
  ]) {
    assert.equal(at[id].cells[0].value.after.value, after);
    assert.deepEqual(at[id].cells[1].value, { none: "None" });
    assert.equal(at[id].sides[0].total.text, `$${after}`);
  }
});
