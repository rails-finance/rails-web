// The receipts of Liquity V1's Stability Pool deposit and LQTY stake events
// (ui-jobs 1165), over the pages' saved rows. Read in
// scripts/test/liquity-v1-pool-receipts.render.mjs, through tsx for the `@/` imports.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const EVENTS = JSON.parse(
  execFileSync(
    process.execPath,
    ["--import", "tsx", "--no-warnings", "scripts/test/liquity-v1-pool-receipts.render.mjs"],
    { cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), encoding: "utf8" },
  ),
);

test("every operand a formula names is listed under it", () => {
  assert.ok(EVENTS.length > 30);
  for (const { event, receipts } of EVENTS) {
    assert.ok(receipts.length > 0, event);
    for (const r of receipts) assert.deepEqual(r.untraced, [], `${event}: ${r.summary}`);
  }
});

test("a gain paid in and the same gain paid out open receipts of their own", () => {
  for (const { event, receipts } of EVENTS)
    assert.equal(new Set(receipts.map((r) => r.summary)).size, receipts.length, event);
});
