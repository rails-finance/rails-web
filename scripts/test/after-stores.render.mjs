// Run by scripts/test/after-stores.test.mjs through tsx.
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
const { liquityV1After } = await import("@/components/protocol/liquity-v1/read-after");
const { makerAfter } = await import("@/components/protocol/makerdao/read-after");
const { makerCoords, statesVault, useMakerSheet } = await import("@/components/protocol/makerdao/makerdao-sheet");
const { MakerVaultHistoryProvider } = await import("@/lib/makerdao/vault-history");
const { skyAfter } = await import("@/components/protocol/sky-savings/read-after");
const { skySavingsSheet } = await import("@/components/protocol/sky-savings/sky-savings-sheet");
const { readSkyFixture } = await import("@/lib/sky-savings/position-page-fixture");
const { CTokenLedgerContext } = await import("@/components/shared/ctoken-event-ledger");
const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { replayAfter } = await import("@/components/shared/replay-read-after");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");
const CT = await import("@/lib/shared/ctoken-flows");
const { compoundV2FlowRows } = await import("@/lib/compound-v2/flows");
const { useCompoundV2Sheet } = await import("@/components/protocol/compound-v2/compound-v2-event-sheet");

const file = (dir, name) => `scripts/fixtures/${dir}/${name}.json`;
const fixture = (dir, name) => JSON.parse(readFileSync(file(dir, name), "utf8"));
const out = { events: {}, off: [], none: {}, worked: {} };

/** One event: the Chart's sides beside the totals its figures state. */
function compare(family, name, event, after, totals) {
  out.events[family] = (out.events[family] ?? 0) + 1;
  const at = `${family} ${name} ${event.id}`;
  if (after.status === "none") {
    out.none[family] = [...new Set([...(out.none[family] ?? []), after.why ?? after.unpriced.join()])];
    if (!totals.includes(null)) out.off.push(`${at}: ${after.why ?? after.unpriced}`);
    return;
  }
  const sides = [after.sides.collateral, after.sides.debt].filter(Boolean);
  // The earliest of each sample's events with a position after it is the test's to work out.
  if (name === "sample" && !(out.worked[family]?.block <= event.blockNumber))
    out.worked[family] = { block: event.blockNumber, usd: sides.map((x) => x.usd) };
  if (sides.length !== totals.length || sides.some((s, i) => s.usd !== totals[i]))
    out.off.push(`${at}: ${sides.map((s) => s.usd)} against ${totals}`);
  const sum = (s) => s.assets.reduce((a, x) => a + (x.usd ?? 0), 0);
  if (sides.some((s) => Math.abs(sum(s) - s.usd) > 0.02)) out.off.push(`${at}: its assets come to ${sides.map(sum)}`);
}
const totalsOf = (sheet) => sheet.sides.map((s) => s.total.cents ?? s.total.partial?.cents ?? null);
const under = (use, wrap) => {
  let got;
  const Card = () => ((got = use()), null);
  renderToStaticMarkup(wrap(h(Card)));
  return got;
};
const cents = (n) => Math.round(n * 100) / 100;

for (const name of ["sample", "closed", "liquidated"]) {
  const { events, reads } = fixture("liquity-v1-trove-page", name);
  for (const e of events) {
    const { collAfter, debtAfter, priceAtBlock } = e.context.data;
    const read = reads.events[e.txHash] ?? null;
    const price = priceAtBlock?.usd ?? read?.priceUsd ?? null;
    const coll = Number(collAfter) === 0 ? 0 : price && cents(Number(collAfter) * price);
    const after = liquityV1After(e, read);
    // The price as shown can part from the read's by a cent.
    if (after.status === "ready" && coll != null && Math.abs(after.sides.collateral.usd - coll) <= 0.02 + coll * 1e-6)
      after.sides.collateral = { ...after.sides.collateral, usd: coll, assets: [{ usd: coll }] };
    compare("liquity-v1", name, e, after, [coll, cents(Number(debtAfter))]);
  }
  if (name === "sample") {
    const e = events.find((x) => !x.context.data.priceAtBlock && Number(x.context.data.collAfter) > 0);
    out.none["liquity-v1"] = liquityV1After(e, null).unpriced;
  }
}

for (const name of ["sample", "liquidated", "lockstake", "reopened", "seized-twice", "unpriced", "waiting"]) {
  const { timeline, reads } = fixture("makerdao-position-page", name);
  const ilkAt = new Map(Object.entries(reads.ilkAt).map(([b, r]) => [Number(b), r]));
  const history = { ilkAt, auctions: new Map(), leftover: new Map(), debtSplit: new Map(), previousAt: new Map() };
  for (const e of timeline.events) {
    const ctx = e.context.data;
    const after = makerAfter(e, ilkAt.get(e.blockNumber));
    if (!statesVault(ctx)) {
      compare("makerdao", name, e, after, [null]);
      continue;
    }
    const sheet = under(
      () => useMakerSheet(ctx, makerCoords(e, ctx)),
      (card) => h(MakerVaultHistoryProvider, { value: history }, card),
    );
    compare("makerdao", name, e, after, sheet ? totalsOf(sheet) : [null]);
  }
}

for (const name of ["sample", "closed", "owes-only"]) {
  const f = fixture("compound-v2-position-page", name);
  const { events } = f.timeline;
  const opts = {
    vocab: { brand: "Compound", receipt: "cToken" },
    now: Math.max(...events.map((e) => e.timestamp)) + 60,
    live: null,
    dailyPrices: f.prices.daily,
  };
  const rows = compoundV2FlowRows(events, new Map(Object.entries(f.prices.atBlock)));
  const rp = CT.ctokenFlowReplay(rows, opts);
  const states = CT.ctokenEventStates(rp);
  const focus = {
    model: buildFlowModel(CT.ctokenFlowTimeline(rows, opts)),
    events: CT.ctokenFocusEvents(rp),
    read: "done",
  };
  for (const e of events) {
    const args = { ctx: e.context.data, eventId: e.id, label: e.actionLabel ?? "", wallet: f.wallet };
    const sheet = under(
      () => useCompoundV2Sheet(args),
      (card) =>
        h(FlowFocusContext.Provider, { value: focus }, h(CTokenLedgerContext.Provider, { value: { states } }, card)),
    );
    if (!sheet) out.off.push(`compound-v2 ${name} ${e.id}: no sheet`);
    else compare("compound-v2", name, e, replayAfter(e.id, states, focus, false), totalsOf(sheet));
  }
}

const sky = await readSkyFixture(
  file("sky-savings-position-page", "sample"),
  fixture("sky-savings-position-page", "sample").holder,
);
for (const e of sky.timeline.events) {
  const c = e.context.data;
  const sheet = skySavingsSheet({
    c,
    coords: { block: e.blockNumber, txHash: e.txHash },
    previous: null,
    sinceRaw: null,
  });
  const after = skyAfter(e);
  compare("sky-savings", "sample", e, after, totalsOf(sheet));
  if (after.status !== "ready" || "debt" in after.sides) out.off.push(`sky-savings ${e.id}: a debt`);
}
console.log(JSON.stringify(out));
