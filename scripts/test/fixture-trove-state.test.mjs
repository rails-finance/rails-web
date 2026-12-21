import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fixtureTroveState } from "../../lib/liquity-v2/fixture-trove-state.ts";

const events = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/liquity-v2-trove-page/${name}.json`, import.meta.url), "utf8")).timeline
    .events;

test("a fixture's state is the state after its last event", () => {
  const s = fixtureTroveState(events("sample"));
  assert.equal(s.debt.entire, 97028.09);
  assert.equal(s.debt.recordedRaw, s.debt.entireRaw);
  assert.equal(s.collateral.entire, 133.1265);
  assert.equal(s.debt.accruedInterest, 0);
});

test("a batched fixture's state carries its batch shares", () => {
  assert.equal(fixtureTroveState(events("redeemed")).debt.batchDebtSharesRaw, "77028090000000000000000");
});

test("no stated event, no state", () => {
  assert.equal(fixtureTroveState([]), null);
});
