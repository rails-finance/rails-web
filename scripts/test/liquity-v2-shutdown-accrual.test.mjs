// A Trove on a shut-down Liquity V2 branch (rails-ops ui-jobs 626): its debt,
// interest and costs stop at the shutdown, and the card says so with the date.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { liquityAccrualNow } = await import("../../lib/liquity/economics.ts");

const OPENED = 1_760_000_000;
const SHUTDOWN = OPENED + 90 * 86_400;
const LATER = SHUTDOWN + 200 * 86_400;

test("the clock stops at the shutdown, and only after it", () => {
  assert.equal(liquityAccrualNow(LATER, SHUTDOWN), SHUTDOWN);
  assert.equal(liquityAccrualNow(OPENED + 10, SHUTDOWN), OPENED + 10);
  assert.equal(liquityAccrualNow(LATER, null), LATER);
});
