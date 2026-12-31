// Run by scripts/test/group-sums.test.mjs through tsx: every family's saved
// histories (scripts/verify/fixtures), five transactions at a time, as a
// group's opened card sums them, as the group's header does and as the
// members' rows state them. Prints JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const require = createRequire(import.meta.url);
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
// The rows' builders sit beside the server's reads, which none of this makes.
const guard = require.resolve("server-only");
require.cache[guard] = Object.assign(new Module(guard), { filename: guard, loaded: true, exports: {} });
const h = React.createElement;
/** Every event with its transaction's hash, which some saved rows hold in the id alone. */
const hashed = (events) =>
  events.map((e) => ({ ...e, txHash: (e.txHash ?? `0x${/[0-9a-f]{64}/i.exec(e.id)[0]}`).toLowerCase() }));
/** A sheet's names, and every sentence of its tips and receipts. */
function words(sheet) {
  const said = [];
  const walk = (x) => {
    if (typeof x === "string") said.push(x);
    else if (x && typeof x === "object" && !React.isValidElement(x)) Object.values(x).forEach(walk);
  };
  sheet.sides.forEach(walk);
  sheet.panels.forEach(walk);
  return {
    sides: sheet.sides.map((s) => [s.before?.label ?? null, s.after ?? null, s.untouched ?? null]),
    levels: sheet.levelsOf ?? null,
    event: said.filter((t) => /this (event|transaction)/i.test(t)),
    block: said.filter((t) => /this block/i.test(t)),
  };
}
const saved = (name) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}.json`, import.meta.url), "utf8"));

const { mergeGroupSheet, mergeLaneSheet } = await import("@/components/shared/group-sheet");
const { TimelineRunCard } = await import("@/components/shared/timeline-run-card");
const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { CTokenLedgerContext } = await import("@/components/shared/ctoken-event-ledger");
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { decimalSumText } = await import("@/lib/utils/format");
const { sheetMarkdown } = await import("@/lib/shared/sheet-markdown");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");
const { rehydrateChainTimelineWire } = await import("@/lib/shared/timeline-wire");

/** The keys of the rows that accrue between events. */
const ACCRUED = /^(interest|yield)$/;
const prov = { kind: "chain", summary: "A saved figure." };
const num = (v) => Number(v ?? 0) || 0;
const data = (e) => e.context.data;

/** What `use` gives, read under a page's providers. */
const read = (use, wrap = (x) => x) => {
  let got;
  const Probe = () => {
    got = use();
    return null;
  };
  renderToStaticMarkup(h(PageFixtureProvider, { value: { name: "group-sums" } }, wrap(h(Probe))));
  return got;
};

/** The sums the family's client-side group heads its card with, where the
 *  events make one. */
const cardOf = (node) => {
  if (node == null || typeof node !== "object") return null;
  if (Array.isArray(node)) return node.map(cardOf).find(Boolean) ?? null;
  return node.type === TimelineRunCard ? node : cardOf(node.props?.children);
};
const headerOf = (specs, events) => {
  const spec = specs?.find((s) => events.every((e) => s.match(e)));
  const card = spec && cardOf(spec.render(events, { isLast: true, children: [] }));
  return (
    card?.props.aggregates?.map((a) => ({
      symbol: a.symbol,
      value: a.value,
      receipt: a.digits == null ? null : decimalSumText({ digits: a.digits, approx: a.approx }),
    })) ?? null
  );
};

const chunks = (events) => {
  const txs = [...Map.groupBy(hashed(events), (e) => e.txHash).values()];
  const out = [];
  for (let i = 0; i < txs.length; i += 5) out.push(txs.slice(i, i + 5).flat());
  return out;
};
/** Runs of like events, as the page groups them. */
const runsOf = (events, like) => {
  const out = [[]];
  for (const e of events) like(e) ? out.at(-1).push(e) : out.push([]);
  return out.filter((r) => r.length > 1).flatMap(chunks);
};

/** The dollar figures a sheet draws: how many open on a sentence, and what
 *  the receipts with none are of. "$0" for nothing held gives that reason. */
const dollarsOf = (sheets) => {
  const seen = new Set();
  const out = { said: 0, without: [], tiny: 0, misread: [], uncopied: [] };
  const walk = (x) => {
    if (!x || typeof x !== "object" || React.isValidElement(x) || seen.has(x)) return;
    seen.add(x);
    // A figure under a cent, by the amount before it was rounded.
    if (typeof x.exact === "number" && /^[−+]?(< )?\$\d/.test(x.text)) {
      const small = x.exact !== 0 && Math.abs(x.exact) < 0.01;
      if (small) out.tiny++;
      if (
        small
          ? x.text !== `${x.exact < 0 ? "−" : ""}< $0.01`
          : x.text.includes("<") || (x.exact !== 0 && !/[1-9]/.test(x.text))
      )
        out.misread.push([x.exact, x.text]);
    }
    if (/^[−+]?(< )?\$\d/.test(x.text) && x.info && !/Nothing held\.$/.test(x.info.summary)) {
      if (x.info.words?.says) out.said++;
      else out.without.push(x.info.summary.slice(0, 90));
    }
    Object.values(x).forEach(walk);
  };
  sheets.forEach(walk);
  // The copy of a sheet prints each side's dollars as the sheet does.
  for (const s of sheets.filter((x) => x?.sides)) {
    const copy = sheetMarkdown(s).join("\n");
    for (const f of s.sides.flatMap((side) => [...side.rows.map((r) => r.usd), side.total]))
      if (f?.text && typeof f.text === "string" && !copy.includes(f.text)) out.uncopied.push(f.text);
  }
  return out;
};

/** What each member's own log says it moved, and how many moved an asset beside
 *  another member of the same kind in one transaction (or one block). */
const loggedIn = (evs, logOf, sharedBy = (e) => e.txHash) => {
  const logged = evs.flatMap((e) => {
    const log = logOf(e);
    return log ? [{ kind: `${sharedBy(e)} ${data(e).eventType}`, ...log }] : [];
  });
  const alike = Map.groupBy(logged, (m) => `${m.kind} ${m.side} ${m.symbol}`);
  return {
    logged: logged.map(({ side, symbol, amount }) => ({ side, symbol, amount })),
    paired: [...alike.values()].filter((ms) => ms.length > 1).length,
  };
};

/** One group: the card's lines, the header's and the members' own moves. */
const group = (events, { cardFor, movesOf, logOf, sharedBy, specs, header, lanes }) => {
  const members = events.map((event, i) => ({
    event,
    card: { id: event.id, timestamp: event.timestamp, number: i + 1, ...cardFor(event) },
  }));
  const kept = members.filter(({ card }) => card.sheet || card.lanes);
  if (kept.length < 2) return null;
  const cards = kept.map((m) => m.card);
  const sheet = lanes ? mergeLaneSheet(cards, "Group") : mergeGroupSheet(cards, "Group");
  const evs = kept.map((m) => m.event);
  return {
    dollars: dollarsOf([...cards.map((c) => c.sheet), sheet]),
    txs: new Set(evs.map((e) => e.txHash)).size,
    blocks: new Set(evs.map((e) => e.blockNumber)).size,
    // What accrued between the members, as each states it: the first member of
    // a transaction or block speaks for it.
    accrued: lanes
      ? []
      : cards
          .filter((c, at) => cards.findIndex((x) => (x.sheet.tx ?? x.id) === (c.sheet.tx ?? c.id)) === at)
          .flatMap((c) =>
            c.sheet.sides.flatMap((s) =>
              s.carry
                .filter((r) => ACCRUED.test(r.key))
                .flatMap((r) => (r.amount ? [r] : (r.sub ?? [])))
                .map(({ amount }) => ({
                  side: s.side,
                  symbol: amount.symbol,
                  text: amount.text,
                  value: amount.value ?? null,
                })),
            ),
          ),
    summed: lanes
      ? []
      : (sheet?.sides ?? []).flatMap((s) =>
          s.rows
            .filter((r) => r.amount && ACCRUED.test(r.key.replace("group-", "")))
            .map((r) => ({
              side: s.side,
              symbol: r.amount.symbol,
              text: r.amount.text,
              value: r.amount.value ?? null,
            })),
        ),
    // A side in one asset: what it held, its rows and what it holds after.
    walk: lanes
      ? []
      : (sheet?.sides ?? []).flatMap((s) => {
          const texts = [s.before?.amount, ...s.rows.map((r) => r.amount), s.totalAmount].filter(Boolean);
          const whole = s.before?.amount && s.totalAmount && s.rows.every((r) => r.amount || r.key === "group-market");
          if (!whole || new Set(texts.map((a) => a.symbol)).size !== 1) return [];
          return [texts.map((a) => a.text)];
        }),
    card:
      sheet &&
      sheet.sides.flatMap((s) =>
        s.rows
          .filter(
            (r) => r.amount && !/^group-(interest|market|moved|bad-debt|debt-added|yield)$|^interest-/.test(r.key),
          )
          .map((r) => ({
            side: s.side,
            symbol: r.amount.symbol,
            text: r.amount.text,
            label: r.label,
            value: r.amount.value ?? null,
          })),
      ),
    moves: movesOf(evs).filter((m) => m.amount !== 0),
    ...(logOf ? loggedIn(evs, logOf, sharedBy) : {}),
    header: header ? header(evs) : headerOf(specs, evs),
  };
};
const groups = (runs, how) => runs.map((r) => group(r, how)).filter(Boolean);
const out = {};
const fxCards = [];
const fxBetween = {};
const fxExport = [];
/** Cards of made-up or picked events, by what they show. */
const made = {};
const add = (family, list) => {
  for (const { dollars } of list) priced(family, dollars);
  out[family] = [...(out[family] ?? []), ...list];
};

/** Each family's dollar figures, over its cards and its groups. */
const dollars = (made.dollars = {});
const priced = (family, { said, without, tiny, misread, uncopied }) => {
  const d = (dollars[family] ??= { said: 0, without: [], tiny: 0, misread: [], uncopied: [] });
  d.said += said;
  d.tiny += tiny;
  d.misread.push(...misread);
  d.uncopied.push(...uncopied);
  d.without = [...new Set([...d.without, ...without])];
};

/** What each card's Collateral total leaves out, and the rows the side lists. */
const leftOut = (made.leftOut = {});
const listOut = (family, sheet) => {
  if (sheet) priced(family, dollarsOf([sheet]));
  const s = sheet?.sides.find((x) => x.side === "collateral");
  if (!s) return;
  (leftOut[family] ??= []).push({
    out: s.total.partial?.out.map((x) => x.symbol) ?? [],
    rows: (s.assets ?? []).map((x) => [x.label, x.amount.symbol, /[1-9]/.test(x.amount.text), x.usd.text]),
  });
};
/** The states with two more collateral assets the events left alone, one
 *  with no price; the assets and debts of a fixture that saved none are at $1. */
const unpricedStates = (states) => ({
  ...states,
  get: (id) => {
    const st = states.get(id);
    if (!st) return st;
    const still = (symbol, price) => ({ symbol, amount: 5, before: 5, price, ...(price ? {} : { noPrice: "none" }) });
    const collateral = st.balances.collateral.map((b) => ({ ...b, price: b.price ?? 1 }));
    collateral.push(still("DAI2", 1), still("FEI", null));
    const debt = st.balances.debt.map((b) => ({ ...b, price: b.price ?? 1 }));
    return { ...st, balances: { collateral, debt } };
  },
});

// ── Maple ──
{
  const { buildMapleTimeline } = await import("@/lib/sources/api/maple-timeline");
  const { mapleSheet } = await import("@/components/protocol/maple/maple-sheet");
  const { MAPLE_QUEUE_FILL_RUNS } = await import("@/lib/maple/timeline-runs");
  const claimOf = (c) => {
    const d = num(c.valueAfter) - num(c.valueBefore);
    return c.valueAfter == null
      ? undefined
      : { change: `${d < 0 ? "−" : "+"}${Math.abs(d).toFixed(6)}`, changeExact: String(d), changeProv: prov };
  };
  const how = {
    cardFor: (e) => ({ sheet: mapleSheet({ ctx: data(e), coords: {}, claim: claimOf(data(e)) }) }),
    movesOf: (evs) =>
      evs.flatMap((e) => {
        const c = data(e);
        const at = { side: "collateral" };
        const transfer = c.eventType.startsWith("transfer");
        const assets = transfer ? num(c.valueAfter) - num(c.valueBefore) : num(c.assetsDelta);
        const shares = c.eventType === "request_fill" ? -Math.abs(num(c.requestShares)) : num(c.sharesDelta);
        return [
          { ...at, symbol: c.assetSymbol, amount: assets },
          { ...at, symbol: c.poolSymbol, amount: shares },
        ];
      }),
    specs: MAPLE_QUEUE_FILL_RUNS,
  };
  const queue = (e) => ["request", "request_decrease", "request_cancel"].includes(data(e).eventType);
  for (const f of saved("maple-flows").fixtures) {
    const events = buildMapleTimeline(f.rows, f.wallet)
      .events.slice()
      .sort((a, b) => a.blockNumber - b.blockNumber);
    // The server groups deposits, withdrawals and transfers; and queue fills.
    add(
      "maple",
      groups(
        runsOf(events, (e) => !queue(e) && data(e).eventType !== "request_fill"),
        how,
      ),
    );
    add(
      "maple",
      groups(
        runsOf(events, (e) => data(e).eventType === "request_fill"),
        how,
      ),
    );
  }
}

// ── MakerDAO ──
{
  const { useMakerSheet } = await import("@/components/protocol/makerdao/makerdao-sheet");
  const { MakerVaultHistoryProvider } = await import("@/lib/makerdao/vault-history");
  const { MAKERDAO_LIQUIDATION_RUNS } = await import("@/lib/makerdao/timeline-runs");
  const { ilkDebtSymbol } = await import("@/lib/makerdao/asset-catalog");
  const none = new Map();
  const history = (events) => ({
    ...Object.fromEntries(
      ["auctions", "leftover", "debtSplit", "previousAt", "ownership", "txRows", "txContext", "matSteps"].map((k) => [
        k,
        none,
      ]),
    ),
    owners: [],
    owner: null,
    ilkAt: new Map(events.map((e) => [e.blockNumber, { block: e.blockNumber, priceUsd: 200, mat: 1.5, dustDai: 100 }])),
  });
  for (const f of saved("makerdao-flows").fixtures) {
    const events = hashed(f.events);
    const value = history(events);
    const how = {
      cardFor: (e) => ({
        sheet: read(
          () => useMakerSheet(data(e), { txHash: e.txHash, blockNumber: e.blockNumber }),
          (x) => h(MakerVaultHistoryProvider, { value }, x),
        ),
      }),
      movesOf: (evs) =>
        evs.flatMap((e) => [
          { side: "collateral", symbol: data(e).collateralSymbol, amount: num(data(e).dink) },
          { side: "debt", symbol: ilkDebtSymbol(data(e).ilk), amount: num(data(e).debtChange) },
        ]),
      specs: MAKERDAO_LIQUIDATION_RUNS,
    };
    add("makerdao", groups(chunks(events), how));
  }
}

// ── Compound V3 ──
{
  const V3 = await import("@/lib/compound/flows");
  const { compoundEventSheet } = await import("@/components/protocol/compound/compound-event-sheet");
  const { marketOf } = await import("@/lib/compound/asset-catalog");
  for (const f of saved("compound-v3-flows").fixtures.filter((x) => !x.deployment)) {
    const { events } = rehydrateChainTimelineWire({ events: f.events, ...(f.wire ? { wire: f.wire } : {}) });
    const m = marketOf(f.market);
    /** The replay, with no price for `without`. */
    const replay = (without) => {
      const priced = (p) => Object.fromEntries(Object.entries(p).filter(([token]) => token !== without));
      const prices = new Map(Object.entries(f.prices).map(([b, p]) => [Number(b), priced(p)]));
      return V3.compoundFlowReplay(V3.compoundFlowEvents(events, m.baseToken, m.baseDecimals, prices), {
        baseToken: m.baseToken,
        baseSymbol: m.baseSymbol,
        baseDecimals: m.baseDecimals,
        now: 1_800_000_000,
        live: null,
      });
    };
    const rp = replay();
    const rowOf = new Map(events.map((e) => [e.id, { ...e, baseAfter: data(e).baseAfter }]));
    const before = new Map(rp.replayed.slice(1).map((r, i) => [r.ev.id, rowOf.get(rp.replayed[i].ev.id)]));
    const sheetIn = (rp) => (e) =>
      compoundEventSheet({
        rp,
        eventId: e.id,
        ctx: data(e),
        coords: {},
        label: data(e).eventType,
        previous: before.get(e.id),
        move: { info: prov, delta: data(e).assetsDelta },
        rates: null,
        absorb: null,
        unsettled: "",
      });
    const posted = [...new Set(Object.values(f.prices).flatMap(Object.keys))].filter((x) => x !== m.baseToken);
    for (const st of [rp, ...posted.map(replay)]) for (const e of events) listOut("compoundV3", sheetIn(st)(e));
    const how = {
      cardFor: (e) => ({ sheet: sheetIn(rp)(e) }),
      // The base is lent above zero and owed below it.
      movesOf: (evs) =>
        evs.flatMap((e) => {
          const c = data(e);
          const d = num(c.assetsDelta);
          if (!c.isBase) return [{ side: "collateral", symbol: c.assetSymbol, amount: d }];
          const after = num(c.baseAfter);
          const lent = Math.max(0, after) - Math.max(0, after - d);
          return [
            { side: "collateral", symbol: c.assetSymbol, amount: lent },
            { side: "debt", symbol: c.assetSymbol, amount: lent - d },
          ];
        }),
    };
    add("compoundV3", groups(chunks(events.filter((e) => !data(e).eventType.startsWith("absorb"))), how));
  }
}

// ── Compound V2 and Moonwell ──
const C = await import("@/lib/shared/ctoken-flows");
const ctoken = async (family, fixtures, rowsOf, useSheet, brand, built = false) => {
  for (const f of fixtures) {
    const rows = rowsOf(f);
    const opts = { vocab: { brand, receipt: "cToken" }, now: f.events.at(-1).timestamp + 60, live: null };
    const rp = C.ctokenFlowReplay(rows, opts);
    const value = {
      model: buildFlowModel(C.ctokenFlowTimeline(rows, opts)),
      events: C.ctokenFocusEvents(rp),
      read: "done",
    };
    const states = C.ctokenEventStates(rp);
    const sheetIn = (states) => (e) =>
      read(
        () => useSheet({ ctx: data(e), eventId: e.id, label: e.actionLabel ?? data(e).eventType, coords: {} }),
        (x) =>
          h(FlowFocusContext.Provider, { value }, h(CTokenLedgerContext.Provider, { value: { states, brand } }, x)),
      );
    if (!built)
      for (const st of [states, unpricedStates(states)]) for (const e of f.events) listOut(family, sheetIn(st)(e));
    const how = {
      cardFor: (e) => ({ sheet: sheetIn(states)(e) }),
      movesOf: (evs) =>
        evs.map((e) => {
          const c = data(e);
          const debt = c.debtAfter != null && c.supplyAfter == null;
          return {
            side: debt ? "debt" : "collateral",
            symbol: c.marketSymbol,
            amount: debt ? num(c.debtAfter) - num(c.debtBefore) : num(c.supplyAfter) - num(c.supplyBefore),
          };
        }),
      // The log's amount; a seizure's or a transfer's is in cTokens, at the rate its balance is worked out at.
      logOf: (e) => {
        const c = data(e);
        // Moonwell's liquidation restates the repayment logged beside it, with no balances of its own.
        if (c.eventType === "liquidation" && c.debtAfter == null) return null;
        const debt = c.debtAfter != null && c.supplyAfter == null;
        const at = { side: debt ? "debt" : "collateral", symbol: c.marketSymbol };
        const out = /redeem|repay|liquidation|out/.test(c.eventType) ? -1 : 1;
        if (c.assetsDelta != null) return { ...at, amount: out * Math.abs(num(c.assetsDelta)) };
        const [d, after, before] = ["Delta", "After", "Before"].map((k) => num(c[`cTokens${k}`] ?? c[`mTokens${k}`]));
        const rate = after > 0 ? num(c.supplyAfter) / after : num(c.supplyBefore) / before;
        return { ...at, amount: d * rate };
      },
    };
    add(family, groups(chunks(f.events), how));
  }
};
{
  const { compoundV2FlowRows, compoundV2RowPrices } = await import("@/lib/compound-v2/flows");
  const { useCompoundV2Sheet } = await import("@/components/protocol/compound-v2/compound-v2-event-sheet");
  const rowsOf = (f) =>
    compoundV2FlowRows(f.events, new Map([...compoundV2RowPrices(f.events), ...Object.entries(f.prices)]));
  const { fixtures } = saved("compound-v2-flows");
  await ctoken("compoundV2", fixtures, rowsOf, useCompoundV2Sheet, "Compound");
  // No saved transaction holds two events of one kind in a market: each supply,
  // withdrawal, borrow and repayment as two, the balance between them a third of the way.
  const twice = (e) => {
    const c = data(e);
    if (!["mint", "redeem", "borrow", "repay"].includes(c.eventType)) return [e];
    const part = (i) => {
      const cut = { ...c };
      for (const k of ["supply", "debt", "cTokens"]) {
        if (c[`${k}After`] == null) continue;
        const [a, b] = [num(c[`${k}Before`]), num(c[`${k}After`])];
        const mid = (a + (b - a) / 3).toFixed(12);
        cut[`${k}${i ? "Before" : "After"}`] = mid;
      }
      cut.assetsDelta = ((num(c.assetsDelta) * (i ? 2 : 1)) / 3).toFixed(12);
      if (c.cTokensDelta != null) cut.cTokensDelta = ((num(c.cTokensDelta) * (i ? 2 : 1)) / 3).toFixed(12);
      return { ...e, id: `${e.id}${i ? "-2" : ""}`, context: { ...e.context, data: cut } };
    };
    return [part(0), part(1)];
  };
  await ctoken(
    "compoundV2InTwo",
    fixtures.map((f) => ({ ...f, events: f.events.flatMap(twice) })),
    rowsOf,
    useCompoundV2Sheet,
    "Compound",
    true,
  );
}

{
  const { moonwellFlowRows } = await import("@/lib/moonwell/flows");
  const { useMoonwellSheet } = await import("@/components/protocol/moonwell/moonwell-event-sheet");
  const { MOONWELL_MARKET_BY_KEY } = await import("@/lib/moonwell/asset-catalog");
  await ctoken(
    "moonwell",
    saved("moonwell-flows").fixtures,
    (f) =>
      moonwellFlowRows(
        f.events,
        (m) => MOONWELL_MARKET_BY_KEY[m]?.mtoken ?? m.toLowerCase(),
        () => null,
      ),
    useMoonwellSheet,
    "Moonwell",
  );
}

// ── Dolomite ──
{
  const D = await import("@/lib/dolomite/flows");
  const { fromTimelineWire } = await import("@/lib/shared/timeline-wire");
  const { useDolomiteSheet } = await import("@/components/protocol/dolomite/dolomite-event-sheet");
  const j = saved("dolomite-flows");
  for (const f of j.fixtures) {
    const events = hashed(fromTimelineWire(f.timeline).events);
    const rows = D.dolomiteFlowRows(events, f.owner);
    const opts = { now: j.capturedAt, live: null };
    const rp = D.dolomiteFlowReplay(rows, opts);
    const value = {
      model: buildFlowModel(D.dolomiteFlowTimeline(rows, opts)),
      events: D.dolomiteFocusEvents(rp),
      read: "done",
    };
    const states = D.dolomiteEventStates(rp, opts);
    const sheetIn = (states) => (event) =>
      read(
        () => useDolomiteSheet({ event, siblings: events.filter((e) => e.txHash === event.txHash), coords: {} }),
        (x) =>
          h(
            FlowFocusContext.Provider,
            { value },
            h(CTokenLedgerContext.Provider, { value: { states, brand: "Dolomite" } }, x),
          ),
      );
    for (const st of [states, unpricedStates(states)]) for (const e of events) listOut("dolomite", sheetIn(st)(e));
    const how = {
      cardFor: (event) => ({ sheet: sheetIn(states)(event) }),
      // A market is lent above zero and owed below it.
      movesOf: (evs) =>
        evs.flatMap((e) => {
          const c = data(e);
          const [before, after] = [num(c.balanceBefore), num(c.balanceAfter)];
          return [
            { side: "collateral", symbol: c.marketSymbol, amount: Math.max(0, after) - Math.max(0, before) },
            { side: "debt", symbol: c.marketSymbol, amount: Math.max(0, -after) - Math.max(0, -before) },
          ];
        }),
      logOf: (e) => ({ side: "net", symbol: data(e).marketSymbol, amount: num(data(e).weiDelta) }),
    };
    add("dolomite", groups(chunks(events), how));
  }
}

// ── LlamaLend ──
{
  const { llamalendSheet } = await import("@/components/protocol/llamalend/llamalend-sheet");
  const { llamalendEventFigures } = await import("@/lib/llamalend/event-figures");
  const { LLAMALEND_LIQUIDATION_RUNS } = await import("@/lib/llamalend/timeline-runs");
  // The event's amounts come from its log; the loan around it is not saved.
  const none = { hasLoan: false, priceOracleRaw: null, basePriceRaw: null };
  const how = {
    cardFor: (e) => {
      const state = {
        controller: "",
        user: "",
        before: { ...none, block: e.blockNumber - 1 },
        after: { ...none, block: e.blockNumber },
      };
      return {
        sheet: llamalendSheet({
          ctx: data(e),
          state,
          f: llamalendEventFigures(data(e), state),
          coords: { txHash: e.txHash, blockNumber: e.blockNumber },
          loanDiscount: null,
        }),
      };
    },
    movesOf: (evs) =>
      evs.flatMap((e) => [
        { side: "collateral", symbol: data(e).collateralSymbol, amount: -Math.abs(num(data(e).collateralDelta)) },
        { side: "collateral", symbol: data(e).borrowedSymbol, amount: -Math.abs(num(data(e).convertedTaken)) },
        { side: "debt", symbol: data(e).borrowedSymbol, amount: -Math.abs(num(data(e).debtDelta)) },
      ]),
    specs: LLAMALEND_LIQUIDATION_RUNS,
  };
  for (const f of saved("llamalend-flows").fixtures)
    add("llamalend", groups(chunks(f.events.filter((e) => data(e).eventType === "liquidation")), how));
}

// ── Fluid ──
{
  const { fluidSheet, previousRows } = await import("@/components/protocol/fluid/fluid-sheet");
  const { FLUID_LIQUIDATION_RUNS } = await import("@/lib/fluid/timeline-runs");
  const howOf = (events) => ({
    cardFor: (e) => ({
      sheet: fluidSheet({
        ctx: data(e),
        coords: { txHash: e.txHash, blockNumber: e.blockNumber },
        opening: false,
        facts: { terms: null, previous: previousRows(events), addresses: {} },
        eventId: e.id,
        addresses: {},
      }),
    }),
    movesOf: (evs) =>
      evs.flatMap((e) => [
        { side: "collateral", symbol: data(e).supplySymbol, amount: -Math.abs(num(data(e).colDelta)) },
        { side: "debt", symbol: data(e).borrowSymbol, amount: -Math.abs(num(data(e).debtDelta)) },
      ]),
    specs: FLUID_LIQUIDATION_RUNS,
  });
  for (const f of saved("fluid-flows").fixtures)
    add(
      "fluid",
      groups(
        runsOf(f.events, (e) => ["liquidated", "absorbed"].includes(data(e).eventType)),
        howOf(f.events),
      ),
    );
}

// ── f(x) ──
{
  const { buildFxTimeline } = await import("@/lib/sources/api/fx-timeline");
  const { useFxSheet } = await import("@/components/protocol/fx/fx-sheet");
  const { FxFixtureReadsProvider } = await import("@/lib/fx/fixture-reads");
  const { fxBlocksChange } = await import("@/lib/fx/socialized-reads");
  const { FX_POOLS } = await import("@/lib/fx/asset-catalog");
  const { fxBadDebtBlocks, fxEventsBefore } = await import("@/lib/fx/event-before");
  const { fxFlowRows, replayFx } = await import("@/lib/fx/flows");
  const { fxPositionToMarkdown } = await import("@/lib/fx/position-to-markdown");
  const { viewFromSummary } = await import("@/components/protocol/fx/fx-position-card");
  const { useFxOpened } = await import("@/components/protocol/fx/fx-cells");
  const drawn = (rows) => rows.map((r) => [r.key, r.label, r.amount?.text ?? null, r.usd?.text ?? null]);
  for (const f of saved("fx-flows").fixtures) {
    const built = buildFxTimeline(f.resp);
    const events = built.events.slice().sort((a, b) => a.blockNumber - b.blockNumber);
    const sym = (e) => FX_POOLS[data(e).pool].normalizedSymbol;
    // As the position page hands it down.
    const replay = replayFx(fxFlowRows(events), f.reads, {
      normalizes: sym(events[0]) !== FX_POOLS[data(events[0]).pool].tokenSymbol,
    });
    const booked = fxBadDebtBlocks(replay.ok ? replay.replayed : null);
    const sheetOf = (e, before) =>
      read(
        () =>
          useFxSheet({
            ctx: data(e),
            txHash: e.txHash,
            blockNumber: e.blockNumber,
            normalizedSymbol: sym(e),
            active: true,
            before: before.get(e.id),
          }),
        (x) => h(FxFixtureReadsProvider, { value: { reads: f.reads } }, x),
      );
    const before = fxEventsBefore(events, f.reads, booked);
    // Every card's lines from the event before to just before it.
    for (const e of events)
      for (const s of sheetOf(e, before)?.sides ?? [])
        if (s.carry.length > 0)
          fxCards.push({
            position: f.id,
            block: e.blockNumber,
            side: s.side,
            carry: drawn(s.carry),
            before: s.before?.amount.text ?? "0",
          });
    // The copied Markdown's "Moved since previous" beside the card's line, and
    // the plain cells a card draws where its own read missed.
    // It lists the latest rows, each at its number.
    const exported = (map, events_ = events) => {
      const text = fxPositionToMarkdown({
        view: viewFromSummary(built.position),
        events: events_,
        reads: f.reads,
        before: map,
        generatedAt: new Date(0),
      });
      const rows = text.split("\n").filter((l) => /^\| \d+ \|/.test(l));
      const at = new Map(rows.map((l) => [Number(/\d+/.exec(l)[0]), l.split(" | ")[7].trim()]));
      return events_.map((_, i) => at.get(i + 1) ?? null);
    };
    const cellsOf = (e, map) => {
      const opened = read(
        () =>
          useFxOpened({
            ctx: data(e),
            txHash: e.txHash,
            blockNumber: e.blockNumber,
            normalizedSymbol: sym(e),
            before: map.get(e.id),
          }),
        (x) => h(FxFixtureReadsProvider, { value: { reads: {} } }, x),
      );
      const debt = Array.isArray(opened.cells) && opened.cells.find((c) => c.label === "Debt");
      return debt
        ? (debt.sub ?? []).map((s) =>
            renderToStaticMarkup(h("i", null, s.content))
              .replace(/<[^>]+>/g, "")
              .replace("&#x27;", "'"),
          )
        : null;
    };
    const column = exported(before);
    const drawnBlocks = new Set();
    events.forEach((e, i) => {
      if (data(e).eventType === "transfer") return;
      const move = sheetOf(e, before)
        ?.sides.find((s) => s.side === "debt")
        ?.carry.find((r) => !["last", "market"].includes(r.key));
      fxExport.push({
        position: f.id,
        block: e.blockNumber,
        first: !drawnBlocks.has(e.blockNumber),
        card: move ? { text: move.amount.text, label: move.label } : null,
        exported: column[i],
        cells: cellsOf(e, before),
      });
      drawnBlocks.add(e.blockNumber);
    });
    if (String(f.id) === "249") {
      const e = events.find((x) => x.blockNumber === 21763553);
      const without = { ...f.reads };
      delete without["21763346"];
      const lines = (b) => sheetOf(e, b)?.sides.map((s) => drawn(s.carry)) ?? null;
      fxBetween.read = lines(before);
      fxBetween.unnamed = lines(fxEventsBefore(events, f.reads, new Set()));
      fxBetween.unread = lines(fxEventsBefore(events, without, booked));
      fxBetween.reading = lines(fxEventsBefore(events, null, booked));
      fxBetween.cut = lines(fxEventsBefore(events, f.reads, booked, 21763400));
      fxBetween.names = [...booked];
      const unread = fxEventsBefore(events, null, booked);
      fxBetween.exportUnread = events.map((x, i) => [data(x).eventType, exported(unread)[i]]);
      fxBetween.exportNone = exported(undefined);
      // The row that opens the loan with a second one in its block, after an
      // event whose balances are held.
      const [open, next] = events.filter((x) => data(x).eventType === "operate");
      const pair = [open, { ...next, blockNumber: open.blockNumber }];
      const held = { ...before.get(events.at(-1).id), badDebt: false, debtExact: "1", debt: 1, debtNow: "3" };
      fxBetween.exportOpened = exported(new Map(pair.map((x) => [x.id, held])), pair);
      // A position the pool never moved: nothing is read at its blocks, so
      // none is waited for, also after a row that states no balance.
      const alone = events.filter((x) => data(x).eventType === "operate").slice(0, 3);
      const bare = [
        alone[0],
        {
          ...alone[1],
          context: { ...alone[1].context, data: { ...data(alone[1]), collAfter: undefined, debtAfter: undefined } },
        },
        alone[2],
      ];
      const still = fxEventsBefore(bare, null, new Set());
      fxBetween.alone = bare.map(
        (x) => sheetOf(x, still)?.sides.map((s) => drawn(s.carry).map((r) => r.slice(0, 3))) ?? null,
      );
      const reopened = { ...e, context: { ...e.context, data: { ...data(alone[2]), isOpen: true } } };
      const waits = new Map([[reopened.id, "reading"]]);
      fxBetween.reopened = sheetOf(reopened, waits)?.sides.map((s) => s.carry.length) ?? null;
      const cut = fxEventsBefore(events, null, booked, events.at(-1).blockNumber + 1);
      fxBetween.cellsUnread = events.map((x) => cellsOf(x, cut)).filter((x) => x?.length);
    }
    const how = {
      cardFor: (e) => ({ sheet: sheetOf(e, before) }),
      // A member states its block: the block's change once.
      movesOf: (evs) =>
        [...new Set(evs.map((e) => e.blockNumber))].flatMap((b) => {
          const d = fxBlocksChange(f.reads, [b]);
          return [
            { side: "collateral", symbol: sym(evs[0]), amount: d.coll },
            { side: "debt", symbol: "fxUSD", amount: d.debt },
          ];
        }),
      header: (evs) => {
        const d = fxBlocksChange(
          f.reads,
          evs.map((e) => e.blockNumber),
        );
        return [
          { symbol: sym(evs[0]), value: Math.max(0, -d.coll) },
          { symbol: "fxUSD", value: Math.max(0, -d.debt) },
        ];
      },
    };
    add(
      "fx",
      groups(
        runsOf(events, (e) => data(e).eventType === "tickRebalance" && !data(e).redemption),
        how,
      ),
    );
  }
}

/** Two members in one block whose logs add up to a saved event's: a third of
 *  its amount, and the rest. */
const inTwo = (raw) => [BigInt(raw) / 3n, BigInt(raw) - BigInt(raw) / 3n].map(String);
const rowsOfGroup = (sheet) =>
  sheet.sides.flatMap((s) =>
    s.rows
      .filter(
        (r) => r.amount && /^group-/.test(r.key) && !/interest|market|moved|yield|bad-debt|debt-added/.test(r.key),
      )
      .map((r) => ({ side: s.side, symbol: r.amount.symbol, text: r.amount.text })),
  );
made.inTwo = { fx: [], alchemix: [] };

// ── f(x): no saved position has two of its own events of one kind in a block ──
{
  const { buildFxTimeline } = await import("@/lib/sources/api/fx-timeline");
  const { fxSheet } = await import("@/components/protocol/fx/fx-sheet");
  const { FX_POOLS } = await import("@/lib/fx/asset-catalog");
  for (const f of saved("fx-flows").fixtures) {
    for (const row of f.resp.events) {
      if (row.action !== "operate" || !f.reads[row.block_number] || !f.reads[row.block_number - 1]) continue;
      const [colls, debts] = [inTwo(row.delta_colls), inTwo(row.delta_debts)];
      const pair = [0, 1].map((i) => ({
        ...row,
        log_index: row.log_index + i,
        delta_colls: colls[i],
        delta_debts: debts[i],
        is_open_event: row.is_open_event && i === 0,
      }));
      const events = buildFxTimeline({ ...f.resp, events: pair, socialized: [], transfers: [] }).events;
      const { normalizedSymbol, tokenSymbol } = FX_POOLS[data(events[0]).pool];
      const card = (reads) =>
        mergeGroupSheet(
          events.map((e, i) => ({
            id: e.id,
            timestamp: e.timestamp,
            number: i + 1,
            sheet: fxSheet(
              { ctx: data(e), txHash: e.txHash, blockNumber: e.blockNumber, normalizedSymbol, blockEvents: 2 },
              { value: reads && { reads }, settled: true },
            ),
          })),
          "Group",
        );
      made.inTwo.fx.push({
        logged: events.flatMap((e) => [
          // A log in wstETH states no stETH, which the sheet's balances are in.
          ...(normalizedSymbol === tokenSymbol
            ? [{ side: "collateral", symbol: normalizedSymbol, amount: num(data(e).collDelta) }]
            : []),
          { side: "debt", symbol: "fxUSD", amount: num(data(e).debtDelta) },
        ]),
        card: rowsOfGroup(card(f.reads)),
        unread: card(null),
      });
    }
  }
}

// ── Alchemix ──
{
  const { alchemixSheet } = await import("@/components/protocol/alchemix/alchemix-event-sheet");
  const { readingsBefore } = await import("@/lib/alchemix/readings");
  const sheetAt = (f, events, block) => {
    const e = events.find((x) => x.blockNumber === block);
    return alchemixSheet({
      legs: [e],
      state: data(e).stateAtBlockFromReading,
      before: readingsBefore(events).get(block) ?? null,
      mytSymbol: f.mytSymbol,
      syntheticSymbol: f.syntheticSymbol,
      unit: { symbol: f.underlyingSymbol, decimals: f.underlyingDecimals },
      ratios: null,
      coords: {},
    });
  };
  const row = (r) => r && [r.key, r.amount.text, r.amount.value ?? null, r.amount.info.summary];
  const grouped = (f, events, blocks) =>
    mergeGroupSheet(
      blocks.map((b) => ({ id: String(b), timestamp: 1, sheet: sheetAt(f, events, b) })),
      "Group",
    )?.sides.map((s) => [...s.carry, ...s.rows].map((r) => [r.key, r.amount?.text ?? null])) ?? null;
  /** What a card's sheet states around its event, from the events given. */
  const cardAt = (f, events, block) => {
    const sheet = sheetAt(f, events, block);
    return {
      sides: sheet.sides.map((s) => ({
        carry: s.carry.map(row),
        before: row(s.before) ?? null,
        rows: s.rows.map(row),
      })),
      ltvChange: sheet.panels.flatMap((x) => x.rows).find((r) => r.key === "ltv").change?.text ?? null,
    };
  };
  {
    const f = saved("alchemix-flows").fixtures.find((x) => x.events.some((e) => e.blockNumber === 24903259));
    const UNREAD = { status: "unavailable", blockNumber: null, reason: "no-reading-at-block" };
    const unreadAt = (block, eventType, stateAtBlockFromReading = UNREAD) =>
      f.events.map((e) =>
        e.blockNumber !== block
          ? e
          : {
              ...e,
              context: {
                ...e.context,
                data: {
                  ...data(e),
                  eventType: eventType ?? data(e).eventType,
                  stateAtBlockFromReading,
                },
              },
            },
      );
    made.alchemix = {
      group: grouped(f, f.events, [25114017, 25133291]),
      transfer: cardAt(f, f.events, 25114017),
      next: cardAt(f, f.events, 25133291),
      // The same event as a deposit the sweep did not read.
      unread: cardAt(f, unreadAt(24903259, "deposit"), 25114017),
      // The same deposit on a row that names no reading at all.
      unnamed: cardAt(f, unreadAt(24903259, "deposit", null), 25114017),
      // The transfer, after a mint the sweep did not read.
      transferAfterUnread: cardAt(f, unreadAt(24892544), 25114017),
    };
  }
  for (const f of saved("alchemix-flows").fixtures) {
    const at = readingsBefore(f.events);
    const before = (e) => at.get(e.blockNumber) ?? null;
    // A saved event alone in its block, as two of its kind.
    for (const e of f.events) {
      const { eventType, raw, stateAtBlockFromReading: state } = data(e);
      const side = { deposit: "collateral", withdraw: "collateral", mint: "debt", burn: "debt" }[eventType];
      if (!side || state?.status !== "stated" || state.positionEventsInBlock !== 1) continue;
      // After a transfer the yield is not read, and the group has no summed card.
      if (before(e)?.sharePriceRaw == null || BigInt(raw.amount) < 3n) continue;
      const pair = inTwo(raw.amount).map((amount, i) => ({
        ...e,
        id: `${e.id}-${i}`,
        context: { ...e.context, data: { ...data(e), raw: { ...raw, amount } } },
      }));
      const cards = pair.map((leg, i) => ({
        id: leg.id,
        timestamp: leg.timestamp,
        number: i + 1,
        sheet: alchemixSheet({
          legs: [leg],
          state: { ...state, positionEventsInBlock: 2 },
          before: before(e),
          mytSymbol: f.mytSymbol,
          syntheticSymbol: f.syntheticSymbol,
          unit: { symbol: f.underlyingSymbol, decimals: f.underlyingDecimals },
          ratios: null,
          coords: {},
        }),
      }));
      made.inTwo.alchemix.push({
        kind: eventType,
        side,
        logged: pair.map((leg) => ({
          side,
          symbol: side === "debt" ? f.syntheticSymbol : f.mytSymbol,
          amount: (/withdraw|burn/.test(eventType) ? -1 : 1) * (Number(data(leg).raw.amount) / 1e18),
        })),
        card: rowsOfGroup(mergeGroupSheet(cards, "Group")),
      });
    }
    const how = {
      cardFor: (e) => ({
        sheet:
          before(e) &&
          alchemixSheet({
            legs: [e],
            state: data(e).stateAtBlockFromReading,
            before: before(e),
            mytSymbol: f.mytSymbol,
            syntheticSymbol: f.syntheticSymbol,
            unit: { symbol: f.underlyingSymbol, decimals: f.underlyingDecimals },
            ratios: null,
            coords: {},
          }),
      }),
      movesOf: (evs) =>
        [...new Map(evs.map((e) => [e.blockNumber, e])).values()].flatMap((e) => {
          const now = data(e).stateAtBlockFromReading;
          const then = before(e);
          return [
            {
              side: "collateral",
              symbol: f.mytSymbol,
              amount: Number(BigInt(now.collateralRaw) - BigInt(then.collateralRaw)) / 1e18,
            },
            {
              side: "debt",
              symbol: f.syntheticSymbol,
              amount: Number(BigInt(now.debtRaw) - BigInt(then.debtRaw)) / 1e18,
            },
          ];
        }),
    };
    const events = f.events.slice().sort((a, b) => a.blockNumber - b.blockNumber);
    add(
      "alchemix",
      groups(
        runsOf(events, (e) => data(e).eventType === "redemption"),
        how,
      ),
    );
  }
}

// ── Morpho, whose group reads its members' balances ──
{
  const { morphoGroupLanes } = await import("@/components/protocol/morpho/morpho-sheet");
  const { MORPHO_LIQUIDATION_RUNS } = await import("@/lib/morpho/timeline-runs");
  const how = {
    lanes: true,
    cardFor: (e) => ({ lanes: morphoGroupLanes(data(e), {}, e.flows, data(e).eventType) }),
    movesOf: (evs) =>
      evs.flatMap((e) => {
        const c = data(e);
        const coll = c.side === "collateral";
        return [
          { side: "collateral", symbol: c.collateralSymbol, amount: coll ? num(c.assetsDelta) : 0 },
          { side: "debt", symbol: c.loanSymbol, amount: num(c.debtAfter) - num(c.debtBefore) },
        ];
      }),
    specs: MORPHO_LIQUIDATION_RUNS,
  };
  for (const f of saved("morpho-flows").fixtures.filter((x) => x.chain === 1))
    add("morpho", groups(chunks(f.events), how));
}

// ── Aave V3 and SparkLend, whose groups read their members' balances ──
{
  const { aaveV3RowsToEvents } = await import("@/lib/sources/api/aave-v3-timeline");
  const { sparkRowsToEvents } = await import("@/lib/sources/api/spark-timeline");
  const { useAaveV3EventBody } = await import("@/components/protocol/aave-v3/aave-v3-ct-event-detail");
  const { useSparkEventBody } = await import("@/components/protocol/spark/spark-event-detail");
  const IN = {
    supplied: ["collateral", 1],
    withdrawn: ["collateral", -1],
    borrowed: ["debt", 1],
    repaid: ["debt", -1],
  };
  for (const [family, name, toEvents, useBody] of [
    ["aaveV3", "aave-v3-flow-legs", aaveV3RowsToEvents, useAaveV3EventBody],
    ["sparkLend", "spark-flow-legs", sparkRowsToEvents, useSparkEventBody],
  ]) {
    const j = saved(name);
    const metas = new Map(Object.entries(j.tokens).map(([address, t]) => [address, { address, ...t, lt: null }]));
    for (const c of j.cases) {
      const { events } = toEvents(c.rows, c.wallet, metas);
      const how = {
        lanes: true,
        cardFor: (e) => ({
          lanes: read(() =>
            useBody({
              ctx: data(e),
              txHash: e.txHash,
              blockNumber: e.blockNumber,
              wallet: c.wallet,
              market: undefined,
              eventId: e.id,
              eventTs: e.timestamp,
              active: false,
            }),
          ).groupLanes,
        }),
        movesOf: (evs) =>
          evs.flatMap((e) =>
            (c.legs[e.id] ?? []).flatMap((l) =>
              IN[l.leg] ? [{ side: IN[l.leg][0], symbol: l.symbol, amount: IN[l.leg][1] * l.amount }] : [],
            ),
          ),
      };
      add(
        family,
        groups(
          runsOf(events, (e) => (c.legs[e.id] ?? []).length > 0 && c.legs[e.id].every((l) => IN[l.leg])),
          how,
        ),
      );
    }
  }
}

// ── Made-up events, for what no saved history holds ──
const labels = (sheet) => sheet.sides.map((s) => s.rows.map((r) => `${r.label} ${r.amount?.text ?? r.usd?.text}`));
{
  const row = ({ move, ...amount }) => ({
    key: "event",
    label: "Repay",
    ...(move ? { move } : {}),
    ...(amount.none ? {} : { amount: { symbol: "WETH", info: prov, ...amount } }),
  });
  const card = (id, amount, interest) => ({
    id: String(id),
    timestamp: id,
    number: id,
    sheet: {
      sides: [
        {
          side: "debt",
          icons: ["WETH"],
          carry: interest ? [{ ...row(interest), key: "interest" }] : [],
          rows: [row(amount)],
          total: { none: "" },
        },
      ],
      panels: [],
      footnotes: [],
    },
  });
  const sumOf = (...members) => {
    const sheet = mergeGroupSheet(
      members.map((m, i) => card(i + 1, ...[m].flat())),
      "Repay",
    );
    return (
      sheet && {
        rows: sheet.sides[0].rows.map((r) => [
          r.key,
          r.amount?.text ?? null,
          r.amount?.value ?? null,
          !!r.amount?.info.summary.includes("The last digits are approximate."),
        ]),
        members: sheet.sides[0].assets.map((r) => [r.amount?.text ?? null, r.amount?.value ?? null]),
      }
    );
  };
  const tiny = (value) => ({ text: "<0.000001", value });
  const { sumBySymbol } = await import("@/lib/shared/run-aggregates");
  const headed = (...amounts) =>
    decimalSumText(sumBySymbol(amounts.map((amount) => ({ symbol: "WETH", amount }))).get("WETH"));
  // Two events whose totals leave an unpriced asset out.
  {
    const without = (text) => ({
      text,
      info: prov,
      partial: { words: "without FEI", note: "The total leaves out FEI.", cents: 1, whole: { text: "—", info: prov } },
    });
    const cards = [1, 2].map((id) => {
      const c = card(id, { text: "1.00", value: "1" });
      const [side] = c.sheet.sides;
      side.before = { key: "before", label: "Before", usd: without(`$${id}00`) };
      side.total = without(`$${id}50`);
      return c;
    });
    const [side] = mergeGroupSheet(cards, "Repay").sides;
    made.without = [side.before.usd, side.total].map((f) => [f.text, f.partial ?? null]);
  }
  // A closed cell's side with an unpriced asset the event left alone, and one it moved.
  {
    const { partialSide } = await import("@/components/shared/partial-total");
    const dai = { symbol: "DAI", amount: 300, before: 100, price: 1 };
    const fei = { symbol: "FEI", amount: 5, before: 5, price: null, noPrice: "none" };
    const text = (f) => f && renderToStaticMarkup(f.text).replace(/<[^>]+>/g, "|");
    const cell = (moved) => partialSide("collateral", [fei, dai], moved, "a replay");
    const { note, figures } = cell(["DAI"]);
    made.partial = { note, before: text(figures.before), after: text(figures.after) };
    made.partialMoved = cell(["DAI", "FEI"]);
    made.partialStill = Object.keys(cell([]).figures);
  }
  // The amounts of `moves` below, as a header adds them.
  made.header = headed(1 / 3, "0.100000000000000001");
  made.sums = {
    adds: sumOf(tiny("0.0000008"), tiny("0.0000007")),
    under: sumOf(tiny("0.000000000000000001"), tiny("0.000000000000000002")),
    takenOut: sumOf({ text: "−<0.000001", value: "0.0000008" }, { text: "-<0.000001", value: "−0.0000007" }),
    exponent: sumOf(tiny("4e-7"), tiny("8e-7")),
    interest: sumOf(
      [{ text: "−1.5", value: "1.5" }, tiny("0.0000004")],
      [
        { text: "−2.25", value: "2.25" },
        { text: "0.001", value: "0.0010000002" },
      ],
    ),
    approximate: sumOf(
      [
        { text: "1.00", value: "1" },
        { text: "0.001", value: "0.0010000002", approx: 10 },
      ],
      [
        { text: "2.00", value: "2" },
        { text: "0.000001", value: "0.000000500000000001" },
      ],
    ),
    moves: sumOf(
      { text: "0.33", move: { word: "Repay", amount: 1 / 3, own: true } },
      { text: "0.10", value: "0.100000000000000001", move: { word: "Repay", amount: 0.1, own: true } },
    ),
    noAmount: sumOf({ text: "1.00", value: "1", symbol: undefined }, { none: true }),
    noAmountFirst: sumOf({ none: true }, { text: "1.00", value: "1", symbol: undefined }),
    digits: sumOf(
      { text: "9,007,199.255", value: "9,007,199.254740993000000001" },
      { text: "0.5", value: "0.500000000000000001" },
    ),
    leaves: sumOf({ text: "1.00", value: "1.0004" }, { text: "−1.00", value: "1" }),
    nothing: sumOf({ text: "1.00", value: "1" }, { text: "−1.00", value: "1" }),
    smallMember: sumOf({ text: "55,372,232", value: "55,372,232.5" }, { text: "0.00323", value: "0.0032311" }),
    smallMembers: sumOf({ text: "0.00823", value: "0.0082311" }, { text: "0.00377", value: "0.0037712" }),
    tinyMember: sumOf({ text: "1.5", value: "1.5" }, { text: "0.000305", value: "0.0003051" }),
    threeDigits: sumOf({ text: "0.01", value: "0.0091" }, { text: "0.00323", value: "0.0032311" }),
    negative: sumOf({ text: "−1", value: "1.0123" }, { text: "1", value: "1" }),
    smallSum: sumOf({ text: "0.00323", value: "0.0032311" }, { text: "0.00104", value: "0.0010411" }),
    printed: sumOf({ text: "1.25" }, { text: "2.5", value: "2.5" }),
    unknown: sumOf({ text: "—", value: "1000000" }, { text: "1.00", value: "1" }),
    unknownInterest: sumOf([{ text: "1.00", value: "1" }, { text: "—" }], { text: "1.00", value: "1" }),
    floorAlone: sumOf(tiny(undefined), { text: "1.00", value: "1" }),
  };
}
{
  const { alchemixSheet } = await import("@/components/protocol/alchemix/alchemix-event-sheet");
  const at = (blockNumber, coll, debt, events) => ({
    status: "stated",
    blockNumber,
    collateralRaw: `${coll}${"0".repeat(18)}`,
    debtRaw: `${debt}${"0".repeat(18)}`,
    earmarkedRaw: "0",
    sharePriceRaw: `1${"0".repeat(18)}`,
    reason: null,
    positionEventsInBlock: events,
  });
  const redemption = (id, state, before) => ({
    id,
    timestamp: state.blockNumber,
    number: Number(id),
    sheet: alchemixSheet({
      legs: [{ id, blockNumber: state.blockNumber, context: { data: { eventType: "redemption", raw: {} } } }],
      state,
      before,
      mytSymbol: "mixWETH",
      syntheticSymbol: "alETH",
      unit: { symbol: "WETH", decimals: 18 },
      ratios: null,
      coords: {},
    }),
  });
  // Two redemptions in block 20 take 10 together, a third takes 5.
  const [first, second, third] = [at(10, 100, 50, 1), at(20, 90, 40, 2), at(30, 85, 35, 1)];
  const sheet = mergeGroupSheet(
    [redemption("1", second, first), redemption("2", second, first), redemption("3", third, second)],
    "Redemptions",
  );
  // The words of a card in a shared block, and of one alone in its block.
  made.blockWords = {
    alchemix: words(redemption("1", second, first).sheet),
    alone: words(redemption("3", third, second).sheet),
    firstBlock: null,
  };
  made.oneBlock = { lines: labels(sheet), members: sheet.sides[1].assets.map((r) => `${r.label} ${r.amount.text}`) };
  // Two deposits in a position's first block, 30 and 12: no reading before it.
  const deposit = (id, amount) => ({
    id,
    timestamp: 10,
    number: Number(id),
    sheet: alchemixSheet({
      legs: [
        {
          id,
          txHash: `0x${id}`,
          blockNumber: 10,
          context: { data: { eventType: "deposit", raw: { amount: `${amount}${"0".repeat(18)}` } } },
        },
      ],
      state: at(10, 42, 0, 2),
      before: null,
      mytSymbol: "mixWETH",
      syntheticSymbol: "alETH",
      unit: { symbol: "WETH", decimals: 18 },
      ratios: null,
      coords: {},
    }),
  });
  made.blockWords.firstBlock = words(deposit("1", 30).sheet);
  made.firstBlock = labels(mergeGroupSheet([deposit("1", 30), deposit("2", 12)], "Deposits"));
}
{
  const { aaveFamilySheet } = await import("@/components/protocol/aave-v3/aave-family-sheet");
  const { AAVE_V3_FLOW_BUCKETS } = await import("@/lib/aave-v3/flows-timeline");
  const leg = (before, after) => ({
    before: String(before * 1e6),
    after: String(after * 1e6),
    scaledBefore: String(before * 1e6),
    scaledAfter: String(after * 1e6),
    index: `1${"0".repeat(27)}`,
    rduBlock: 1,
    rduTxHash: "0x1",
    rduTimestamp: 1,
    rate: "0",
  });
  /** USDC supplied before and after the transaction; `listed` false: the read
   *  names no reserve. */
  const stateOf = ([before, after], listed = true) => ({
    wallet: "0x1",
    market: "0x2",
    marketKey: "core",
    block: 100,
    blockTimestamp: 1,
    txHash: "0xAA",
    reserves: listed
      ? [
          {
            reserve: "0xusdc",
            symbol: "USDC",
            decimals: 6,
            supply: leg(before, after),
            debt: leg(0, 0),
            collateral: { before: true, after: true },
            priceBase: "100000000",
            ltvBps: 8000,
            liquidationThresholdBps: 8300,
            inEmode: false,
          },
        ]
      : [],
    emode: null,
    account: null,
    sources: { marketReadBlock: 100 },
    notes: [],
  });
  const move = (id, bucket, amount) => ({
    id,
    ts: 1,
    tx: "0xaa",
    legs: [{ bucket, symbol: "USDC", amount, usd: amount, price: 1, block: 100 }],
  });
  const both = [move("in", "deposited", 100), move("out", "withdrawn", 80)];
  const sheetOf = (state, events, eventId, label, more) =>
    aaveFamilySheet({
      ...more,
      state,
      prev: undefined,
      coords: { txHash: "0xaa", blockNumber: 100 },
      label,
      eventType: label === "Supply" ? "supply" : "withdraw",
      focus: events && { model: { buckets: AAVE_V3_FLOW_BUCKETS }, events },
      eventId,
    });
  const kept = stateOf([500, 520]);
  // The reserve as a token with no symbol, which its row and the read name apart.
  const nameless = stateOf([500, 520]);
  nameless.reserves[0].symbol = null;
  const byAddress = both.map((e) => ({
    ...e,
    legs: e.legs.map((l) => ({ ...l, symbol: "0xusdc", address: "0xusdc" })),
  }));
  // A second USDC the transaction only took in.
  const namesakes = stateOf([500, 520]);
  namesakes.reserves.push({ ...namesakes.reserves[0], reserve: "0xusdc2", supply: leg(0, 7) });
  const twoTokens = both.map((e) => ({ ...e, legs: e.legs.map((l) => ({ ...l, address: "0xusdc" })) }));
  twoTokens[0].legs.push({ ...twoTokens[0].legs[0], address: "0xusdc2", amount: 7, usd: 7 });
  const own = [
    {
      side: "supply",
      symbol: "USDC",
      address: "0xUSDC",
      change: "100.000001",
      changeProv: { kind: "chain", summary: "The log." },
    },
  ];
  const receipts = (sheet) => sheet.sides[0].rows.map((r) => [r.amount.value ?? null, r.amount.info.summary]);
  made.aave = {
    supply: labels(sheetOf(kept, both, "in", "Supply")),
    withdrawal: labels(sheetOf(kept, both, "out", "Withdraw")),
    netNothing: labels(sheetOf(stateOf([500, 500]), [both[0], move("out", "withdrawn", 100)], "in", "Supply")),
    passedThrough: labels(sheetOf(stateOf([0, 0], false), [both[0], move("out", "withdrawn", 100)], "in", "Supply")),
    oneWay: labels(sheetOf(stateOf([500, 600]), [both[0]], "in", "Supply")),
    noFlows: labels(sheetOf(stateOf([500, 600]), null, "in", "Supply")),
    // The block held other transactions: its read keeps its net.
    ofBlock: labels(sheetOf(kept, both, "in", "Supply", { balancesOnly: true })),
    nameless: labels(sheetOf(nameless, byAddress, "in", "Supply")),
    namesakes: labels(sheetOf(namesakes, twoTokens, "in", "Supply")),
    receipts: receipts(sheetOf(kept, both, "in", "Supply", { own })),
    blockWords: words(sheetOf(kept, both, "in", "Supply", { balancesOnly: true })),
    // A group that reads this sheet counts the transaction once.
    grouped: labels(
      mergeGroupSheet(
        ["in", "out"].map((id) => ({
          id,
          timestamp: 1,
          sheet: sheetOf(kept, both, id, id === "in" ? "Supply" : "Withdraw"),
        })),
        "Group",
      ),
    ),
  };
}

// ── Aave V4, an event with no snapshot (made up: every saved one has it) ──
{
  const { aaveV4Sheet } = await import("@/components/protocol/aave-v4/aave-v4-event-sheet");
  const { aaveV4PreviousEvents } = await import("@/lib/aave-v4/previous-events");
  const price = { usd: 1, source: "iaave-oracle" };
  const event = (id, before, after, debt, snapshot = true) => ({
    id,
    blockNumber: Number(id),
    context: {
      data: {
        eventType: "supply",
        reserveSymbol: "USDC",
        supplyBefore: before,
        supplyAfter: after,
        price,
        ...(snapshot
          ? {
              allSupplies: [{ symbol: "USDC", amount: after, price }],
              allDebts: [{ symbol: "GHO", amount: debt, price }],
            }
          : {}),
      },
    },
  });
  const cards = (events) => {
    const previous = aaveV4PreviousEvents(events);
    return events.map((e) => {
      const prev = previous.get(e.id);
      const sheet = aaveV4Sheet({
        ctx: data(e),
        prev: prev && data(prev),
        prevBlock: prev?.blockNumber,
        coord: { blockNumber: e.blockNumber },
        label: "Supply",
        hf: { status: "unavailable" },
      });
      return {
        previous: prev?.id ?? null,
        carry: sheet.sides.map((s) => s.carry.map((r) => [r.key, r.usd?.text ?? null])),
        before: sheet.sides.map((s) => s.before?.usd.text ?? null),
        total: sheet.sides.map((s) => s.total.text ?? s.total.none),
        ltvChange: sheet.panels.flatMap((x) => x.rows).find((r) => r.key === "ltv").change?.text ?? null,
      };
    });
  };
  made.aaveV4 = {
    read: cards([event("1", "0", "1000", "400"), event("2", "1010", "1510", "404"), event("3", "1520", "2020", "410")]),
    unread: cards([
      event("1", "0", "1000", "400"),
      event("2", "1010", "1510", "404", false),
      event("3", "1520", "2020", "410"),
    ]),
  };
}

// ── A row that did not move an asset states its balance with no address ──
{
  const lane = (side, symbol, address, change, before, after) => ({
    side,
    symbol,
    address,
    label: "Moved",
    change,
    changeProv: prov,
    before: { value: before, prov },
    after: { value: after, prov },
    fmt: (v) => String(v),
  });
  const [c, d] = [`0x${"c".repeat(40)}`, `0x${"d".repeat(40)}`];
  const sheet = mergeLaneSheet(
    [
      {
        id: "1",
        lanes: [lane("collateral", "wstETH", c, "1", "7", "8"), lane("debt", "USDC", undefined, "0", "100", "100")],
      },
      {
        id: "2",
        lanes: [lane("collateral", "wstETH", undefined, "0", "8", "8"), lane("debt", "USDC", d, "50", "100", "150")],
      },
    ],
    "Group",
  );
  made.lanesNoAddress = sheet.sides.map((s) => ({
    before: s.before?.amount?.text ?? null,
    after: s.totalAmount?.text ?? null,
    icons: s.icons,
    keys: [...s.rows, ...(s.assets ?? [])].map((r) => r.key),
  }));
}

process.stdout.write(JSON.stringify({ families: out, made, fxCards, fxBetween, fxExport }));
