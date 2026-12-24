// Run by scripts/test/tx-two-lines.test.mjs through tsx: the sheets of
// transactions that move one asset twice, as Compound V2, Moonwell and
// Dolomite draw them, and a group's sum over them. Prints JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const h = React.createElement;

const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { CTokenLedgerContext } = await import("@/components/shared/ctoken-event-ledger");
const { mergeGroupSheet } = await import("@/components/shared/group-sheet");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");
const { useCompoundV2Sheet } = await import("@/components/protocol/compound-v2/compound-v2-event-sheet");
const { useMoonwellSheet } = await import("@/components/protocol/moonwell/moonwell-event-sheet");
const { useDolomiteSheet } = await import("@/components/protocol/dolomite/dolomite-event-sheet");
const C = await import("@/lib/shared/ctoken-flows");
const D = await import("@/lib/dolomite/flows");

const T0 = 1_700_000_000;
const NOW = T0 + 86_400 * 10;
const LABEL = { mint: "Supply", redeem: "Withdraw", borrow: "Borrow", repay: "Repay" };
const KIND = { mint: "supply", redeem: "withdraw", borrow: "borrow", repay: "repay" };

/** One market's events: [transaction, type, balance before, balance after]. */
const HISTORIES = {
  supplyWithdraw: [
    ["0", "mint", 0, 200],
    ["1", "mint", 200, 293.5],
    ["1", "redeem", 293.5, 181.5],
  ],
  borrowRepay: [
    ["0", "borrow", 0, 50],
    ["1", "repay", 50, 20],
    ["1", "borrow", 20, 60],
  ],
  twoSupplies: [
    ["0", "mint", 0, 200],
    ["1", "mint", 200, 210],
    ["1", "mint", 210, 240],
  ],
  // The balance after is the balance before.
  netNothing: [
    ["0", "mint", 0, 200],
    ["1", "mint", 200, 300],
    ["1", "redeem", 300, 200],
  ],
  // The account holds none before and none after.
  passedThrough: [
    ["1", "mint", 0, 100],
    ["1", "redeem", 100, 0],
  ],
  // Two supplies in transactions of their own, the second with a withdrawal.
  group: [
    ["0", "mint", 0, 200],
    ["1", "mint", 200, 300],
    ["1", "redeem", 300, 250],
  ],
};
const MARKET = { market: "dai", symbol: "DAI" };
const isDebt = (type) => type === "borrow" || type === "repay";
const text = (s) => ({
  rows: s.rows.map((r) => ({
    key: r.key,
    label: r.label,
    amount: r.amount.text,
    usd: r.usd.text,
    ...(r.apart ? { apart: r.apart } : {}),
  })),
  before: s.before?.usd.text ?? null,
  total: s.total.text,
  totalAmount: s.totalAmount?.text ?? null,
});
const draw = (timeline, events, states, useSheet) => {
  let sheet;
  const Probe = () => {
    sheet = useSheet();
    return null;
  };
  renderToStaticMarkup(
    h(
      FlowFocusContext.Provider,
      { value: { model: buildFlowModel(timeline), events, read: "done" } },
      h(CTokenLedgerContext.Provider, { value: { states, brand: "Compound" } }, h(Probe)),
    ),
  );
  return sheet;
};

const ctoken = (family, history) => {
  const { market, symbol } = MARKET;
  const rows = history.map(([tx, type, before, after], i) => ({
    id: `e${i}`,
    ts: T0 + Number(tx) * 86_400,
    block: 100 + Number(tx),
    tx: `0x${tx}`,
    kind: KIND[type],
    market,
    symbol,
    underlying: null,
    supplyBefore: isDebt(type) ? null : before,
    supplyAfter: isDebt(type) ? null : after,
    debtBefore: isDebt(type) ? before : null,
    debtAfter: isDebt(type) ? after : null,
    exchangeRate: 0.02,
    amount: Math.abs(after - before),
    price: 1,
  }));
  const opts = { vocab: { brand: "Compound", receipt: "cToken" }, now: NOW, live: null };
  const rp = C.ctokenFlowReplay(rows, opts);
  const states = C.ctokenEventStates(rp, opts);
  return history.map(([, type, before, after], i) => {
    const ctx = {
      eventType: type,
      market,
      marketSymbol: symbol,
      side: isDebt(type) ? "borrow" : "supply",
      ...(isDebt(type)
        ? { assetsDelta: String(after - before) }
        : { supplyBefore: String(before), supplyAfter: String(after) }),
    };
    const at = { ctx, eventId: `e${i}`, label: LABEL[type] };
    return draw(C.ctokenFlowTimeline(rows, opts), C.ctokenFocusEvents(rp), states, () =>
      family === "moonwell" ? useMoonwellSheet({ ...at, coords: {} }) : useCompoundV2Sheet(at),
    );
  });
};

const DOLOMITE_KIND = { mint: "deposit", redeem: "withdraw", borrow: "withdraw", repay: "deposit" };
const DOLOMITE_LABEL = { mint: "Deposit", redeem: "Withdraw", borrow: "Borrow", repay: "Repay" };
const dolomite = (history) => {
  const signed = (type, v) => (isDebt(type) ? -v : v);
  const rows = history.map(([tx, type, before, after], i) => ({
    id: `e${i}`,
    ts: T0 + Number(tx) * 86_400,
    block: 100 + Number(tx),
    tx: `0x${tx}`,
    kind: DOLOMITE_KIND[type],
    market: "3",
    symbol: "DAI",
    before: signed(type, before),
    after: signed(type, after),
    price: 1,
    index: 1,
  }));
  const events = history.map(([tx, type, before, after], i) => ({
    id: `e${i}`,
    txHash: `0x${tx}`,
    actionLabel: DOLOMITE_LABEL[type],
    context: {
      data: {
        eventType: DOLOMITE_KIND[type],
        marketId: "3",
        marketSymbol: "DAI",
        balanceBefore: String(signed(type, before)),
        balanceAfter: String(signed(type, after)),
      },
    },
  }));
  const opts = { now: NOW, live: null };
  const rp = D.dolomiteFlowReplay(rows, opts);
  const states = D.dolomiteEventStates(rp, opts);
  return events.map((event) =>
    draw(D.dolomiteFlowTimeline(rows, opts), D.dolomiteFocusEvents(rp), states, () =>
      useDolomiteSheet({ event, siblings: events, coords: {} }),
    ),
  );
};

const words = (sheets) => sheets.map((s) => s && Object.fromEntries(s.sides.map((x) => [x.side, text(x)])));
const all = (make) => Object.fromEntries(Object.entries(HISTORIES).map(([k, history]) => [k, words(make(history))]));
const [first, second] = ctoken("compoundV2", HISTORIES.group);
const card = (id, sheet) => ({ id, timestamp: T0, sheet });
process.stdout.write(
  JSON.stringify({
    compoundV2: all((x) => ctoken("compoundV2", x)),
    moonwell: all((x) => ctoken("moonwell", x)),
    dolomite: all(dolomite),
    group: text(mergeGroupSheet([card("a", first), card("b", second)], "Supplies").sides[0]),
  }),
);
