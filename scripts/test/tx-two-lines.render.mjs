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
const LABEL = {
  mint: "Supply",
  redeem: "Withdraw",
  borrow: "Borrow",
  repay: "Repay",
  liquidation: "Liquidated",
  transfer_out: "Sent",
  seize_out: "Collateral seized",
};
const KIND = {
  mint: "supply",
  redeem: "withdraw",
  borrow: "borrow",
  repay: "repay",
  liquidation: "liquidation",
  transfer_out: "transfer_out",
  seize_out: "seize_liquidator",
};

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
  supplyWithdrawSupply: [
    ["0", "mint", 0, 200],
    ["1", "mint", 200, 250],
    ["1", "redeem", 250, 220],
    ["1", "mint", 220, 230],
  ],
  supplySeized: [
    ["0", "mint", 0, 200],
    ["1", "mint", 200, 210],
    ["1", "seize_out", 210, 180],
  ],
  supplySent: [
    ["0", "mint", 0, 200],
    ["1", "mint", 200, 210],
    ["1", "transfer_out", 210, 180],
  ],
  borrowLiquidated: [
    ["0", "borrow", 0, 50],
    ["1", "borrow", 50, 60],
    ["1", "liquidation", 60, 35],
  ],
  // Two supplies in transactions of their own, the second with a withdrawal.
  group: [
    ["0", "mint", 0, 200],
    ["1", "mint", 200, 300],
    ["1", "redeem", 300, 250],
  ],
};
const MARKET = { market: "dai", symbol: "DAI" };
const isDebt = (type) => type === "borrow" || type === "repay" || type === "liquidation";
const text = (s) => ({
  rows: s.rows.map((r) => ({
    key: r.key,
    label: r.label,
    amount: r.amount.text,
    usd: r.usd.text,
    own: r.move?.own ?? null,
    info: r.amount.info?.summary,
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
  const rows = history.map(([tx, type, before, after, at = MARKET], i) => ({
    id: `e${i}`,
    ts: T0 + Number(tx) * 86_400,
    block: 100 + Number(tx),
    tx: `0x${tx}`,
    kind: KIND[type],
    ...at,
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
  return history.map(([, type, before, after, on = MARKET], i) => {
    const ctx = {
      eventType: type,
      market: on.market,
      marketSymbol: on.symbol,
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

const DOLOMITE_KIND = {
  ...KIND,
  mint: "deposit",
  redeem: "withdraw",
  borrow: "withdraw",
  repay: "deposit",
  seize_out: "seize_out",
};
const DOLOMITE_LABEL = { ...LABEL, mint: "Deposit" };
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
const cards = (sheets) => sheets.map((sheet, i) => ({ id: `e${i}`, timestamp: T0 + i, number: i + 1, sheet }));
const groupOf = (sheets, label) => mergeGroupSheet(cards(sheets), label);
const side = (sheet, i) => ({
  ...text(sheet.sides[i]),
  carry: sheet.sides[i].rows.filter((r) => r.key === "group-interest").map((r) => [r.usd?.text, r.usd?.info.formula]),
  members: (sheet.sides[i].assets ?? []).map((r) => `${r.label} ${r.amount.text}`),
});

// Two groups the server served, each transaction of several events: the sums
// its rows state, by side and asset, beside the group's sheet.
const { buildCompoundV2Timeline } = await import("@/lib/sources/api/compound-v2-timeline");
const { compoundV2FlowRows, compoundV2RowPrices } = await import("@/lib/compound-v2/flows");
const { COMPOUND_V2_MARKET_BY_KEY } = await import("@/lib/compound-v2/asset-catalog");
const saved = JSON.parse(readFileSync(new URL("../verify/fixtures/compound-v2-groups.json", import.meta.url), "utf8"));
const IN = ["supplied", "borrowed"];
const served = saved.groups.map(({ rows, flows }) => {
  const { events } = buildCompoundV2Timeline(rows, saved.wallet);
  const flowRows = compoundV2FlowRows(events, new Map(compoundV2RowPrices(events)));
  const opts = { vocab: { brand: "Compound", receipt: "cToken" }, now: events.at(-1).timestamp + 60, live: null };
  const rp = C.ctokenFlowReplay(flowRows, opts);
  const states = C.ctokenEventStates(rp, opts);
  const timeline = C.ctokenFlowTimeline(flowRows, opts);
  const sheets = events.map((e) =>
    draw(timeline, C.ctokenFocusEvents(rp), states, () =>
      useCompoundV2Sheet({ ctx: e.context.data, eventId: e.id, label: e.actionLabel }),
    ),
  );
  const members = {};
  for (const { context } of events) {
    const c = context.data;
    const k = `${c.side === "supply" ? "collateral" : "debt"}:${c.marketSymbol}`;
    const moved = c.side === "supply" ? c.supplyAfter - c.supplyBefore : c.debtAfter - c.debtBefore;
    members[k] = (members[k] ?? 0) + moved;
  }
  const server = {};
  for (const f of flows)
    for (const [verb, raw] of Object.entries(f.legs)) {
      const m = COMPOUND_V2_MARKET_BY_KEY[f.key];
      const k = `${verb === "supplied" || verb === "withdrawn" ? "collateral" : "debt"}:${m.symbol}`;
      server[k] = (server[k] ?? 0) + ((IN.includes(verb) ? 1 : -1) * Number(raw)) / 10 ** m.decimals;
    }
  const sheet = groupOf(sheets, "Group");
  return {
    members,
    server,
    card: sheet.sides.flatMap((s) =>
      s.rows
        .filter((r) => r.move == null && r.key !== "group-interest" && r.amount)
        .map((r) => [`${s.side}:${r.amount.symbol}`, r.label, r.amount.text]),
    ),
  };
});

// Sheets that name no transaction and no moves, as the families whose sheet
// states its event alone hand them up.
const alone = (n, change, interest, total) => {
  const fig = (v) => ({ text: `${v < 0 ? "−" : ""}${Math.abs(v)}`, symbol: "DAI" });
  const usd = (v) => ({ text: `${v < 0 ? "−" : ""}$${Math.abs(v)}`, cents: v });
  const accrued = [{ key: "i", label: "DAI", amount: fig(interest) }];
  return {
    sides: [
      {
        side: "collateral",
        icons: ["DAI"],
        carry: [
          { key: "last", label: "Last event", usd: usd(total - change - interest) },
          { key: "interest", label: "Interest", sub: accrued, usd: usd(interest) },
        ],
        rows: [
          { key: "event", label: n === 1 ? "Supply" : h("b", null, "Withdraw"), amount: fig(change), usd: usd(change) },
        ],
        total: usd(total),
        totalAmount: fig(total),
      },
    ],
    panels: [],
  };
};
const WITHOUT_TX = [alone(1, 200, 0, 200), alone(2, -50, 0, 150), alone(3, -30, 1.5, 121.5)];

// One asset withdrawn and another supplied in a transaction.
const TWO_MARKETS = [
  ["0", "mint", 0, 200],
  ["1", "redeem", 200, 150],
  ["1", "mint", 0, 50, { market: "usdc", symbol: "USDC" }],
];

process.stdout.write(
  JSON.stringify({
    compoundV2: all((x) => ctoken("compoundV2", x)),
    moonwell: all((x) => ctoken("moonwell", x)),
    dolomite: all(dolomite),
    groups: {
      oneWay: side(groupOf(ctoken("compoundV2", HISTORIES.twoSupplies), "Supplies"), 0),
      bothWays: side(groupOf(ctoken("compoundV2", HISTORIES.group), "Supply and withdraw"), 0),
      debt: Object.fromEntries(
        ["compoundV2", "moonwell", "dolomite"].map((f) => [
          f,
          side(
            groupOf(f === "dolomite" ? dolomite(HISTORIES.borrowRepay) : ctoken(f, HISTORIES.borrowRepay), "Loop"),
            1,
          ),
        ]),
      ),
      // The first member of the two-event transaction left out of the group.
      cut: side(
        groupOf(
          [0, 2].map((i) => ctoken("compoundV2", HISTORIES.group)[i]),
          "Group",
        ),
        0,
      ),
    },
    // One event of a transaction, in a group of its own kind.
    otherHalf: [1, 2].map((i) =>
      side(groupOf([ctoken("compoundV2", TWO_MARKETS)[i]], i === 1 ? "Withdrawals" : "Supplies"), 0),
    ),
    // Interest before the second transaction, on the sheets of both its events.
    interest: side(
      groupOf(
        ctoken("compoundV2", [
          ["0", "mint", 0, 200],
          ["1", "mint", 205, 215],
          ["1", "redeem", 215, 195],
        ]),
        "Group",
      ),
      0,
    ).carry,
    apart: side(groupOf(ctoken("compoundV2", HISTORIES.supplyWithdrawSupply), "Group"), 0).members,
    without: JSON.parse(
      JSON.stringify(groupOf(WITHOUT_TX, "Group"), (_, v) => (v?.$$typeof ? renderToStaticMarkup(v) : v)),
    ),
    served,
    twoMarkets: Object.fromEntries(["compoundV2", "moonwell"].map((f) => [f, words(ctoken(f, TWO_MARKETS))])),
  }),
);
