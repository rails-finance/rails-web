// The Chart tab's position after a Liquity V2 event
// (components/protocol/liquity/read-after.ts) against the event's figures.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/trove-after.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" },
  ),
);

test("every event of the samples states its figures' totals", () => {
  assert.ok(got.events > 300, `${got.events}`);
  assert.deepEqual(got.off, []);
});

test("two events of one transaction each state their debt", () => {
  assert.deepEqual(got.same, [156677.97, 188364.31]);
});

test("no price at the block, or a row with no balances, gives the reason", () => {
  assert.deepEqual(got.none, [
    { status: "none", unpriced: ["WETH"] },
    { status: "none", why: "this event does not state the position after it" },
  ]);
});
