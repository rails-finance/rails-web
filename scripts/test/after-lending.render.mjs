// Run by scripts/test/after-lending.test.mjs through tsx.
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
const { CTokenLedgerContext } = await import("@/components/shared/ctoken-event-ledger");
const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { UnseenDebtProvider } = await import("@/components/shared/unlisted-debt-context");
const { replayAfter } = await import("@/components/shared/replay-read-after");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");
const CT = await import("@/lib/shared/ctoken-flows");
const { moonwellFlowRows } = await import("@/lib/moonwell/flows");
const { useMoonwellSheet } = await import("@/components/protocol/moonwell/moonwell-event-sheet");
const D = await import("@/lib/dolomite/flows");
const { dolomiteUnlistedDebts } = await import("@/lib/dolomite/live-view");
const { useDolomiteSheet } = await import("@/components/protocol/dolomite/dolomite-event-sheet");
const V3 = await import("@/lib/compound/flows");
const { marketOf } = await import("@/lib/compound/asset-catalog");
const { compoundAfter } = await import("@/components/protocol/compound/read-after");
const { compoundEventSheet } = await import("@/components/protocol/compound/compound-event-sheet");
const { aaveV4After, aaveV4Sheet } = await import("@/components/protocol/aave-v4/aave-v4-event-sheet");
const { aaveV4WithoutOthersLists } = await import("@/lib/aave-v4/other-owner");
const { aaveV4UnlistedDebts } = await import("@/lib/aave-v4/unlisted-debt");
const { forkAfter } = await import("@/components/protocol/liquity-fork/read-after");

const fixture = (dir, name) => JSON.parse(readFileSync(`scripts/fixtures/${dir}/${name}.json`, "utf8"));
const out = { events: {}, off: [], none: {}, missing: {}, live: {}, worked: {}, cases: {} };
/** The events the test works out by hand, by their ids' first characters. */
const WORKED = {
  moonwell: ["0x1001f", "0x1002f"],
  dolomite: ["transfer:17fd88", "transfer:c12954"],
  "compound-v3": ["0xa01f", "0xa03f"],
  "aave-v4": ["0xc985a9", "0x363659"],
};

/** One event: the Chart's sides beside its sheet's totals. */
function compare(family, name, event, after, sheet) {
  out.events[family] = (out.events[family] ?? 0) + 1;
  const at = `${family} ${name} ${event.id}`;
  const n =
    name === "sample"
      ? (WORKED[family]?.findIndex((id) => event.id.replace(/^\w[\w-]*:(?=0x|transfer)/, "").startsWith(id)) ?? -1)
      : -1;
  if (n >= 0 && after.status === "ready")
    (out.worked[family] ??= [])[n] = [after.sides.collateral.usd, after.sides.debt.usd];
  if (!sheet) return void out.off.push(`${at}: no sheet`);
  const totals = sheet.sides.map((s) => s.total.cents ?? s.total.partial?.cents ?? null);
  if (after.status === "none") {
    out.none[family] = [...new Set([...(out.none[family] ?? []), after.why ?? after.unpriced.join()])];
    if (!totals.includes(null)) out.off.push(`${at}: ${after.why ?? after.unpriced}`);
    return;
  }
  const sides = [after.sides.collateral, after.sides.debt];
  if (sides.some((s, i) => s.usd !== totals[i])) out.off.push(`${at}: ${sides.map((s) => s.usd)} against ${totals}`);
  const sum = (s) => s.assets.reduce((a, x) => a + (x.usd ?? 0), 0);
  if (sides.some((s) => Math.abs(sum(s) - s.usd) > 0.02)) out.off.push(`${at}: its assets come to ${sides.map(sum)}`);
}

/** What a hook gives inside the page's providers. */
function under({ states, focus, debts = [] }, use) {
  let got;
  const Card = () => ((got = use()), null);
  renderToStaticMarkup(
    h(
      UnseenDebtProvider,
      { debts },
      h(FlowFocusContext.Provider, { value: focus }, h(CTokenLedgerContext.Provider, { value: { states } }, h(Card))),
    ),
  );
  return got;
}
const DEBT = [{ symbol: "DAI" }];

/** A family whose page replays the account's rows. */
function replayed(family, name, f, { states, focus, sheetOf }) {
  for (const event of f.timeline.events) {
    const sheet = under({ states, focus }, () => sheetOf(event));
    compare(family, name, event, replayAfter(event.id, states, focus, false), sheet);
  }
  const [event] = f.timeline.events;
  const total = under({ states, focus, debts: DEBT }, () => sheetOf(event)).sides[1].total;
  out.missing[family] ??= [replayAfter(event.id, states, focus, true), total];
}

for (const name of ["sample", "closed", "reopened", "shortfall", "unpriced"]) {
  const f = fixture("moonwell-position-page", name);
  const opts = {
    vocab: { brand: "Moonwell", receipt: "mToken" },
    now: Math.max(...f.timeline.events.map((e) => e.timestamp)) + 60,
    live: null,
    dailyPrices: f.prices.daily,
  };
  const rows = moonwellFlowRows(
    f.timeline.events,
    (m) => m,
    () => null,
  );
  const rp = CT.ctokenFlowReplay(rows, opts);
  const model = buildFlowModel(CT.ctokenFlowTimeline(rows, opts));
  replayed("moonwell", name, f, {
    states: CT.ctokenEventStates(rp),
    focus: { model, events: CT.ctokenFocusEvents(rp), read: "done" },
    sheetOf: (e) => useMoonwellSheet({ ctx: e.context.data, eventId: e.id, label: e.actionLabel, coords: {} }),
  });
}
for (const name of ["sample", "closed"]) {
  const f = fixture("dolomite-position-page", name);
  const { events } = f.timeline;
  const opts = { now: Math.max(...events.map((e) => e.timestamp)) + 60, live: null, dailyPrices: f.prices.daily };
  const rows = D.dolomiteFlowRows(events, f.owner);
  const rp = D.dolomiteFlowReplay(rows, opts);
  const model = buildFlowModel(D.dolomiteFlowTimeline(rows, opts));
  replayed("dolomite", name, f, {
    states: D.dolomiteEventStates(rp, opts),
    focus: { model, events: D.dolomiteFocusEvents(rp), read: "done" },
    sheetOf: (e) => useDolomiteSheet({ event: e, siblings: events.filter((x) => x.txHash === e.txHash), coords: {} }),
  });
  if (name === "sample") {
    const { chain } = f;
    const more = { ...chain.balances[1], marketId: 99, symbol: "DAI" };
    const read = (balances, block = chain.blockNumber) =>
      dolomiteUnlistedDebts({ borrows: [] }, { ...chain, balances, blockNumber: block }, events).map((d) => d.symbol);
    out.live.dolomite = [read(chain.balances), read([...chain.balances, more]), read([...chain.balances, more], 1)];
  }
}
for (const name of ["sample", "closed"]) {
  const f = fixture("compound-v3-position-page", name);
  const m = marketOf(f.market);
  const { events } = f.timeline;
  const at = V3.compoundFlowEvents(events, m.baseToken, m.baseDecimals, new Map(f.prices.atBlock));
  const rp = V3.compoundFlowReplay(at, {
    ...m,
    comet: m.label,
    now: Math.max(...events.map((e) => e.timestamp)) + 60,
    live: null,
    dailyPrices: f.prices.daily,
  });
  for (const e of events) {
    const input = { rp, eventId: e.id, ctx: e.context.data, coords: {}, label: e.actionLabel, move: null };
    const sheet = compoundEventSheet({ ...input, rates: null, absorb: null, unsettled: "" });
    compare("compound-v3", name, e, compoundAfter(e, rp, false), sheet);
  }
  // The row states the base balance after it, then does not.
  const bare = rp.replayed.map((r) => ({ ...r, ev: { ...r.ev, units: { ...r.ev.units, after: null } } }));
  out.missing["compound-v3"] ??= [rp, { ...rp, replayed: bare }].map((x) => {
    const after = compoundAfter(events[0], x, true);
    return after.why ?? after.status;
  });
}
const V4 = ["sample", "closed", "one-hub-repaid", "past-line", "two-hubs", "uncounted", "windowed", "acting"];
for (const name of V4) {
  const f = fixture("aave-v4-position-page", name);
  const events = aaveV4WithoutOthersLists(f.timeline.events, f.wallet);
  for (const e of events) {
    const ctx = e.context.data;
    const sheet = aaveV4Sheet({ ctx, coord: { blockNumber: e.blockNumber }, label: "", hf: { status: "loading" } });
    compare("aave-v4", name, e, aaveV4After(ctx, e.blockNumber, false), sheet);
  }
  const listed = aaveV4UnlistedDebts(events, f.chain ?? null);
  if (listed.length > 0) out.off.push(`aave-v4 ${name}: ${listed.map((d) => d.symbol)} not listed`);
  if (name === "sample") {
    const [e] = events;
    out.missing["aave-v4"] = [aaveV4After(e.context.data, e.blockNumber, true)];
    const usdc = f.chain.reserves.find((r) => r.debtBalanceRaw !== "0");
    const read = (r, block = f.chain.blockNumber) =>
      aaveV4UnlistedDebts(events, { ...f.chain, blockNumber: block, reserves: [r] }).map((d) => d.symbol);
    out.live["aave-v4"] = [
      read(usdc),
      read({ ...usdc, hub: "prime" }),
      read({ ...usdc, hub: undefined }),
      read({ ...usdc, hub: "prime" }, 1),
      read({ ...usdc, hub: "prime", debtBalanceRaw: "10" }),
    ];
  }
}
const FORKS = ["asymmetry-sample", "asymmetry-dormant", "ebisu-sample", "ebisu-closed"];
const { liquityForkSheet } = await import("@/components/protocol/liquity-fork/liquity-fork-sheet");
for (const name of FORKS) {
  const { events } = fixture("liquity-fork-trove-page", name);
  for (const e of events) {
    const after = forkAfter(e, "USD");
    const ctx = e.context.data;
    out.events.forks = (out.events.forks ?? 0) + 1;
    const coll = ctx.collAfter * (ctx.priceAtBlock?.usd ?? 0);
    if (name.endsWith("-sample") && e === events[0])
      out.worked[name] = [after.sides.collateral.usd, after.sides.debt.usd];
    if (after.status !== "ready") out.off.push(`${name} ${e.id}: ${after.why}`);
    else if (
      Math.abs(after.sides.debt.usd - ctx.debtAfter) > 0.006 ||
      Math.abs(after.sides.collateral.usd - coll) > coll * 1e-3 + 0.01
    )
      out.off.push(`${name} ${e.id}: ${after.sides.collateral.usd} ${after.sides.debt.usd}`);
  }
  const [e] = events;
  const as = (data) => forkAfter({ ...e, context: { ...e.context, data: { ...e.context.data, ...data } } }, "USD");
  if (name === "ebisu-sample")
    out.none.forks = [as({ priceAtBlock: undefined }), as({ eventType: "setBatchManagerAnnualInterestRate" })];
}

// Accounts written out here: 2 WETH at $3,000, 5 MORPHO with no price, 1,500 USDC owed.
const held = (symbol, amount, price, before = amount) => ({
  symbol,
  amount,
  before,
  price,
  ...(price == null ? { noPrice: "none" } : { block: 1 }),
});
const account = (collateral, debt, moved = []) => {
  const events = [{ id: "e", tx: "0x1", legs: [] }];
  const model = { buckets: [] };
  const state = {
    balances: { collateral, debt },
    moved: { collateral: moved.includes("collateral"), debt: moved.includes("debt") },
  };
  const got = replayAfter("e", new Map([["e", state]]), { model, events }, false);
  return got.status === "none"
    ? (got.why ?? got.unpriced)
    : [
        got.sides.collateral.usd,
        got.sides.debt.usd,
        got.sides.collateral.without ?? null,
        got.sides.collateral.prov.summary,
      ];
};
const WETH = held("WETH", 2, 3000);
const USDC = held("USDC", 1500, 1);
out.cases = {
  priced: account([WETH], [USDC]),
  unpriced: account([WETH, held("MORPHO", 5, null)], [USDC]),
  dust: account([WETH, held("MORPHO", 0.000001, null)], [USDC]),
  movedUnpriced: account([WETH, held("MORPHO", 5, null, 1)], [USDC], ["collateral"]),
  noneOfItPriced: account([held("MORPHO", 5, null)], [USDC]),
  debtUnpriced: account([WETH], [USDC, held("MORPHO", 0.000001, null)]),
  toggle: aaveV4After({ eventType: "collateral_toggle", allSupplies: [], allDebts: [] }, 1, false).why,
};
console.log(JSON.stringify(out));
