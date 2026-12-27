// Prints the Compound V2, Aave V3 and Morpho sheets of an event that
// leaves no debt the events show, on an account whose live read finds one and
// on one whose does not (unlisted-debt-sheet.test.mjs).
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const h = React.createElement;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { EventSheetView } = await import("@/components/shared/event-sheet");
const { useCompoundV2Sheet } = await import("@/components/protocol/compound-v2/compound-v2-event-sheet");
const { CTokenLedgerContext } = await import("@/components/shared/ctoken-event-ledger");
const { UnseenDebtProvider, unseenDebtWhy } = await import("@/components/shared/unlisted-debt-context");
const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");
const { compoundV2FlowRows, compoundV2RowPrices } = await import("@/lib/compound-v2/flows");
const C = await import("@/lib/shared/ctoken-flows");

const f = JSON.parse(readFileSync("scripts/verify/fixtures/compound-v2-flows.json", "utf8")).fixtures.find(
  (x) => x.name === "closed-repaid-transfers",
);
const rows = compoundV2FlowRows(f.events, new Map([...compoundV2RowPrices(f.events), ...Object.entries(f.prices)]));
const opts = { vocab: { brand: "Compound", receipt: "cToken" }, now: f.events.at(-1).timestamp + 60, live: null };
const rp = C.ctokenFlowReplay(rows, opts);
const value = {
  model: buildFlowModel(C.ctokenFlowTimeline(rows, opts)),
  events: C.ctokenFocusEvents(rp),
  read: "done",
};
const states = C.ctokenEventStates(rp);
const owes = (e) => states.get(e.id)?.balances.debt.some((b) => b.amount > 1e-6);
const at = {
  repaid: f.events.filter((e) => e.context.data.eventType === "repay" && !owes(e)).at(-1),
  owing: f.events.find(owes),
};

function Sheet({ e }) {
  const sheet = useCompoundV2Sheet({ ctx: e.context.data, eventId: e.id, label: e.actionLabel ?? "Repay" });
  return sheet ? h(EventSheetView, { sheet, breakdown: false }) : null;
}
// The page's provider, with a debt in DAI or none.
const draw = (e, unlisted) =>
  renderToStaticMarkup(
    h(
      UnseenDebtProvider,
      { debts: unlisted ? [{ key: "dai", symbol: "DAI" }] : [] },
      h(
        FlowFocusContext.Provider,
        { value },
        h(CTokenLedgerContext.Provider, { value: { states, brand: "Compound" } }, h(Sheet, { e })),
      ),
    ),
  );
/** What a sheet is handed where the live read finds a debt in `symbol`. */
const unseenIn = (symbol, noun = "account") => ({
  why: unseenDebtWhy([symbol], noun),
  has: (x) => x.symbol === symbol,
});

// The Aave family's sheet around a repayment, from the position read's two
// sources of balances: the events, and the chain at the block.
const { aaveFamilySheet } = await import("@/components/protocol/aave-v3/aave-family-sheet");
const none = (sheet) => ({
  debt: sheet.sides.find((s) => s.side === "debt").total,
  tip: sheet.sides.find((s) => s.side === "debt").totalTip,
  amount: sheet.sides.find((s) => s.side === "debt").totalAmount?.text ?? null,
  rows: sheet.sides.find((s) => s.side === "debt").rows.map((r) => r.amount.text),
  owed: (sheet.sides.find((s) => s.side === "debt").assets ?? []).map((r) => [r.amount.symbol, r.amount.text]),
  before: sheet.sides.find((s) => s.side === "debt").before?.amount?.text ?? null,
  ...Object.fromEntries(
    sheet.panels.flatMap((p) =>
      p.rows.map((r) => [
        r.key,
        { text: r.value.text, none: r.value.none, why: r.value.why, change: r.change ?? null },
      ]),
    ),
  ),
});
const lane = (before, after) => ({ before, after, scaledBefore: before, scaledAfter: after, index: "1", rate: "0" });
const side = (debt) => ({
  totalCollateralBase: "300000000000",
  totalDebtBase: `${debt}00000000`,
  ltvBps: 8000,
  liquidationThresholdBps: 8300,
  healthFactor: debt === 0 ? null : "2490000000000000000",
});
const aave = ({ owed = 0, balances = "scaled-deltas", unlisted, account = true, order, raw }) =>
  (raw ? (x) => x : none)(
    aaveFamilySheet({
      state: {
        wallet: "0x1",
        market: "0x2",
        marketKey: "core",
        block: 100,
        txHash: "0xaa",
        txIndex: 0,
        blockTimestamp: 1_769_000_000,
        complete: true,
        reserves: [
          [
            "WETH",
            "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
            18,
            3000,
            lane("1000000000000000000", "1000000000000000000"),
            lane("0", "0"),
          ],
          [
            "USDC",
            "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
            6,
            1,
            lane("0", "0"),
            lane("2000000000", `${owed}000000`),
          ],
        ].map(([symbol, reserve, decimals, price, supply, debt]) => ({
          symbol,
          reserve,
          decimals,
          supply,
          debt,
          collateral: { before: true, after: true },
          priceBase: String(price * 1e8),
          ltvBps: 8000,
          liquidationThresholdBps: 8300,
          inEmode: false,
        })),
        emode: null,
        account: account ? { before: side(2000), after: side(owed) } : null,
        sources: {
          balances,
          settings: "pool-events",
          market: "chain-read-at-block",
          marketReadBlock: 100,
          poolRevision: 9,
        },
        notes: [],
      },
      prev: undefined,
      coords: { txHash: "0xaa", blockNumber: 100 },
      label: "Repay",
      eventType: "repay",
      order,
      unlisted: unlisted ? unseenIn("DAI") : null,
    }),
  );

// Morpho: a row that leaves no debt and one that leaves some.
const { morphoSheet } = await import("@/components/protocol/morpho/morpho-sheet");
const { morphoHealthMove } = await import("@/lib/morpho/use-market-at-block");
const loans = JSON.parse(readFileSync("scripts/verify/fixtures/morpho-flows.json", "utf8")).fixtures.flatMap(
  (x) => x.events,
);
const morpho = (e, unlisted, status = "ok") => {
  const ctx = e.context.data;
  const end = { price: 2, borrowApr: 0.02 };
  const read =
    status === "ok"
      ? { status, marketId: ctx.marketId, lltv: 0.86, lif: 1.05, prev: { ...end, block: 1 }, at: { ...end, block: 2 } }
      : { status };
  return none(
    morphoSheet({
      ctx,
      coords: { txHash: e.txHash, blockNumber: e.blockNumber, chainId: 1 },
      flows: e.flows,
      label: "Repay",
      read,
      move: status === "ok" ? morphoHealthMove(ctx, read, e.blockNumber) : null,
      unlisted: unlisted ? unseenIn(ctx.loanSymbol, "position") : null,
    }),
  );
};
const repay = (left) =>
  loans.find(
    (e) =>
      e.context.data.eventType === "repay" &&
      e.context.data.debtAfter != null &&
      Number(e.context.data.debtAfter) > 1e-6 === left,
  );

// Compound V3: an event whose row states the base balance, and the same event
// with the balance left to the replay.
const V3 = await import("@/lib/compound/flows");
const { compoundEventSheet } = await import("@/components/protocol/compound/compound-event-sheet");
const { marketOf } = await import("@/lib/compound/asset-catalog");
const { rehydrateChainTimelineWire } = await import("@/lib/shared/timeline-wire");
const base = JSON.parse(readFileSync("scripts/verify/fixtures/compound-v3-flows.json", "utf8")).fixtures.filter(
  (x) => !x.deployment,
);
const comet = (x, stated) => {
  const { events } = rehydrateChainTimelineWire({ events: x.events, ...(x.wire ? { wire: x.wire } : {}) });
  const m = marketOf(x.market);
  const evs = V3.compoundFlowEvents(
    events,
    m.baseToken,
    m.baseDecimals,
    new Map(Object.entries(x.prices).map(([b, p]) => [Number(b), p])),
  );
  if (!stated) for (const e of evs) e.units.after = null;
  const rp = V3.compoundFlowReplay(evs, { ...m, now: 1_800_000_000, live: null });
  return { events, rp, symbol: m.baseSymbol };
};
const cometSheet = ({ rp, symbol }, e, unlisted) =>
  none(
    compoundEventSheet({
      rp,
      eventId: e.id,
      ctx: e.context.data,
      coords: {},
      label: "Repay",
      move: null,
      rates: null,
      absorb: null,
      unsettled: "",
      unlisted: unlisted ? unseenIn(symbol) : null,
    }),
  );
const v3 = (stated) => {
  const x = comet(
    base.find((b) => b.events.some((e) => Number(e.context.data.baseAfter) < -1)),
    stated,
  );
  const e = x.events.find((y) => Number(y.context.data.baseAfter) < -1);
  return [cometSheet(x, e, false), cometSheet(x, e, true)];
};

// A group read from its rows, and the ends of one that is not.
const { mergeLaneSheet, laneSheetUnseen } = await import("@/components/shared/group-sheet");
const { endsUnseen } = await import("@/components/shared/group-ends");
const saidAt = { kind: "chain", summary: "A saved figure." };
const debtLane = (symbol, address, before, after) => ({
  side: "debt",
  symbol,
  address,
  label: "Repay",
  change: String(after - before),
  changeProv: saidAt,
  before: { value: String(before), prov: saidAt },
  after: { value: String(after), prov: saidAt },
  price: 1,
  fmt: String,
});
const laneCards = [
  ["a", debtLane("DAI", "0xda1", 50, 7)],
  ["b", debtLane("USDC", "0xa0b", 90, 0)],
  ["c", debtLane("GHO", "0x40d", 70, 20)],
  ["d", debtLane("DAI", "0xda1", 9, 0)],
  ["e", debtLane("GHO", "0x40d", 23, 10)],
].map(([id, lane], n) => ({ id, timestamp: n, lanes: [lane] }));
const lanes = mergeLaneSheet(laneCards, "Repays");
const groupDebt = (sheet) => {
  const d = sheet.sides.find((s) => s.side === "debt");
  return {
    total: d.total.none ?? d.total.text,
    first: d.before?.amount?.text ?? d.before?.usd?.text,
    rows: Object.fromEntries(d.rows.map((r) => [r.key, r.amount?.text ?? r.usd?.text])),
    legs: d.assets.filter((r) => !r.key.startsWith("after-")).map((r) => r.amount.text),
    before: Object.fromEntries(d.carry.map((r) => [r.label, r.amount.text])),
    after: Object.fromEntries(d.assets.filter((r) => r.key.startsWith("after-")).map((r) => [r.label, r.amount.text])),
  };
};
const { aaveGroupLanes, aaveRowSheet, rowSheetUnseen } = await import(
  "@/components/protocol/aave-v3/aave-family-sheet"
);
const aaveLanes = mergeLaneSheet(
  [
    [50, 7],
    [7, 0],
  ].map(([before, after], n) => ({
    id: `x${n}`,
    timestamp: n,
    lanes: aaveGroupLanes(
      [
        {
          ...{ side: "debt", symbol: "DAI", address: "0xda1", change: String(after - before), changeProv: saidAt },
          ...{ before: String(before), beforeProv: saidAt, after: String(after), afterProv: saidAt },
          ...{ price: 1, priceField: "price_usd", chain: true },
        },
      ],
      "Repay",
    ),
  })),
  "Repays",
);
// One row's own sheet, drawn while its account's state is not read.
const rowInput = {
  balances: [
    {
      side: "debt",
      symbol: "DAI",
      address: "0xda1",
      change: "-43",
      changeProv: saidAt,
      after: { value: "7", prov: saidAt },
    },
  ],
  label: "Repay",
  eventType: "repay",
};
const rowSheet = aaveRowSheet(rowInput);
const panelsOf = (sheet) => sheet.panels.flatMap((p) => p.rows.map((r) => [p.panel, r.key, r.value.none]));
const rowOf = (sheet) => {
  const d = sheet.sides.find((s) => s.side === "debt");
  return { total: d.total.none, moved: d.rows.map((r) => r.amount.text), owed: d.assets.map((r) => r.amount.text) };
};
// The amounts the pane's Overview lists for the debt.
const { SheetTopline } = await import("@/components/shared/event-sheet-topline");
const overview = (sheet) => {
  const html = renderToStaticMarkup(h(SheetTopline, { sheet }));
  const debt = html.slice(html.indexOf('data-topline-headline="debt"'));
  return debt
    .replace(/<svg.*?<\/svg>/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};
const marketRow = { key: "group-market", label: "Market move", usd: { text: "$3", cents: 3 } };
const marketUnseen = laneSheetUnseen(
  { ...lanes, sides: lanes.sides.map((s) => (s.side === "debt" ? { ...s, rows: [...s.rows, marketRow] } : s)) },
  unseenIn("DAI"),
)
  .sides.find((s) => s.side === "debt")
  .rows.find((r) => r.key === "group-market").usd;
const end = (symbol, asset, after, more) => ({
  key: symbol,
  symbol,
  asset,
  side: "debt",
  before: { value: "5", info: saidAt },
  after: { value: after, info: saidAt },
  ...more,
});
const ends = endsUnseen(
  [
    end("DAI", "0xda1", "0"),
    end("USDC", "0xa0b", "0"),
    end("DAI", "0xda1", "3"),
    end("DAI", null, "0", { stated: true }),
    end("DAI", "0xda1", "0", { side: "collateral" }),
  ],
  unseenIn("DAI"),
).map((r) => r.after?.value ?? null);

// The Explanation: each event's sentences without a missing debt and with one.
const { aaveV3EventProse } = await import("@/lib/aave-v3/event-prose");
const { morphoEventProse } = await import("@/lib/morpho/event-prose");
const { sheetSideBullets } = await import("@/components/shared/timeline-run-card");
const { debtUnseen } = await import("@/components/shared/event-sheet");
const { mergeGroupSheet } = await import("@/components/shared/group-sheet");
const both = (say, missing) => [say(null), say(missing)].map((p) => p.L4.map((s) => s.text));
const aaveSays = (ctx, state, symbol = "DAI") =>
  both(
    (unlisted) =>
      aaveV3EventProse({
        ctx: { reserveSymbol: "USDC", reserve: "0xa0b", amount: "-100", ...ctx },
        protocol: "Aave V3",
        chainId: 1,
        state,
        unlisted,
      }),
    unseenIn(symbol),
  );
const morphoSays = (ctx) =>
  both(
    (unlisted) =>
      morphoEventProse({
        ctx: { loanSymbol: "USDC", collateralSymbol: "WETH", borrowedAfter: "0", ...ctx },
        unlisted,
      }),
    unseenIn("USDC", "position"),
  );
const { sparkEventProse } = await import("@/lib/spark/event-prose");
/** SparkLend's event on 100 USDC, the account read around it by its health factors. */
const sparkSays = (ctx, hf, symbol = "DAI") =>
  both(
    (unlisted) =>
      sparkEventProse({
        ctx: { reserveSymbol: "USDC", side: "debt", assetsDelta: "-100", ...ctx },
        reserveAddress: "0xa0b",
        state: hf && {
          before: { hf: hf[0] },
          after: { hf: hf[1] },
          emptyAfter: hf[2] ?? false,
          emodeBefore: { id: 0 },
          emodeAfter: { id: 0 },
        },
        unlisted,
      }),
    unseenIn(symbol),
  );
const { compoundV2EventProse } = await import("@/lib/compound-v2/event-prose");
const v2Says = (ctx, missing) =>
  both((unlisted) => {
    const e = { context: { protocol: "compound-v2", data: { market: "usdc", marketSymbol: "USDC", ...ctx } } };
    return compoundV2EventProse({ ctx: e.context.data, siblings: [e], self: e, unlisted });
  }, unseenIn(missing));
const v2Borrow = { eventType: "borrow", assetsDelta: "10", debtAfter: "10" };
const says = {
  v2First: v2Says(v2Borrow, "USDC"),
  v2Other: v2Says(v2Borrow, "DAI"),
  v2Cleared: v2Says({ eventType: "repay", assetsDelta: "-10", debtAfter: "0" }, "USDC"),
  aaveCleared: aaveSays({ eventType: "repay", debtAfter: "0" }, { hfBefore: 2, hfAfter: null }),
  aaveSameAsset: aaveSays({ eventType: "repay", debtAfter: "0" }, undefined, "USDC"),
  aaveNear: aaveSays({ eventType: "withdraw", supplyAfter: "5" }, { hfBefore: 1.5, hfAfter: 1.15, prevHf: 1.9 }),
  aaveSafe: aaveSays({ eventType: "repay", debtAfter: "9" }, { hfBefore: 3, hfAfter: 4 }),
  aaveLiquidation: aaveSays(
    { eventType: "liquidation", debtToCover: "50", liquidatedCollateralAmount: "1", collateralSymbol: "WETH" },
    { hfBefore: 0.98, hfAfter: 1.3 },
  ),
  sparkCleared: sparkSays({ eventType: "repay", debtAfter: "0" }, [2, null]),
  sparkSameAsset: sparkSays({ eventType: "repay", debtAfter: "0" }, undefined, "USDC"),
  sparkSafer: sparkSays({ eventType: "repay", debtAfter: "9" }, [1.25, 2]),
  sparkClosed: sparkSays({ eventType: "withdraw", side: "supply", supplyAfter: "0" }, [2, null, true]),
  sparkLiquidation: sparkSays(
    {
      eventType: "liquidation",
      debtToCover: "50",
      liquidatedCollateralAmount: "1",
      collateralSymbol: "WETH",
      liquidator: "0x9",
    },
    [0.98, 1.3],
  ),
  sparkUnread: sparkSays({ eventType: "repay", debtAfter: "9" }),
  morphoRepaid: morphoSays({
    eventType: "repay",
    assetsDelta: "-10",
    debtAfter: "0",
    debtBefore: "10",
    collateralAfter: "1",
  }),
  morphoClosed: morphoSays({
    eventType: "withdraw_collateral",
    assetsDelta: "-1",
    debtAfter: "0",
    collateralAfter: "0",
  }),
  morphoFirst: morphoSays({
    eventType: "borrow",
    assetsDelta: "10",
    debtAfter: "10",
    debtBefore: "0",
    collateralAfter: "1",
  }),
  morphoSupply: morphoSays({ eventType: "supply", assetsDelta: "10", collateralAfter: "0" }),
};
// A group's: its sides' lines.
const groupSheetOf = (unlisted) => {
  const drawn = aave({ owed: 1000, raw: true });
  // What the debt was before the group.
  const before = { key: "before", label: "Before", amount: { text: "2,000", value: "2000", symbol: "USDC" } };
  const sides = drawn.sides.map((s) =>
    s.side !== "debt" ? s : unlisted ? debtUnseen({ ...s, before }, unseenIn("DAI")) : { ...s, before },
  );
  const sheet = { ...drawn, sides };
  return mergeGroupSheet(
    ["a", "b"].map((id, n) => ({ id, timestamp: n, sheet: { ...sheet, tx: id } })),
    "Repays",
  );
};
const lines = (sheet) =>
  sheetSideBullets(sheet, new Set()).map((l) =>
    renderToStaticMarkup(l)
      .replace(/<[^>]*>/g, "")
      .replaceAll("&#x27;", "'"),
  );
const groupSays = [lines(groupSheetOf(false)), lines(groupSheetOf(true))];

// A position that both lends and borrows draws its cells.
const { useMorphoOpened } = await import("@/components/protocol/morpho/morpho-cells");
const cellsOf = (unlisted) => {
  let opened;
  const ctx = {
    ...repay(true).context.data,
    marketId: "0x1",
    collateralAfter: "1",
    debtBefore: "20",
    debtAfter: "10",
    suppliedAfter: "5",
    supplyBefore: "5",
  };
  const Cells = () => {
    const debt = { kind: "stat", key: "debt", label: "Debt", changed: true, value: { after: { text: "10" } } };
    opened = useMorphoOpened(ctx, { blockNumber: 1, chainId: 1 }, undefined, [debt], undefined, "Repay");
    return null;
  };
  const debts = unlisted ? [{ symbol: ctx.loanSymbol }] : [];
  renderToStaticMarkup(h(UnseenDebtProvider, { debts, noun: "position" }, h(Cells)));
  const text = (c) => (typeof c.value.after.text === "string" ? c.value.after.text : "loading");
  return { sheet: opened.sheet == null, cells: Object.fromEntries(opened.cells.map((c) => [c.key, text(c)])) };
};

// Compound V2's debts after each event of one history, without a missing DAI
// debt and with one: a borrow's or repay's log states its market's.
const v2All = JSON.parse(readFileSync("scripts/verify/fixtures/compound-v2-flows.json", "utf8")).fixtures;
const { folderEnds } = await import("@/lib/shared/group-ends");
const v2Debts = (name, unlisted) => {
  const x = v2All.find((y) => y.name === name);
  const r = compoundV2FlowRows(x.events, new Map([...compoundV2RowPrices(x.events), ...Object.entries(x.prices)]));
  const o = { ...opts, now: x.events.at(-1).timestamp + 60 };
  const replay = C.ctokenFlowReplay(r, o);
  const focus = {
    model: buildFlowModel(C.ctokenFlowTimeline(r, o)),
    events: C.ctokenFocusEvents(replay),
    read: "done",
  };
  const ledger = { states: C.ctokenEventStates(replay), brand: "Compound" };
  return x.events.map((e) => {
    let sheet;
    const Read = () => {
      sheet = useCompoundV2Sheet({ ctx: e.context.data, eventId: e.id, label: "Event" });
      return null;
    };
    renderToStaticMarkup(
      h(
        UnseenDebtProvider,
        { debts: unlisted ? [{ key: "dai", symbol: "DAI" }] : [] },
        h(FlowFocusContext.Provider, { value: focus }, h(CTokenLedgerContext.Provider, { value: ledger }, h(Read))),
      ),
    );
    const debt = sheet?.sides.find((y) => y.side === "debt");
    return {
      type: e.context.data.eventType,
      market: e.context.data.marketSymbol,
      total: debt && (debt.total.none ?? debt.total.text),
      rows: debt && Object.fromEntries((debt.assets ?? []).map((a) => [a.amount.symbol, a.amount.text])),
      repaid: debt?.repaid ?? [],
      carry: Object.fromEntries((debt?.carry ?? []).map((r) => [r.key, r.usd.text])),
      interest: Object.fromEntries(
        (debt?.carry.find((r) => r.key === "interest")?.sub ?? []).map((r) => [r.amount.symbol, r.amount.text]),
      ),
    };
  });
};
const v2 = Object.fromEntries(
  ["open-interest", "closed-repaid-transfers"].map((n) => [n, [v2Debts(n, false), v2Debts(n, true)]]),
);
// A Compound V2 group's ends are the first and last rows' own.
const v2Folder = {
  stateBefore: { "debt:dai": "5" },
  stateAfter: { "debt:dai": "0" },
  legs: [{ verb: "Repaid", asset: "dai", assetKeyKind: "marketKey", symbol: "DAI", decimals: 0 }],
};
const v2Ends = folderEnds(v2Folder, false);
const v2EndsNow = endsUnseen(
  v2Ends.map((e) => ({ ...e, key: "k", before: { value: e.before }, after: { value: e.after } })),
  { why: "", has: () => true },
).map((e) => [e.before?.value ?? null, e.after?.value ?? null]);

// A group whose members state interest and a market move.
const carried = (unlisted) => {
  const drawn = aave({ owed: 1000, raw: true });
  const usd = { text: "$3", cents: 3 };
  const carry = [
    { key: "last", label: "Last event", usd: { text: "$9", cents: 9 } },
    {
      key: "interest",
      label: "Interest",
      usd,
      sub: ["DAI", "USDC"].map((symbol) => ({ key: symbol, label: symbol, amount: { text: "1", value: "1", symbol } })),
    },
    { key: "market", label: "Market move", usd },
  ];
  const sides = drawn.sides.map((s) =>
    s.side !== "debt" ? s : unlisted ? debtUnseen({ ...s, carry }, unseenIn("DAI")) : { ...s, carry },
  );
  const merged = mergeGroupSheet(
    ["a", "b"].map((id, n) => ({ id, timestamp: n, sheet: { ...drawn, sides, tx: id } })),
    "Repays",
  );
  const rows = merged?.sides.find((s) => s.side === "debt").rows ?? [];
  return Object.fromEntries(rows.filter((r) => /interest|market/.test(r.key)).map((r) => [r.key, r.usd.text]));
};

console.log(
  JSON.stringify({
    ...Object.fromEntries(
      Object.entries(at).flatMap(([k, e]) => [
        [k, draw(e, false)],
        [`${k}Unlisted`, draw(e, true)],
      ]),
    ),
    aave: {
      repaid: aave({ unlisted: false }),
      unlisted: aave({ unlisted: true }),
      chain: aave({ unlisted: true, balances: "chain-read-at-block" }),
      chainListed: aave({ unlisted: false, balances: "chain-read-at-block" }),
      owing: aave({ owed: 1000, unlisted: false }),
      owingUnlisted: aave({ owed: 1000, unlisted: true }),
      owingOrdered: aave({ owed: 1000, unlisted: true, order: { collateral: ["WETH"], debt: ["USDC"] } }),
      noAccount: aave({ owed: 1000, unlisted: true, account: false }),
    },
    morpho: {
      repaid: morpho(repay(false), false),
      unlisted: morpho(repay(false), true),
      loading: morpho(repay(false), true, "loading"),
      owing: morpho(repay(true), false),
      owingUnlisted: morpho(repay(true), true),
      loan: repay(true).context.data.loanSymbol,
    },
    v3: { stated: v3(true), replayed: v3(false) },
    group: {
      listed: groupDebt(lanes),
      unlisted: groupDebt(laneSheetUnseen(lanes, unseenIn("DAI"))),
      // Aave rows' `chain_debt_*`: the events' scaled amounts at the block's index.
      aave: groupDebt(laneSheetUnseen(aaveLanes, unseenIn("DAI"))),
      overview: [overview(lanes), overview(laneSheetUnseen(lanes, unseenIn("DAI")))],
      market: marketUnseen,
      row: [rowOf(rowSheet), rowOf(rowSheetUnseen(rowSheet, unseenIn("DAI")))],
      rowPanels: panelsOf(rowSheet),
      feePanels: panelsOf(aaveRowSheet({ ...rowInput, fee: true })),
    },
    ends,
    says,
    groupSays,
    v2,
    v2EndsNow,
    carried: [carried(false), carried(true)],
    cells: [cellsOf(false), cellsOf(true)],
  }),
);
