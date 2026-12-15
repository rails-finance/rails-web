// lib/lido/history.ts against the fixture in the shape of rails-server's
// /api/lido/history (scripts/fixtures/lido-history/sample.json).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SHARES_FROM_BLOCK,
  ethIsLoggedAmount,
  eventRowId,
  parseEventRowId,
  hasRowsBeforeShares,
  historyAnswerOfError,
  historyEvent,
  transferKind,
  transferKinds,
  weiExact,
} from "../../lib/lido/history.ts";
import { register } from "node:module";

// lib/lido/provenance.ts imports its neighbours by extensionless specifier, so
// this file registers a resolver that adds the `.ts`, as lido.test.mjs does.
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);
const { transferProv } = await import("../../lib/lido/provenance.ts");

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
    historyEvent(rows[0], 0, fixture.address, "wrapped", "Wrapped"),
    historyEvent(rows[1], 1, fixture.address, "wrapped", "Wrapped"),
  ];
  assert.equal(a.txHash, b.txHash);
  assert.notEqual(a.id, b.id);
  assert.equal(a.actionType, "wrapped");
  assert.equal(b.actionType, "wrapped");
  assert.equal(a.etherscanUrl, `https://etherscan.io/tx/${rows[0].txHash}`);
});

const WSTETH = "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0";
const QUEUE = "0x889edc2edab5f40e902b864ad4d7ade8e412f9b1";

test("the wrapper and the queue name the stETH leg", () => {
  assert.equal(transferKind({ token: "steth", direction: "out", counterparty: WSTETH }), "wrapped");
  assert.equal(transferKind({ token: "steth", direction: "in", counterparty: WSTETH }), "unwrapped");
  assert.equal(transferKind({ token: "steth", direction: "out", counterparty: QUEUE }), "queued");
  assert.equal(transferKind({ token: "wsteth", direction: "out", counterparty: QUEUE }), "queued");
  // A wstETH mint with no stETH to the wrapper in its transaction was ether sent to wstETH.
  assert.deepEqual(transferKinds(rows), [
    "wrapped",
    "wrapped",
    "queued",
    "self",
    "sent",
    "staked-wrapped",
    "staked",
    "received",
    "received",
    "staked",
  ]);
});

test("a stETH row before the share logs takes its ETH figure as the logged amount", () => {
  const pre = rows.find((r) => r.token === "steth" && r.shares === null);
  assert.ok(ethIsLoggedAmount(pre));
  assert.equal(pre.eth, pre.amount);
  assert.equal(ethIsLoggedAmount(rows.find((r) => r.token === "steth" && r.shares !== null)), false);
  assert.equal(ethIsLoggedAmount({ token: "wsteth", shares: null }), false);
  const read = { owner: fixture.address, checkpoint: fixture.history.checkpoint };
  const logged = transferProv("eth", pre, read);
  assert.equal(logged.kind, "chain");
  assert.equal(logged.formula, undefined);
  assert.match(logged.summary, /valued one-for-one in ETH/);
  assert.deepEqual(
    logged.inputs.map((i) => i.value),
    [pre.amount],
  );
  const post = rows.find((r) => r.token === "steth" && r.shares !== null && r.eth !== null);
  const rated = transferProv("eth", post, read);
  assert.equal(rated.kind, "chain-derived");
  assert.match(rated.formula, /postTotalPooledEther/);
});

test("an event id parses strictly and round-trips", () => {
  assert.deepEqual(parseEventRowId("steth-14860300-12-187"), {
    token: "steth",
    block: 14860300,
    txIndex: 12,
    logIndex: 187,
  });
  assert.equal(eventRowId(parseEventRowId("wsteth-0-0-0")), "wsteth-0-0-0");
  for (const bad of [
    "steth-014860300-12-187",
    "steth-14860300-12",
    "STETH-1-2-3",
    "reth-1-2-3",
    "steth-1-2-3-4",
    "steth-1--2-3",
    " steth-1-2-3",
    "steth-1-2-3?x",
    "steth-1e3-2-3",
    "steth-9999999999999999-1-1",
  ])
    assert.equal(parseEventRowId(bad), null, bad);
  for (const r of rows)
    assert.deepEqual(parseEventRowId(eventRowId(r)), {
      token: r.token,
      block: r.block,
      txIndex: r.txIndex,
      logIndex: r.logIndex,
    });
  assert.equal(new Set(rows.map(eventRowId)).size, rows.length);
});
