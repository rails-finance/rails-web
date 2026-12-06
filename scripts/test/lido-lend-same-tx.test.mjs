// Lido Lend counts and numbers by action, as Liquity V2 does: a controller
// activation step logged in the same transaction as a core action of the
// position is attached to that action's event before the timeline sees the
// list (lib/lido-lend/same-tx.ts, lib/lido-lend/rows.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { attachLidoLendRiders } = await import("../../lib/lido-lend/same-tx.ts");
const { lidoLendRiderLine } = await import("../../lib/lido-lend/words.ts");
const { lidoLendView } = await import("../../lib/lido-lend/view.ts");
const { WETH_WSTETH_MARKET } = await import("../../lib/lido-lend/deployment.ts");
const { buildLidoLendTimeline } = await import("../../lib/lido-lend/rows.ts");
const { FIXTURE_ACCOUNTS, fixtureTimeline } = await import("../../lib/lido-lend/fixtures.ts");
const { lidoLendFlowEvents } = await import("../../lib/lido-lend/flows.ts");
const { lidoLendPositionToMarkdown } = await import("../../lib/lido-lend/position-to-markdown.ts");
const { lidoLendSummary, lidoLendSummaryByAction } = await import("../../lib/lido-lend/rows.ts");
const { fixturePositions } = await import("../../lib/lido-lend/fixtures.ts");
const { eventsToCsv } = await import("../../lib/shared/events-to-csv.ts");

/** Logs oldest first: [tx, log index, kind, side?]. */
function logs(spec) {
  return spec.map(([tx, log, src, side = "borrow"]) => ({
    id: `${tx}:${log}:${side}`,
    txHash: tx,
    context: { protocol: "lido-lend", data: { src, side, log_index: log } },
  }));
}

/** The events as the timeline gets them, each as its kind and its steps'. */
function shape(list) {
  return attachLidoLendRiders(list).events.map((e) => [
    e.context.data.src,
    ...(e.context.riders ?? []).map((r) => r.data.src),
  ]);
}

test("the brief's position: 8 logs are 6 events; the steps ride Added collateral and Borrowed", () => {
  const list = logs([
    ["0x01", 0, "supply_collateral"],
    ["0x02", 0, "supply_collateral"],
    ["0x03", 0, "borrow"],
    ["0x04", 0, "repay"],
    ["0x7c45", 1, "collateral_activating"],
    ["0x7c45", 2, "supply_collateral"],
    ["0xdd8e", 2, "collateral_activated"],
    ["0xdd8e", 3, "borrow"],
  ]);
  const { events, attached } = attachLidoLendRiders(list);
  assert.equal(events.length, 6);
  assert.deepEqual(shape(list).slice(4), [
    ["supply_collateral", "collateral_activating"],
    ["borrow", "collateral_activated"],
  ]);
  // Numbered by action, 1..6, oldest first: the order is the served order.
  assert.deepEqual(
    events.map((e) => e.id),
    ["0x01:0:borrow", "0x02:0:borrow", "0x03:0:borrow", "0x04:0:borrow", "0x7c45:2:borrow", "0xdd8e:3:borrow"],
  );
  // A link to an attached step maps to its action (the `?at=` landing and
  // the event page's redirect).
  assert.deepEqual(attached, { "0x7c45:1:borrow": "0x7c45:2:borrow", "0xdd8e:2:borrow": "0xdd8e:3:borrow" });
});

test("the example's shape: 13 logs, six of them steps on six actions, are 7 events", () => {
  const spec = [["0x00", 0, "supply_collateral"]];
  for (let i = 1; i <= 3; i++)
    spec.push(
      [`0xa${i}`, 1, "collateral_activating"],
      [`0xa${i}`, 2, "supply_collateral"],
      [`0xb${i}`, 1, "collateral_activated"],
      [`0xb${i}`, 2, "borrow"],
    );
  const { events, attached } = attachLidoLendRiders(logs(spec));
  assert.equal(spec.length, 13);
  assert.equal(events.length, 7);
  assert.equal(Object.keys(attached).length, 6);
});

test("a step logged after its core action rides it too", () => {
  assert.deepEqual(
    shape(
      logs([
        ["0xa", 0, "supply_collateral"],
        ["0xa", 1, "collateral_dusted"],
      ]),
    ),
    [["supply_collateral", "collateral_dusted"]],
  );
});

test("two core actions in one transaction stay two events; each takes its own step", () => {
  assert.deepEqual(
    shape(
      logs([
        ["0xb", 0, "collateral_activating"],
        ["0xb", 1, "supply_collateral"],
        ["0xb", 2, "collateral_activated"],
        ["0xb", 3, "borrow"],
      ]),
    ),
    [
      ["supply_collateral", "collateral_activating"],
      ["borrow", "collateral_activated"],
    ],
  );
  assert.deepEqual(
    shape(
      logs([
        ["0xc", 0, "supply_collateral"],
        ["0xc", 1, "borrow"],
      ]),
    ),
    [["supply_collateral"], ["borrow"]],
  );
});

test("a step with no core action of the position in its transaction stays its own event", () => {
  const list = logs([
    ["0xd", 0, "supply_collateral"],
    ["0xe", 0, "collateral_activated"],
    // A lender's settlement is the lend side: no borrow-side core action.
    ["0xf", 0, "collateral_drained"],
    ["0xf", 1, "settle", "lend"],
  ]);
  assert.deepEqual(shape(list), [["supply_collateral"], ["collateral_activated"], ["collateral_drained"], ["settle"]]);
  assert.deepEqual(attachLidoLendRiders(list).attached, {});
});

const A = FIXTURE_ACCOUNTS;
const M = WETH_WSTETH_MARKET;

test("the build counts by action: the served total loses the attached steps", () => {
  const raw = fixtureTimeline(A.borrower);
  const t = buildLidoLendTimeline(raw);
  // Three steps, each in a core action's transaction: two activations
  // started, one activated.
  assert.equal(Object.keys(t.attached).length, 3);
  assert.equal(t.events.length, raw.rows.length - 3);
  assert.equal(t.totalEvents, raw.totalEvents - 3);
  assert.ok(t.events.every((e) => !e.context.data.src.startsWith("collateral_")));
});

test("a timeline answer with totalActions keeps it as served: steps below a window are already off", () => {
  const raw = fixtureTimeline(A.borrower);
  const steps = Object.keys(buildLidoLendTimeline(raw).attached).length;
  // The log count stays as it was beside the new field.
  const withActions = { ...raw, totalActions: raw.totalEvents - steps };
  assert.equal(buildLidoLendTimeline(withActions).totalEvents, raw.totalEvents - steps);
  // A truncated window: the server counts the whole history by action, the
  // steps below the window included; the web takes it as served.
  const windowed = { ...raw, rows: raw.rows.slice(-2), totalEvents: 50, totalActions: 40 };
  assert.equal(buildLidoLendTimeline(windowed).totalEvents, 40);
  // Without the field the steps seen come off the log count, as before.
  const { totalActions: _drop, ...older } = windowed;
  assert.equal(
    buildLidoLendTimeline(older).totalEvents,
    50 - Object.keys(buildLidoLendTimeline(older).attached).length,
  );
  // Never fewer than the events drawn.
  assert.equal(
    buildLidoLendTimeline({ ...raw, totalActions: 1 }).totalEvents,
    buildLidoLendTimeline(raw).events.length,
  );
});

test("the position card's count: rows with action_count stand; log counts lose the attached steps", () => {
  const t = buildLidoLendTimeline(fixtureTimeline(A.borrower));
  const steps = Object.keys(t.attached).length;
  assert.ok(steps > 0);
  const rows = fixturePositions({ user: A.borrower }).rows;
  const byLog = lidoLendSummary(rows);
  assert.equal(byLog.eventCountByAction, false);
  assert.equal(lidoLendSummaryByAction(byLog, t).eventCount, byLog.eventCount - steps);
  assert.equal(lidoLendSummaryByAction(byLog, null).eventCount, byLog.eventCount);
  // The api's action_count beside event_count: summed as served, nothing subtracted.
  const withActions = rows.map((r) => ({ ...r, action_count: String(Number(r.event_count) - 1) }));
  const byAction = lidoLendSummary(withActions);
  assert.equal(byAction.eventCountByAction, true);
  assert.equal(byAction.eventCount, byLog.eventCount - rows.length);
  assert.equal(lidoLendSummaryByAction(byAction, t).eventCount, byAction.eventCount);
  // One side without it: every side by log.
  assert.equal(lidoLendSummary([...withActions.slice(1), rows[0]]).eventCountByAction, false);
  assert.equal(lidoLendSummaryByAction(null, t), null);
});

test("the flows read the same totals from the actions as from every log: a step moves no value", () => {
  for (const account of Object.values(A)) {
    const raw = fixtureTimeline(account);
    if (!raw) continue;
    const t = buildLidoLendTimeline(raw);
    const flowRow = (id, r) => ({
      id,
      ts: Number(r.block_timestamp),
      block: Number(r.block_number),
      tx: r.tx,
      owner: t.account,
      row: r,
    });
    const all = raw.rows.map((r) => flowRow(`${r.tx}:${r.log_index}:${r.side}`, r));
    const actions = t.events.map((e) => flowRow(e.id, e.context.data));
    assert.deepEqual(lidoLendFlowEvents(actions, M), lidoLendFlowEvents(all, M), account);
  }
});

test("the exports list one entry per action, each with its activation line", () => {
  const t = buildLidoLendTimeline(fixtureTimeline(A.borrower));
  const md = lidoLendPositionToMarkdown({
    market: M,
    position: lidoLendSummary(fixturePositions({ user: A.borrower }).rows),
    live: null,
    events: t.events,
    generatedAt: new Date(0),
  });
  const tableRows = md.split("\n").filter((l) => /^\| \d+ \|/.test(l));
  assert.equal(tableRows.length, t.events.length);
  assert.ok(tableRows.some((l) => /Borrow\. 100 wstETH activated, so it could back this loan\./.test(l)));
  assert.ok(tableRows.some((l) => /Supply Collateral\. Activation started: can activate from /.test(l)));
  const csv = eventsToCsv(t.events).trim().split("\n");
  assert.equal(csv.length, 1 + t.events.length);
  assert.match(csv[0], /Activation/);
  assert.ok(csv.some((l) => /activated, so it could back this loan/.test(l)));
});

test("the step's line on the card, in Lido Lend's words", () => {
  const M = WETH_WSTETH_MARKET;
  const row = (src, amount, position = {}) => ({
    src,
    side: "borrow",
    detail: { amount, position },
  });
  const view = (src, amount, position) => lidoLendView(row(src, amount, position), M);
  assert.equal(
    lidoLendRiderLine(
      view("collateral_activating", "16570000000000000000", {
        activating: "16570000000000000000",
        activatingStart: "1764923160",
        activatingDelay: "86400",
      }),
      "supply_collateral",
    ),
    "Activation started: can activate from 6 Dec 2025, 08:26 UTC.",
  );
  assert.equal(
    lidoLendRiderLine(view("collateral_activated", "16570000000000000000"), "borrow"),
    "16.57 wstETH activated, so it could back this loan.",
  );
  assert.match(
    lidoLendRiderLine(view("collateral_dusted", "500000000000000000"), "supply_collateral"),
    /^Held as dust: 0\.5 wstETH/,
  );
  assert.match(
    lidoLendRiderLine(view("collateral_drained", "500000000000000000"), "withdraw_collateral"),
    /^Inactive collateral withdrawn: 0\.5 wstETH/,
  );
});
