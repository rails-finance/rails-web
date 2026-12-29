// Run by scripts/test/long-history.test.mjs through tsx: event cards of an
// account of 12,000 events, drawn closed and drawn open, with counts of what
// drawing them read. Prints JSON.
//
// `events` counts reads of the page's event list, `rows` reads of a day row's
// legs, and `copies` legs copied: a receipt lists its legs by copying them or
// by reading the day rows', so a closed card does neither.
import * as React from "react";
import { isDeepStrictEqual } from "node:util";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

// The app's .tsx compiles to `React.createElement` under tsx.
globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const h = React.createElement;

const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { assetsMovedTo, createFlowFocusStore, eventAssetSum, eventCum, eventTokenSum, focusIndexOf, txEventsOf } =
  await import("@/lib/shared/flow-focus");
const { addLeg, bucketLegs, buildFlowModel, hasParts, rowLegs } = await import("@/lib/shared/flows-timeline");
const { EventCellGrid } = await import("@/components/shared/event-cells");
const { LedgerOpenContext } = await import("@/components/shared/event-ledger");
const { CTokenLedgerContext } = await import("@/components/shared/ctoken-event-ledger");
const { CompoundV2EventCard } = await import("@/components/protocol/compound-v2/compound-v2-event-card");
const { useCTokenLedgerCells } = await import("@/components/shared/ctoken-event-ledger");
const { useCompoundV2Sheet } = await import("@/components/protocol/compound-v2/compound-v2-event-sheet");
const { ctokenEventStates, ctokenFlowReplay, ctokenFlowTimeline, ctokenFocusEvents } = await import(
  "@/lib/shared/ctoken-flows"
);
const { CompoundFlowReplayContext } = await import("@/components/protocol/compound/compound-ledger");
const { useCompoundCells } = await import("@/components/protocol/compound/compound-event-detail");
const { compoundFlowReplay, compoundFlowTimeline, compoundFocusEvents, replayedIndex } = await import(
  "@/lib/compound/flows"
);
const { liquityFlowTimeline, liquityFocusEvents } = await import("@/lib/shared/liquity-flows");
const { AaveFamilyLedgers } = await import("@/components/protocol/aave-v3/aave-family-cells");
const { LiquityLedgerProvider } = await import("@/components/protocol/liquity-family/liquity-ledger");
const { FluidLedgerProvider } = await import("@/components/protocol/fluid/fluid-ledger");
const { FrankencoinLedgerProvider } = await import("@/components/protocol/frankencoin/frankencoin-ledger");
const { FxLedgerProvider } = await import("@/components/protocol/fx/fx-ledger");
const { LlamalendLedgerProvider } = await import("@/components/protocol/llamalend/llamalend-ledger");
const { MapleFlowsPoolContext, MapleLedgerProvider } = await import("@/components/protocol/maple/maple-ledger");
const { MakerLedgerProvider } = await import("@/components/protocol/makerdao/makerdao-ledger");
const { MorphoLedgerProvider } = await import("@/components/protocol/morpho/morpho-ledger");
const { PolarisLedgerProvider } = await import("@/components/protocol/polaris/polaris-ledger");
const { PwnLedgerProvider } = await import("@/components/protocol/pwn/pwn-ledger");

const N = 12_000;
const T0 = 1_700_000_000;
/** Eleven events a day, every fifth transaction holding two. */
const at = (i) => ({ ts: T0 + Math.floor(i / 11) * 86_400 + (i % 11) * 60, tx: `0x${i % 5 === 1 ? i - 1 : i}` });
const NOW = T0 + (N / 11 + 2) * 86_400;

const reads = { events: 0, rows: 0, copies: 0, texts: 0 };
// `texts`: numbers put into text, by a kept formatter or a call of its own.
const formatOf = Object.getOwnPropertyDescriptor(Intl.NumberFormat.prototype, "format").get;
Object.defineProperty(Intl.NumberFormat.prototype, "format", {
  configurable: true,
  get() {
    reads.texts++;
    return formatOf.call(this);
  },
});
const localeText = Number.prototype.toLocaleString;
Number.prototype.toLocaleString = function (...a) {
  reads.texts++;
  return localeText.apply(this, a);
};
/** The focus value of a page, its lists counting their reads. */
function focusOf(timeline, events) {
  const model = buildFlowModel(timeline);
  for (const r of model.rows) {
    const { legs } = r;
    Object.defineProperty(r, "legs", { enumerable: true, get: () => (reads.rows++, legs) });
  }
  const counted = events.map((e) => ({
    ...e,
    legs: e.legs.map((l) => new Proxy(l, { ownKeys: (t) => (reads.copies++, Reflect.ownKeys(t)) })),
  }));
  const list = new Proxy(counted, {
    get(t, k, r) {
      if (typeof k === "string" && k.charCodeAt(0) < 58 && k !== "") reads.events++;
      return Reflect.get(t, k, r);
    },
  });
  return { store: createFlowFocusStore(), model, events: list, read: "done" };
}

/** What `count` cards read, spread over the history, once the first has been
 *  drawn. */
function drawn(focus, card, ids, wrap = (x) => x) {
  const draw = (some, open) => {
    Object.assign(reads, { events: 0, rows: 0, copies: 0, texts: 0 });
    const html = renderToStaticMarkup(
      h(
        FlowFocusContext.Provider,
        { value: focus },
        h(LedgerOpenContext.Provider, { value: open }, wrap(some.map((id) => h(card, { key: id, id })))),
      ),
    );
    return { ...reads, toggles: (html.match(/data-ledger-toggle/g) ?? []).length, html: open ? html.length : 0 };
  };
  const some = (count) => Array.from({ length: count }, (_, i) => ids[Math.floor(((i + 1) * ids.length) / count) - 1]);
  return {
    first: draw(some(1), false),
    hundred: draw(some(100), false),
    four: draw(some(400), false),
    open: draw(some(1), true),
    again: draw(some(2).slice(0, 1), true),
  };
}

// ── Compound V2: supplies, borrows, repayments and withdrawals of three markets ──
const MARKETS = [
  { market: "eth", symbol: "ETH", price: 2000, side: "supply" },
  { market: "dai", symbol: "DAI", price: 1, side: "debt" },
  { market: "wbtc2", symbol: "WBTC", price: 40_000, side: "supply" },
];
const held = {};
const v2Events = Array.from({ length: N }, (_, i) => {
  const m = MARKETS[i % 3];
  const supply = m.side === "supply";
  const before = (held[m.market] ?? 0) * 1.000001;
  const out = i % 7 === 3 && before > 1;
  const move = out ? -before / 2 : 1 + ((i * 37) % 100) / 8;
  const after = (held[m.market] = before + move);
  const kind = supply ? (out ? "redeem" : "mint") : out ? "repay" : "borrow";
  const { ts, tx } = at(i);
  return {
    id: `${kind}:${i}`,
    protocol: "compound-v2",
    wallet: "0x8888882f8f843896699869179fb6e4f7e3b58888",
    blockNumber: 12_000_000 + i,
    timestamp: ts,
    txHash: tx,
    actionType: kind,
    actionLabel: kind,
    flows: [],
    context: {
      protocol: "compound-v2",
      data: {
        eventType: kind,
        market: m.market,
        marketSymbol: m.symbol,
        side: m.side,
        isOpen: false,
        assetsDelta: String(move),
        ...(supply
          ? { cTokensDelta: String(move * 50), cTokensAfter: String(after * 50) }
          : { accountBorrows: String(after), debtBefore: String(before), debtAfter: String(after) }),
        ...(supply ? { supplyBefore: String(before), supplyAfter: String(after) } : {}),
      },
    },
  };
});
const v2Rows = v2Events.map((e, i) => {
  const c = e.context.data;
  const supply = c.side === "supply";
  return {
    id: e.id,
    ts: e.timestamp,
    block: e.blockNumber,
    tx: e.txHash,
    kind: supply ? (c.eventType === "mint" ? "supply" : "withdraw") : c.eventType,
    market: c.market,
    symbol: c.marketSymbol,
    underlying: null,
    supplyBefore: supply ? Number(c.supplyBefore) : null,
    supplyAfter: supply ? Number(c.supplyAfter) : null,
    debtBefore: supply ? null : Number(c.debtBefore),
    debtAfter: supply ? null : Number(c.debtAfter),
    exchangeRate: 0.02,
    amount: Math.abs(Number(c.assetsDelta)),
    price: MARKETS[i % 3].price * (1 + (i % 40) / 100),
  };
});
const v2Opts = { vocab: { brand: "Compound", receipt: "cToken" }, now: NOW, live: null };
const v2Replay = ctokenFlowReplay(v2Rows, v2Opts);
const v2States = ctokenEventStates(v2Replay);
const v2Focus = focusOf(ctokenFlowTimeline(v2Rows, v2Opts), ctokenFocusEvents(v2Replay));
const v2Ids = v2Events.map((e) => e.id);
const v2By = new Map(v2Events.map((e) => [e.id, e]));
const v2Wrap = (el) => h(CTokenLedgerContext.Provider, { value: { states: v2States, brand: "Compound" } }, el);

// ── Compound V3: base borrowed and repaid, one collateral supplied ──
let base = 0;
let coll = 0;
const v3Rows = Array.from({ length: N }, (_, i) => {
  const { ts, tx } = at(i);
  const isBase = i % 2 === 1;
  const delta = isBase ? (i % 5 === 3 && base < -10 ? 10 : -1) : 0.01;
  if (isBase) base += delta;
  else coll += delta;
  const u = (x) => BigInt(Math.round(x * 1e6));
  return {
    id: `v3:${i}`,
    ts,
    tx,
    block: 1000 + i,
    kind: isBase ? (delta > 0 ? "supply" : "withdraw") : "supply_collateral",
    isBase,
    token: isBase ? "0xbase" : "0xcoll",
    symbol: isBase ? "USDC" : "wstETH",
    delta,
    ...(isBase ? {} : { collAfter: coll }),
    baseAfter: base,
    baseInterest: 0,
    units: { delta: isBase ? u(delta) : BigInt(0), after: u(base), interest: BigInt(0) },
    baseUnsettled: false,
    usdValue: null,
    factors: null,
    prices: { "0xcoll": 4000 + (i % 50), "0xbase": 1 },
  };
});
const v3Opts = {
  baseToken: "0xbase",
  baseSymbol: "USDC",
  baseDecimals: 6,
  now: NOW,
  live: null,
  comet: "cUSDCv3",
  quoteUnit: "USD",
};
const v3Replay = compoundFlowReplay(v3Rows, v3Opts);
const v3Focus = focusOf(compoundFlowTimeline(v3Rows, v3Opts), compoundFocusEvents(v3Replay));
const v3Counted = {
  ...v3Replay,
  replayed: new Proxy(v3Replay.replayed, {
    get(t, k, r) {
      if (typeof k === "string" && k.charCodeAt(0) < 58) reads.events++;
      return Reflect.get(t, k, r);
    },
  }),
};
const v3By = new Map(v3Rows.map((r) => [r.id, r]));
function V3Card({ id }) {
  const r = v3By.get(id);
  const { cells, ledgers } = useCompoundCells({
    ctx: {
      eventType: r.kind,
      market: "usdc",
      marketLabel: "cUSDCv3",
      assetSymbol: r.symbol,
      isBase: r.isBase,
      assetsDelta: String(r.delta),
      baseAfter: String(r.baseAfter),
      ...(r.isBase ? {} : { collateralAfter: String(r.collAfter) }),
    },
    blockNumber: r.block,
    timestamp: r.ts,
    eventId: id,
    label: "Event",
  });
  return ledgers.provider(h(EventCellGrid, { cells }));
}

// ── The families whose events state their sides, over one Liquity history ──
let lc = 0;
let ld = 0;
const lqRows = Array.from({ length: N }, (_, i) => {
  const { ts, tx } = at(i);
  const collOp = i % 6 === 5 ? -lc / 3 : 1 + (i % 9) / 7;
  const debtOp = i % 8 === 7 ? -ld / 4 : 500 + (i % 13);
  lc += collOp;
  ld += debtOp;
  return {
    id: `lq:${i}`,
    ts,
    tx,
    block: 1000 + i,
    kind: "owner",
    collAfter: lc,
    debtAfter: ld,
    collOp,
    debtOp,
    upfrontFee: 0,
    collFromRedist: 0,
    debtFromRedist: 0,
    surplus: 0,
    price: 2000 + (i % 30),
  };
});
const lqFocus = focusOf(
  liquityFlowTimeline(lqRows, { collSymbol: "WETH", debtSymbol: "BOLD", surplusClaimed: false, now: NOW, live: null }),
  liquityFocusEvents(lqRows, "WETH", "BOLD"),
);
const CELLS = ["collateral", "debt"].map((side) => ({
  kind: "ledger",
  side,
  key: side,
  label: side,
  changed: true,
  value: { after: { text: "12.5" } },
}));
const FAMILIES = {
  liquity: [LiquityLedgerProvider, {}],
  makerdao: [MakerLedgerProvider, {}],
  fluid: [FluidLedgerProvider, {}],
  frankencoin: [FrankencoinLedgerProvider, {}],
  fx: [FxLedgerProvider, {}],
  llamalend: [LlamalendLedgerProvider, {}],
  maple: [MapleLedgerProvider, { pool: "pool" }],
  morpho: [MorphoLedgerProvider, {}],
  polaris: [PolarisLedgerProvider, { flowRow: true }],
  pwn: [PwnLedgerProvider, { flowRow: true }],
  aaveFamily: [AaveFamilyLedgers, { state: {}, coords: {} }],
};
const lqBy = new Map(lqRows.map((r) => [r.id, r]));
const family = ([Provider, props]) =>
  drawn(
    lqFocus,
    ({ id }) => h(Provider, { ...props, eventId: id, eventTs: lqBy.get(id).ts }, h(EventCellGrid, { cells: CELLS })),
    [...lqBy.keys()],
    (el) => h(MapleFlowsPoolContext.Provider, { value: "pool" }, el),
  );
/** The state an Aave-family card reads from the chain is not made up here, so
 *  its cards are drawn closed alone. */
const closedOnly = ([Provider, props]) => {
  const some = (count) => Array.from({ length: count }, (_, i) => `lq:${Math.floor(((i + 1) * N) / count) - 1}`);
  const draw = (ids) => {
    Object.assign(reads, { events: 0, rows: 0, copies: 0, texts: 0 });
    renderToStaticMarkup(
      h(
        FlowFocusContext.Provider,
        { value: lqFocus },
        ids.map((id) =>
          h(Provider, { ...props, key: id, eventId: id, eventTs: T0 }, h(EventCellGrid, { cells: CELLS })),
        ),
      ),
    );
    return { ...reads };
  };
  return { first: draw(some(1)), hundred: draw(some(100)), four: draw(some(400)), open: null, again: null };
};

// ── The figures against a walk of every event up to the card's ──
/** The sums at one event by walking the history: what the shared sums must
 *  equal to the last digit. */
function walk(model, events, i) {
  let last = i;
  while (events[i].tx && events[last + 1]?.tx === events[i].tx) last++;
  const start = model.start / 86_400_000;
  const row = model.rows.findIndex((r) => r.day + start === Math.floor(events[i].ts / 86_400));
  const usd = Object.fromEntries(model.buckets.map((b) => [b.key, model.rows[row - 1]?.cum[b.key] ?? 0]));
  const tokens = Object.fromEntries(model.buckets.map((b) => [b.key, 0]));
  const byAsset = Object.fromEntries(model.buckets.map((b) => [b.key, {}]));
  const legs = Object.fromEntries(model.buckets.map((b) => [b.key, {}]));
  events.slice(0, last + 1).forEach((e) => {
    const today = Math.floor(e.ts / 86_400) === model.rows[row].day + start;
    for (const l of e.legs) {
      if (today) usd[l.bucket] = addLeg(usd[l.bucket], l);
      tokens[l.bucket] += l.amount;
      byAsset[l.bucket][l.symbol] = (byAsset[l.bucket][l.symbol] ?? 0) + l.amount;
      if (hasParts(l)) (legs[l.bucket][l.symbol] ??= []).push({ ...l, ts: e.ts });
    }
  });
  return { usd, tokens, byAsset, legs };
}
function compare(rows) {
  const replay = ctokenFlowReplay(rows, v2Opts);
  const states = ctokenEventStates(replay);
  const events = ctokenFocusEvents(replay);
  const model = buildFlowModel(ctokenFlowTimeline(rows, v2Opts));
  const out = [];
  const every = Math.max(1, Math.floor(events.length / 60));
  for (let i = events.length - 1; i >= 0; i -= every) {
    const { id } = events[i];
    const cum = eventCum(model, events, id);
    const want = walk(model, events, i);
    const sums = ["collateral", "debt"].map((s) =>
      eventAssetSum(model, events, s, cum, id, states.get(id).balances[s]),
    );
    const merged = (k) => Object.assign({}, ...sums.map((s) => s[k]));
    out.push({
      id,
      exact: cum.exact,
      got: { usd: cum.after, byAsset: merged("after"), legs: merged("legs") },
      want: { usd: want.usd, byAsset: want.byAsset, legs: want.legs },
    });
  }
  return out;
}
function compareTokens(rows) {
  const events = liquityFocusEvents(rows, "WETH", "BOLD");
  const model = buildFlowModel(
    liquityFlowTimeline(rows, { collSymbol: "WETH", debtSymbol: "BOLD", surplusClaimed: false, now: NOW, live: null }),
  );
  const out = [];
  for (let i = events.length - 1; i >= 0; i -= Math.max(1, Math.floor(events.length / 60))) {
    const { id } = events[i];
    const cum = eventCum(model, events, id);
    const { tokens, usd } = walk(model, events, i);
    const sums = ["collateral", "debt"].map((s) => eventTokenSum(model, events, s, cum, id).after);
    out.push({
      id,
      exact: cum.exact,
      got: { usd: cum.after, tokens: Object.assign({}, ...sums) },
      want: { usd, tokens },
    });
  }
  return out;
}
/** The lookups the event sheets make, against a search of the list. */
function compareLookups(replay, timeline, events) {
  const model = buildFlowModel(timeline);
  const out = [];
  for (let i = events.length - 1; i >= 0; i -= Math.max(1, Math.floor(events.length / 60))) {
    const { id, tx } = events[i];
    const same = events.filter((e) => e.tx === tx);
    const first = events.indexOf(same[0]);
    const last = first + same.length - 1;
    const moved = (side) => {
      const keys = model.buckets.filter((b) => b.side === side).map((b) => b.key);
      const legs = events.slice(0, last + 1).flatMap((e) => e.legs);
      return [...new Set(legs.filter((l) => l.symbol && !l.accrual && keys.includes(l.bucket)).map((l) => l.symbol))];
    };
    const got = txEventsOf(events, id);
    out.push({
      id,
      exact: true,
      got: {
        tx: { first: got.first, last: got.last, ids: got.events.map((e) => e.id), prev: got.prev?.id ?? null },
        at: focusIndexOf(events, id),
        row: replay ? replayedIndex(replay.replayed, id) : null,
        moved: ["collateral", "debt"].map((side) => assetsMovedTo(model, events, side, last)),
      },
      want: {
        tx: { first, last, ids: same.map((e) => e.id), prev: events[first - 1]?.id ?? null },
        at: i,
        row: replay ? replay.replayed.findIndex((r) => r.ev.id === id) : null,
        moved: ["collateral", "debt"].map(moved),
      },
    });
  }
  return out;
}
/** The legs behind each card's totals against the lists added up row by row,
 *  over days that add up and days whose events miss a price their row has:
 *  either way the card stands at its event (ui-jobs 1307, 1308). On the page's
 *  first day it is the row less the events after it, which keeps that price. */
function compareParts(rows) {
  const replay = ctokenFlowReplay(rows, v2Opts);
  const model = buildFlowModel(ctokenFlowTimeline(rows, v2Opts));
  const start = model.start / 86_400_000;
  const events = ctokenFocusEvents(replay);
  const step = Math.max(1, Math.floor(events.length / 60));
  // Every other day the cards stand on: legs with no price, in its events and its row.
  const days = new Set(
    events.filter((_, i) => (events.length - 1 - i) % step === 0).map((e) => Math.floor(e.ts / 86_400)),
  );
  const unread = new Set([...days].filter((_, i) => i % 2 === 0));
  const bare = (l) => ({ ...l, usd: null, price: null });
  const firstDay = model.rows[0].legs;
  for (const day of unread) {
    const e = events.findIndex((x) => Math.floor(x.ts / 86_400) === day && x.legs.some((l) => !l.accrual));
    events[e] = { ...events[e], legs: events[e].legs.map((l) => (l.accrual ? l : bare(l))) };
    const row = model.rows.find((r) => r.day + start === day);
    const at = row.legs.findIndex((l) => !l.accrual);
    row.legs = row.legs.map((l, i) => (i === at ? bare(l) : l));
  }
  const out = [];
  for (let i = events.length - 1; i >= 0; i -= step) {
    const { id, ts, tx } = events[i];
    const cum = eventCum(model, events, id);
    const day = Math.floor(ts / 86_400);
    const row = model.rows.findIndex((r) => r.day + start === day);
    let last = i;
    while (tx && events[last + 1]?.tx === tx) last++;
    const today = events
      .slice(0, last + 1)
      .filter((e) => Math.floor(e.ts / 86_400) === day)
      .flatMap((e) => e.legs.map((l) => ({ ...l, ts: e.ts })));
    const upTo = new Set(events.slice(0, last + 1).map((e) => e.id));
    const early = (legs) => legs.filter((l) => upTo.has(l.event));
    const byRow = row === 0 && unread.has(day);
    const usd = Object.fromEntries(model.buckets.map((b) => [b.key, 0]));
    if (byRow) for (const l of early(firstDay)) usd[l.bucket] = addLeg(usd[l.bucket], l);
    out.push({
      id,
      exact: cum.exact,
      got: { exact: cum.exact, parts: cum.parts, usd: cum.after },
      want: {
        exact: byRow || !unread.has(day),
        parts: bucketLegs(byRow ? early(model.rows[0].legs) : [...rowLegs(model, row - 1), ...today]),
        usd: byRow ? usd : walk(model, events, i).usd,
      },
    });
  }
  return out;
}
const v3Lookups = (rows) => {
  const replay = compoundFlowReplay(rows, v3Opts);
  return compareLookups(replay, compoundFlowTimeline(rows, v3Opts), compoundFocusEvents(replay));
};
const v2Lookups = (rows) =>
  compareLookups(null, ctokenFlowTimeline(rows, v2Opts), ctokenFocusEvents(ctokenFlowReplay(rows, v2Opts)));
/** The events whose figures differ from the walk's, and how many were read. */
const verdict = (xs) => ({
  read: xs.length,
  exact: xs.filter((x) => x.exact).length,
  differ: xs.filter((x) => !isDeepStrictEqual(x.got, x.want)).map((x) => x.id),
});

/** The texts and receipts a Compound V2 card's sheet and account cells make
 *  before one is drawn, and that a drawn sheet does state its dollars. */
function sheetTexts() {
  const id = v2Ids.at(-1);
  const e = v2By.get(id);
  let out;
  const Probe = () => {
    useCTokenLedgerCells(id, e.timestamp); // The page's sums, built once.
    reads.texts = 0;
    const sheet = useCompoundV2Sheet({ ctx: e.context.data, eventId: id, label: e.actionLabel });
    useCTokenLedgerCells(id, e.timestamp);
    const closed = reads.texts;
    out = { closed, sides: sheet.sides.length, dollars: sheet.sides.every((x) => /^\$[\d,.]+$/.test(x.total.text)) };
    return null;
  };
  renderToStaticMarkup(h(FlowFocusContext.Provider, { value: v2Focus }, v2Wrap(h(Probe))));
  return out;
}

process.stdout.write(
  JSON.stringify({
    n: N,
    sheets: sheetTexts(),
    figures: {
      byAssetLong: verdict(compare(v2Rows)),
      byAssetShort: verdict(compare(v2Rows.slice(0, 30))),
      partsLong: verdict(compareParts(v2Rows)),
      partsShort: verdict(compareParts(v2Rows.slice(0, 30))),
      lookupsV2Long: verdict(v2Lookups(v2Rows)),
      lookupsV2Short: verdict(v2Lookups(v2Rows.slice(0, 30))),
      lookupsV3Long: verdict(v3Lookups(v3Rows)),
      lookupsV3Short: verdict(v3Lookups(v3Rows.slice(0, 30))),
      tokensLong: verdict(compareTokens(lqRows)),
      tokensShort: verdict(compareTokens(lqRows.slice(0, 30))),
    },
    families: {
      compoundV2Card: {
        ...drawn(v2Focus, ({ id }) => h(CompoundV2EventCard, { event: v2By.get(id) }), v2Ids, v2Wrap),
        open: null,
        again: null,
      },
      compoundV2Cells: drawn(
        v2Focus,
        function Card({ id }) {
          const e = v2By.get(id);
          useCompoundV2Sheet({ ctx: e.context.data, eventId: id, label: e.actionLabel });
          const { cells, ledgers } = useCTokenLedgerCells(id, e.timestamp);
          return ledgers.provider(h(EventCellGrid, { cells }));
        },
        v2Ids,
        v2Wrap,
      ),
      // Its opened card draws a sheet and no ledger.
      compoundV3: {
        ...drawn(v3Focus, V3Card, [...v3By.keys()], (el) =>
          h(CompoundFlowReplayContext.Provider, { value: v3Counted }, el),
        ),
        open: null,
        again: null,
      },
      ...Object.fromEntries(
        Object.entries(FAMILIES).map(([k, f]) => [k, k === "aaveFamily" ? closedOnly(f) : family(f)]),
      ),
    },
  }),
);
