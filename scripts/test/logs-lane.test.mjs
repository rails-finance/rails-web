// lib/shared/logs-lane.ts: an api answer states the endpoint in words, and
// every endpoint a vault history can run on has some.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { laneWords } from "../../lib/shared/logs-lane.ts";

test("each vault history endpoint has words, and none is a variable's name", () => {
  for (const env of ["ALCHEMY_URL", "ETHEREUM_BACKFILL_RPC_URL", "BASE_BACKFILL_RPC_URL", "ETHEREUM_LOGS_RPC_URL"])
    assert.match(laneWords(env), /^[a-z-]+( [a-z]+)+$/, env);
  assert.notEqual(laneWords("ALCHEMY_URL"), laneWords("ETHEREUM_BACKFILL_RPC_URL"));
});

test("an unlisted variable's name is not passed through", () => {
  assert.equal(laneWords("SOME_NEW_RPC_URL"), "endpoint");
});
