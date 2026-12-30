// The states fx-position-page.test.mjs reads: what the pool moved, worked out
// from the flows replay of the recorded positions
// (scripts/verify/fixtures/fx-flows.json) beside the same totals from the reads
// at the ends of each quiet stretch, the note's lines, the strip's marks, the
// LTV's tip, the export and the fixture switch. Run through tsx, because the
// components import through `@/`.
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { buildFxTimeline } = await import("@/lib/sources/api/fx-timeline");
const { fxFlowMarks, fxFlowReplay, fxFlowRows, fxFlowTimeline, fxPricing, replayFx } = await import("@/lib/fx/flows");
const { fxPoolMoved } = await import("@/lib/fx/pool-moved");
const { fxRebalanceCost } = await import("@/lib/fx/rebalance-cost");
const { fxLifeOf } = await import("@/lib/fx/life");
const { fxPositionToMarkdown } = await import("@/lib/fx/position-to-markdown");
const { FX_FIXTURE_NAMES, fxFixturePath, readFxFixture } = await import("@/lib/fx/position-page-fixture");
const { FxFundingLine, FxHolderLine, FxPoolMovedLine } = await import("@/components/protocol/fx/fx-overview-lines");
const { FxRebalanceCostLine } = await import("@/components/protocol/fx/fx-rebalance-cost-line");
const { useFxSheet } = await import("@/components/protocol/fx/fx-sheet");
const { SheetCollectContext, mergeGroupSheet } = await import("@/components/shared/group-sheet");
const { FxSocializedReadsContext } = await import("@/lib/fx/socialized-reads");
const { FxOverview } = await import("@/components/protocol/fx/fx-first-view");

const h = React.createElement;
const text = (el) =>
  renderToStaticMarkup(el)
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/\s+/g, " ");
const FILE = JSON.parse(readFileSync("scripts/verify/fixtures/fx-flows.json", "utf8")).fixtures;
const wad = (s) => Number(s) / 1e18;

const replayed = (f, events) =>
  replayFx(fxFlowRows(events), f.reads, {
    normalizes: f.pool === "wsteth",
  });

/** The totals from the pool's reads at the ends of each stretch between two of
 *  the position's transactions, the last one ending at the settled read, with
 *  the collateral that left inside a transaction beyond what its owner moved. */
function byStretch(f, rows, settled) {
  const own = [...new Set(rows.filter((r) => r.kind === "operate" || r.kind === "liquidation").map((r) => r.block))];
  const read = (b) => f.reads[String(b)] && { c: wad(f.reads[String(b)].colls), d: wad(f.reads[String(b)].debts) };
  const after = (b) => {
    const r = rows.filter((x) => x.block === b && x.collAfter != null).at(-1);
    return r ? { c: r.collAfter, d: r.debtAfter } : read(b);
  };
  const before = (b) => {
    const r = rows.find((x) => x.block === b && x.collBefore != null);
    return r ? { c: r.collBefore, d: r.debtBefore } : read(b - 1);
  };
  let collateral = 0;
  let debt = 0;
  own.forEach((b, i) => {
    const from = after(b);
    const to = i + 1 < own.length ? before(own[i + 1]) : { c: settled.colls, d: settled.debts };
    collateral += from.c - to.c;
    debt += to.d - from.d;
    const at = rows.filter((r) => r.block === b);
    if (!at.every((r) => r.kind === "operate")) return;
    const rate = f.pool === "wsteth" ? wad(f.reads[String(b)].rate) : 1;
    collateral += before(b).c - from.c + at.reduce((t, r) => t + r.collMoved * rate, 0);
  });
  return { collateral, debt };
}

/** Blocks holding a rebalance and a redemption or a liquidation. */
const shared = (replayed) => {
  const kinds = Map.groupBy(
    replayed.filter((x) => x.row.kind !== "operate"),
    (x) => x.row.block,
  );
  return [...kinds.values()].filter((g) => {
    const k = new Set(g.map((x) => x.row.kind));
    return k.has("rebalance") && k.size > 1;
  }).length;
};

const totals = {};
const costs = {};
const marks = {};
for (const f of FILE) {
  const { position, events } = buildFxTimeline(f.resp);
  const rows = fxFlowRows(events);
  const r = replayed(f, events);
  const m = fxPoolMoved(r.replayed, position.status === "open" ? position.settled : null);
  totals[f.name] = { replay: m, stretches: byStretch(f, rows, position.settled) };
  const cost = fxRebalanceCost(r.replayed, f.reads);
  const bare = Object.fromEntries(Object.entries(f.reads).map(([k, x]) => [k, { ...x, rebalanceBonus: null }]));
  costs[f.name] = {
    cost,
    words: cost && text(h(FxRebalanceCostLine, { cost, pool: f.pool })),
    receipts:
      cost && (renderToStaticMarkup(h(FxRebalanceCostLine, { cost, pool: f.pool })).match(/data-prov/g) ?? []).length,
    mixed: fxRebalanceCost(
      [
        ...r.replayed,
        ...r.replayed
          .filter((x) => x.row.kind === "rebalance")
          .map((x) => ({ ...x, row: { ...x.row, kind: "redemption" } })),
      ],
      f.reads,
    ),
    shared: shared(r.replayed),
    unread: fxRebalanceCost(r.replayed, bare),
    rebalances: r.replayed.filter((x) => x.row.kind === "rebalance").length,
  };
  if (f.name !== "redemptions") continue;
  const rp = fxFlowReplay(r.replayed);
  const last = r.replayed.at(-1).row;
  const own = r.replayed.filter((x) => x.row.kind === "operate").map((x) => x.row);
  const whole = fxFlowTimeline(rp, { collSymbol: "stETH", now: f.now ?? 1_791_000_000, open: true, live: f.live });
  const some = fxFlowMarks(rp, new Set(own.map((x) => x.id)), "stETH");
  const one = fxFlowMarks(rp, new Set([last.id]), "stETH");
  const same = whole.days.find((d) => d.day === one.days[0].day);
  marks.days = some.days.map((d) => d.day);
  marks.ownDays = [...new Set(own.map((x) => Math.floor(x.ts / 86_400)))];
  marks.count = [some.totalEvents, own.length];
  marks.balances = [one.days[0].balances, same.balances];
  marks.none = fxFlowMarks(rp, new Set(), "stETH");
  const { life } = fxLifeOf(events, position.status);
  marks.halfSettled = [
    fxPoolMoved(r.replayed, { ...position.settled, colls: null }),
    fxPoolMoved(r.replayed, { ...position.settled, debts: null }),
  ];
  marks.life = [
    m,
    fxPoolMoved(r.replayed, position.settled, life.from),
    fxPoolMoved(
      r.replayed.filter((x) => x.row.ts < life.from),
      null,
    ),
  ];
}

const line = (read, since = "loan") => text(h(FxPoolMovedLine, { read, symbol: "stETH", since }));
const terms = { collateral: [], cleared: [], added: [] };
const moved = { collateral: 0.728, cleared: 1713.04, added: 5.75, terms };
const lines = {
  all: line({ moved }),
  last: line({ moved }, "last-loan"),
  whole: line({ moved: { ...moved, added: 0 } }, "whole"),
  one: line({ moved: { collateral: 0.728, cleared: 0, added: 0, terms } }),
  none: line({ moved: { collateral: 0, cleared: 0, added: 0, terms } }),
  failed: line("failed"),
  mismatch: line("mismatch"),
  unsettled: line("unsettled"),
  reading: line("reading"),
  funding: text(h(FxFundingLine, { rate: 0.0434, pool: "wsteth", block: 26_100_000, colls: 2, symbol: "stETH" })),
  noFunding: text(h(FxFundingLine, { rate: 0, pool: "wsteth", block: 26_100_000, colls: 2, symbol: "stETH" })),
  held: text(h(FxHolderLine, { holder: { owner: "0x" + "a".repeat(40), since: 1_750_000_000, openedBy: null } })),
  heldOpened: text(
    h(FxHolderLine, {
      holder: { owner: "0x" + "a".repeat(40), since: 1_750_000_000, openedBy: "0x" + "b".repeat(40) },
    }),
  ),
};

// The fixture switch, and the page's overview from the "sample" file.
const cwd = process.cwd();
const dev = { NODE_ENV: "development" };
const fixtures = {};
for (const name of FX_FIXTURE_NAMES) {
  const file = fxFixturePath(name, dev, cwd);
  const { slug } = JSON.parse(readFileSync(file, "utf8"));
  const f = await readFxFixture(file, slug);
  fixtures[name] = { status: f.position.status, events: f.events.length, other: await readFxFixture(file, "wbtc-1") };
}
const sample = await readFxFixture(fxFixturePath("sample", dev, cwd), "wsteth-243");
const px = sample.reads.reads[String(sample.position.settled.block)];
const overview = (prices) =>
  text(
    h(FxOverview, {
      v: sample.position,
      events: sample.events,
      historyComplete: true,
      flowRows: null,
      flowsPending: false,
      priceAssets: [],
      menu: null,
      moreNotes: h("p", null, "A line of the page's."),
      reads: { terms: { settled: true, value: sample.reads.terms }, prices: { settled: true, value: prices } },
    }),
  );
const md = (m) =>
  fxPositionToMarkdown({ view: sample.position, events: sample.events, moved: m, generatedAt: new Date(0) });

/** The "unpriced" file's flows: its event with no price near it, a day after
 *  it and four days after it, and a last row with no price today. */
const unpriced = await (async () => {
  const f = await readFxFixture(fxFixturePath("unpriced", dev, cwd), "wsteth-249");
  const rows = fxFlowRows(f.events);
  const at = rows.findIndex((r) => r.price == null && r.kind === "operate");
  const DAY = 86_400;
  const run = (list, live = { price: 3000 }, days = 0) => {
    const r = replayFx(list, f.reads.reads, { normalizes: true });
    const rp = fxFlowReplay(r.replayed);
    const t = fxFlowTimeline(rp, { collSymbol: "stETH", now: rows.at(-1).ts + days * DAY, open: true, live });
    const x = rp.replayed[at];
    return { from: x.priceFrom, price: x.price, near: x.near ?? null, t, pricing: fxPricing(rp) };
  };
  // The row before it moved to `days` before or after the event.
  const beside = (days) => rows.map((r, i) => (i === at - 1 ? { ...r, ts: rows[at].ts + days * DAY } : r));
  const none = run(rows);
  const legs = none.t.days.flatMap((d) => d.legs ?? []).filter((l) => l.usd == null);
  const pick = ({ from, price, near }) => [from, price, near == null ? null : near - Math.floor(rows[at].ts / DAY)];
  return {
    none: pick(none),
    pricing: none.pricing,
    legs: legs.map((l) => l.symbol),
    stands: none.t.priceStands.coll.map(([d, n]) => [d - Math.floor(rows[at].ts / DAY), n]),
    why: none.t.days.flatMap((d) => d.unsure ?? []).map((u) => u.why),
    before: pick(run(beside(-4))),
    beforePrice: rows[at - 1].price,
    far: pick(run(beside(-8))),
    today: [3, 9].map((days) => {
      const { live, todayPrices } = run(rows, { price: null }, days).t;
      return {
        priced: todayPrices.coll != null,
        unpriced: live.assets[0].unpriced ?? false,
        why: live.unsure?.[0].why,
      };
    }),
  };
})();

/** A rebalance run's member sheets: closed cards inside a group's collector,
 *  on the page's read of the pool's events. */
const RUN = sample.events.filter((e) => e.context.data.eventType === "tickRebalance").slice(0, 4);
const memberSheet = (e, { reads, collect, peers }) => {
  let out;
  const Row = () => {
    out = useFxSheet({
      ctx: e.context.data,
      txHash: e.txHash,
      blockNumber: e.blockNumber,
      normalizedSymbol: "stETH",
      active: false,
      ...peers,
    });
    return null;
  };
  renderToStaticMarkup(
    h(
      SheetCollectContext.Provider,
      { value: collect ? () => () => {} : null },
      h(FxSocializedReadsContext.Provider, { value: { reads, leads: new Set() } }, h(Row)),
    ),
  );
  return out;
};
const run = [...RUN].sort((a, b) => a.blockNumber - b.blockNumber);
const card = (e, i) => ({
  id: e.id,
  timestamp: e.timestamp,
  blockNumber: e.blockNumber,
  number: i + 1,
  sheet: memberSheet(e, { reads: sample.reads.reads, collect: true }),
});
const last = sample.reads.reads[String(run.at(-1).blockNumber)];
const group = mergeGroupSheet(run.map(card), "Rebalance");
// Two members in one block, each carrying the block's move.
const figures = (s) =>
  s?.sides.map((x) => ({
    before: Number(x.before?.amount.value?.replace(/,/g, "") ?? NaN),
    after: Number(x.totalAmount.value.replace(/,/g, "")),
    rows: x.rows.map((r) => [r.move?.amount ?? null, r.label]),
    text: [x.before?.amount.text, x.totalAmount.text, ...x.rows.map((r) => r.amount?.text)],
  }));
const runSheet = {
  one: figures(mergeGroupSheet([card(run[0], 0)], "Rebalance")),
  sharedBlock: figures(mergeGroupSheet([card(run[0], 0), card({ ...run[0], id: `${run[0].id}-b` }, 1)], "Rebalance")),
  members: run.length,
  after: group?.sides.map((s) => Number(s.totalAmount.value.replace(/,/g, ""))),
  read: [wad(last.colls), wad(last.debts)],
  panels: group?.panels.map((p) => p.panel),
  alone: memberSheet(run[0], { reads: sample.reads.reads, collect: false }),
  unread: memberSheet(run[0], { reads: {}, collect: true }),
  // One rebalance alone in its block, two of them in it, and one beside a move of the owner's.
  words: Object.fromEntries(
    Object.entries({
      single: { blockPeers: 1, blockEvents: 1 },
      rebalances: { blockPeers: 2, blockEvents: 2 },
      mixed: { blockPeers: 1, blockEvents: 2 },
    }).map(([k, peers]) => {
      const s = memberSheet(run[0], { reads: sample.reads.reads, collect: true, peers });
      return [
        k,
        {
          sides: s.sides.map((x) => [x.before?.label, x.after ?? null, x.rows.map((r) => r.label)]),
          levels: s.levelsOf ?? null,
          said: JSON.stringify([s.sides, s.panels], (key, v) => (key === "node" ? undefined : v)).match(
            /[^"]*this (event|transaction)[^"]*/gi,
          ),
          tx: s.tx,
        },
      ];
    }),
  ),
};

process.stdout.write(
  JSON.stringify({
    totals,
    costs,
    marks,
    lines,
    fixtures,
    runSheet,
    unpriced,
    off: [fxFixturePath("sample", { NODE_ENV: "production" }, cwd), fxFixturePath("other", dev, cwd)],
    overview: { top: overview({ ...px, ticksAbove: 0 }), above: overview(px), unread: overview(null) },
    markdown: { read: md(moved), unread: md(null) },
  }),
);
