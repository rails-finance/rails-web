// lib/lido/history.ts against the fixture in the shape of rails-server's
// /api/lido/history (scripts/fixtures/lido-history/sample.json).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SHARES_FROM_BLOCK,
  hasRowsBeforeShares,
  historyAnswerOfError,
  historyEvent,
  transferKind,
  weiExact,
} from "../../lib/lido/history.ts";

const fixture = JSON.parse(readFileSync(new URL("../fixtures/lido-history/sample.json", import.meta.url), "utf8"));
const rows = fixture.history.rows;

test("each error key maps to what the page draws", () => {
  assert.deepEqual(historyAnswerOfError("off"), { kind: "hidden" });
  assert.deepEqual(historyAnswerOfError("not_configured"), { kind: "hidden" });
  assert.deepEqual(historyAnswerOfError("history_incomplete"), { kind: "incomplete" });
  assert.deepEqual(historyAnswerOfError("index_unavailable"), { kind: "unavailable" });
  assert.deepEqual(historyAnswerOfError("read_failed"), { kind: "unavailable" });
  assert.deepEqual(historyAnswerOfError(undefined), { kind: "unavailable" });
});

test("a row's kind: the zero address makes a stake, a wrap or an unwrap", () => {
  const zero = "0x0000000000000000000000000000000000000000";
  const other = "0x" + "ab".repeat(20);
  assert.equal(transferKind({ token: "steth", direction: "in", counterparty: zero }), "staked");
  assert.equal(transferKind({ token: "wsteth", direction: "in", counterparty: zero }), "wrapped");
  assert.equal(transferKind({ token: "wsteth", direction: "out", counterparty: zero }), "unwrapped");
  assert.equal(transferKind({ token: "steth", direction: "in", counterparty: other }), "received");
  assert.equal(transferKind({ token: "wsteth", direction: "out", counterparty: other }), "sent");
  assert.equal(transferKind({ token: "steth", direction: "self", counterparty: other }), "self");
});

test("the fixture covers what the list draws", () => {
  assert.equal(fixture.history.truncated, true);
  assert.deepEqual(new Set(rows.map((r) => r.token)), new Set(["steth", "wsteth"]));
  assert.deepEqual(new Set(rows.map((r) => r.direction)), new Set(["in", "out", "self"]));
  assert.ok(rows.some((r) => r.eth === null));
  assert.ok(rows.some((r) => r.block >= SHARES_FROM_BLOCK));
  assert.equal(hasRowsBeforeShares(rows), true);
  assert.equal(hasRowsBeforeShares(rows.filter((r) => r.block >= SHARES_FROM_BLOCK)), false);
});

test("wei to its exact figure", () => {
  assert.equal(weiExact("1500000000000000000"), "1.5");
  assert.equal(weiExact("1"), "0.000000000000000001");
  assert.equal(weiExact("0"), "0");
  assert.equal(weiExact("12000000000000000000"), "12");
});

test("a row as the timeline's event, ids apart within one transaction", () => {
  const [a, b] = [
    historyEvent(rows[0], 0, fixture.address, "Wrapped"),
    historyEvent(rows[1], 1, fixture.address, "Sent"),
  ];
  assert.equal(a.txHash, b.txHash);
  assert.notEqual(a.id, b.id);
  assert.equal(a.actionType, "wrapped");
  assert.equal(b.actionType, "sent");
  assert.equal(a.etherscanUrl, `https://etherscan.io/tx/${rows[0].txHash}`);
});
