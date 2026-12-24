// Run by scripts/test/exact-receipts.test.mjs through tsx: saved events drawn
// by their families' card hooks, with the amounts each one's integers give and
// every receipt value the card holds. Prints JSON.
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
const saved = (name) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}.json`, import.meta.url), "utf8"));

const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");
const { formatUnitsExact } = await import("@/lib/utils/format");
const data = (e) => e.context.data;

/** What `use` gives, read under a page's providers. */
const read = (use, wrap = (x) => x) => {
  let got;
  const Probe = () => {
    got = use();
    return null;
  };
  renderToStaticMarkup(h(PageFixtureProvider, { value: { name: "exact-receipts" } }, wrap(h(Probe))));
  return got;
};

const plain = (v) => v.replace(/^[+\u2212-]/, "").replace(/,/g, "");
/** Every receipt value in what a hook gives: a figure's own, a change's before
 *  and after, and those of the elements it holds. */
const VALUES = /^(value|beforeExact|changeExact|exact)$/;
const valuesOf = (x, out = new Set(), seen = new Set()) => {
  if (x == null || typeof x !== "object" || seen.has(x)) return out;
  seen.add(x);
  for (const [k, v] of Object.entries(x)) {
    if (k === "_owner" || k === "inputs") continue;
    if (typeof v === "string" && VALUES.test(k)) out.add(plain(v));
    else valuesOf(v, out, seen);
  }
  return out;
};
/** The receipts' inputs, as they print. */
const inputsOf = (x, out = new Set(), seen = new Set()) => {
  if (x == null || typeof x !== "object" || seen.has(x)) return out;
  seen.add(x);
  for (const [k, v] of Object.entries(x)) {
    if (k === "_owner") continue;
    if (k === "inputs" && Array.isArray(v)) for (const i of v) out.add(plain(String(i.value).split(" ")[0]));
    else inputsOf(v, out, seen);
  }
  return out;
};
const out = {};
const add = (family, event, what, raw, decimals, drawn) =>
  (out[family] ??= []).push({ event, what, exact: plain(formatUnitsExact(String(raw), decimals)), drawn: [...drawn] });

// ── Aave V3: a swap's legs ──
{
  const { aaveV3RowsToEvents } = await import("@/lib/sources/api/aave-v3-timeline");
  const { useAaveV3EventBody } = await import("@/components/protocol/aave-v3/aave-v3-ct-event-detail");
  const f = saved("aave-v3-flow-legs");
  const metas = new Map(
    Object.entries(f.tokens).map(([address, t]) => [
      address,
      { address, symbol: t.symbol, decimals: t.decimals, lt: null },
    ]),
  );
  for (const c of f.cases)
    for (const e of aaveV3RowsToEvents(c.rows, c.wallet, metas).events) {
      const s = data(e).swap;
      const rows = (s?.events ?? []).filter(
        (l) => !(s.kind === "debt_swap" && l.leg === "given" && l.action === "repay"),
      );
      if (rows.length === 0) continue;
      const drawn = valuesOf(
        read(() =>
          useAaveV3EventBody({ ctx: data(e), txHash: e.txHash, blockNumber: e.blockNumber, wallet: c.wallet }),
        ),
      );
      for (const l of rows)
        if (l.raw && l.asset)
          add(
            "aaveV3",
            e.id,
            l.leftover ? "leftover" : l.action,
            l.raw,
            f.tokens[l.asset.toLowerCase()].decimals,
            drawn,
          );
    }
}

// ── f(x) ──
{
  const { buildFxTimeline } = await import("@/lib/sources/api/fx-timeline");
  const { useFxSheet } = await import("@/components/protocol/fx/fx-sheet");
  const { useFxOpened } = await import("@/components/protocol/fx/fx-cells");
  const { FxFixtureReadsProvider } = await import("@/lib/fx/fixture-reads");
  const { FX_POOLS } = await import("@/lib/fx/asset-catalog");
  const { fxEventsBefore } = await import("@/lib/fx/event-before");
  for (const f of saved("fx-flows").fixtures) {
    const events = buildFxTimeline(f.resp).events;
    const before = fxEventsBefore(events, f.reads, new Set());
    for (const e of events) {
      if (data(e).eventType === "transfer") continue;
      const now = f.reads[e.blockNumber];
      const was = f.reads[e.blockNumber - 1];
      if (!now || !was) continue;
      const args = {
        ctx: data(e),
        txHash: e.txHash,
        blockNumber: e.blockNumber,
        normalizedSymbol: FX_POOLS[data(e).pool].normalizedSymbol,
        before: before.get(e.id),
      };
      const under = (x) => h(FxFixtureReadsProvider, { value: { reads: f.reads } }, x);
      const sheet = valuesOf(read(() => useFxSheet({ ...args, active: true }), under));
      const cells = valuesOf(read(() => useFxOpened(args), under));
      const moved = (a, b) => (a > b ? a - b : b - a);
      for (const [side, key] of [
        ["collateral", "colls"],
        ["debt", "debts"],
      ]) {
        const [a, b] = [BigInt(now[key]), BigInt(was[key])];
        for (const [where, drawn] of [
          ["sheet", sheet],
          ["cells", cells],
        ]) {
          add("fx", e.id, `${where} ${side} after`, a, 18, drawn);
          // An opening starts from nothing; a dust move draws no row.
          if (!data(e).isOpen && moved(a, b) > 10n ** 12n)
            add("fx", e.id, `${where} ${side} moved`, moved(a, b), 18, drawn);
        }
      }
    }
  }
}

// A balance that moved by less than a double tells apart draws no change.
{
  const { buildFxTimeline } = await import("@/lib/sources/api/fx-timeline");
  const { useFxOpened } = await import("@/components/protocol/fx/fx-cells");
  const { FxFixtureReadsProvider } = await import("@/lib/fx/fixture-reads");
  const { FX_POOLS } = await import("@/lib/fx/asset-catalog");
  const f = saved("fx-flows").fixtures.find((x) =>
    buildFxTimeline(x.resp).events.some((e) => data(e).eventType === "operate" && x.reads[e.blockNumber]?.debts > 0),
  );
  const e = buildFxTimeline(f.resp).events.find(
    (x) => data(x).eventType === "operate" && f.reads[x.blockNumber]?.debts > 0,
  );
  const drawn = (off) => {
    const now = { ...f.reads[e.blockNumber], colls: "5000000000000000000001", debts: "7000000000000000000001" };
    const was = { ...now, colls: String(BigInt(now.colls) - off), debts: String(BigInt(now.debts) - off) };
    const reads = { ...f.reads, [e.blockNumber]: now, [e.blockNumber - 1]: was };
    const args = {
      ctx: data(e),
      txHash: e.txHash,
      blockNumber: e.blockNumber,
      normalizedSymbol: FX_POOLS[data(e).pool].normalizedSymbol,
      before: undefined,
    };
    const { cells } = read(
      () => useFxOpened(args),
      (x) => h(FxFixtureReadsProvider, { value: { reads } }, x),
    );
    return cells.filter((c) => c.key !== "ratio").map((c) => [c.key, c.value.delta?.value ?? null]);
  };
  out.fxDust = { dust: drawn(1n), moved: drawn(10n ** 18n) };
}

// ── Liquity V2 ──
{
  const { useLiquityEventProse } = await import("@/components/protocol/liquity/event-prose-render");
  const { useLiquityCells } = await import("@/components/protocol/liquity/liquity-cells");
  const { debtChangeProv, upfrontFeeProv } = await import("@/lib/liquity/event-provenance");
  for (const name of ["liquity-flows-v2-redeemed", "liquity-flows-v2-liquidated"]) {
    const events = saved(name)
      .events.slice()
      .sort((a, b) => a.blockNumber - b.blockNumber);
    events.forEach((event, i) => {
      const ctx = data(event);
      const raw = ctx.troveOperation?.raw;
      if (!raw?.debtChangeFromOperation || ctx.operation === "redeemCollateral") return;
      const drawn = valuesOf([
        read(() => {
          const prose = useLiquityEventProse(event, events[i - 1], undefined);
          return useLiquityCells({
            ctx,
            txHash: event.txHash,
            blockNumber: event.blockNumber,
            prose,
            previousEvent: events[i - 1],
          });
        }),
        { value: debtChangeProv(ctx)?.value, exact: upfrontFeeProv(ctx)?.value },
      ]);
      const fee = BigInt(raw.debtIncreaseFromUpfrontFee ?? 0);
      const apart = ctx.operation === "adjustTrove" && BigInt(raw.debtIncreaseFromRedist ?? 0) > 0n;
      const change = BigInt(raw.debtChangeFromOperation) + fee + (apart ? 0n : BigInt(raw.debtIncreaseFromRedist ?? 0));
      if (change !== 0n && !apart) add("liquityV2", event.id, "debt change", change, 18, drawn);
      if (fee > 0n && Number(ctx.troveOperation.debtIncreaseFromUpfrontFee) > 0)
        add("liquityV2", event.id, "upfront fee", fee, 18, drawn);
    });
  }
}

// ── PWN ──
{
  const P = await import("@/lib/pwn/flows");
  const { viewFromSummary } = await import("@/lib/pwn/economics");
  const { pwnFlowLoan } = await import("@/hooks/usePwnFlows");
  const { usePwnCells } = await import("@/components/protocol/pwn/pwn-cells");
  const now = 1_790_900_000;
  for (const f of saved("pwn-flows").fixtures) {
    const view = viewFromSummary(f.summary);
    const rp = P.pwnFlowReplay(pwnFlowLoan(view), P.pwnFlowEvents(f.events, f.loanId), { now });
    const value = {
      model: buildFlowModel(P.pwnFlowTimeline(rp, { now })),
      events: P.pwnFocusEvents(rp),
      read: "done",
    };
    for (const r of rp.replayed) {
      const e = f.events.find((x) => x.id === r.ev.id);
      const { cells, sheet } = read(
        () =>
          usePwnCells({
            ctx: data(e),
            txHash: e.txHash,
            blockNumber: e.blockNumber,
            timestamp: e.timestamp,
            eventId: e.id,
          }),
        (x) => h(FlowFocusContext.Provider, { value }, x),
      );
      const owed = r.ev.kind === "created" ? r.debtRaw : rp.replayed[0].debtRaw;
      const what = r.ev.kind === "created" ? "debt after" : "debt before";
      add("pwn", `${f.name} ${r.ev.kind}`, `cells ${what}`, owed, rp.loan.creditDecimals, valuesOf(cells));
      if (r.ev.kind === "created")
        add("pwn", `${f.name} ${r.ev.kind}`, `sheet ${what}`, owed, rp.loan.creditDecimals, valuesOf(sheet));
    }
  }
}

// ── LlamaLend: the oracle's prices ── No saved history holds one as an
// integer, so a saved liquidation is drawn at a price of 18 places, in a market
// that borrows tBTC, whose receipts state the price.
{
  const { llamalendSheet } = await import("@/components/protocol/llamalend/llamalend-sheet");
  const { llamalendEventFigures } = await import("@/lib/llamalend/event-figures");
  const e = saved("llamalend-flows")
    .fixtures.find((f) => f.name === "tbtc-borrowed")
    .events.find((x) => data(x).eventType === "liquidation");
  const at = { hasLoan: true, collateralRaw: "1000000000000000000", debtRaw: "5", convertedRaw: "5000000000000000000" };
  const prices = { before: "3141592653589793238462", after: "2718281828459045235360", top: "2345678901234567890123" };
  const state = {
    controller: "",
    user: "",
    before: { ...at, block: e.blockNumber - 1, priceOracleRaw: prices.before, pUpRaw: prices.top },
    after: { ...at, block: e.blockNumber, priceOracleRaw: prices.after, pUpRaw: prices.top },
  };
  const sheet = llamalendSheet({
    ctx: data(e),
    state,
    f: llamalendEventFigures(data(e), state),
    coords: { txHash: e.txHash, blockNumber: e.blockNumber },
    loanDiscount: null,
  });
  add("llamalend", e.id, "price before", prices.before, 18, inputsOf(sheet));
  add("llamalend", e.id, "price after", prices.after, 18, inputsOf(sheet));
  add("llamalend", e.id, "first band", prices.top, 18, valuesOf(sheet));
}

// ── Morpho: the oracle's price ── Saved as a float, so a saved liquidation is
// read at a price of 36 places; without its digits the receipt says so.
{
  const { morphoHealthMove } = await import("@/lib/morpho/use-market-at-block");
  const { morphoSheet } = await import("@/components/protocol/morpho/morpho-sheet");
  const e = saved("morpho-flows")
    .fixtures.flatMap((f) => f.events)
    .find((x) => data(x).eventType === "liquidation");
  const raw = "897590180510844712345678";
  const sheetAt = (priceExact) => {
    const end = { price: 0.8975901805108447, borrowApr: 0.02, ...(priceExact ? { priceExact } : {}) };
    const market = {
      status: "ok",
      marketId: data(e).marketId,
      lltv: 0.86,
      lif: 1.05,
      prev: { ...end, block: e.blockNumber - 1 },
      at: { ...end, block: e.blockNumber },
    };
    return morphoSheet({
      ctx: data(e),
      coords: { txHash: e.txHash, blockNumber: e.blockNumber, chainId: 1 },
      flows: e.flows,
      label: "Liquidation",
      read: market,
      move: morphoHealthMove(data(e), market, e.blockNumber),
    });
  };
  const exact = sheetAt(formatUnitsExact(raw, 24));
  add("morpho", e.id, "price", raw, 24, valuesOf(exact));
  add("morpho", e.id, "price as an input", raw, 24, inputsOf(exact));
  const said = (x) =>
    JSON.stringify(x, (k, v) => (k === "_owner" ? undefined : v)).includes("last digits are approximate");
  out.morphoSays = { exact: said(exact), rounded: said(sheetAt()) };
}

console.log(JSON.stringify(out));
