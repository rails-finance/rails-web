// The sentences alchemix-export-words.test.mjs compares: each saved Alchemist,
// V2 and Transmuter card's as it draws them and as the copy words them, with
// and without the figures the wording turns on. Run through tsx.
import { readFileSync } from "node:fs";
import { drawnBullets, drawnText, h, headSays, report } from "./export-words.mjs";

const { AlchemixEventExplainer } = await import("@/components/protocol/alchemix/alchemix-event-explainer");
const { AlchemixEventCard } = await import("@/components/protocol/alchemix/alchemix-event-card");
const { AlchemixV2EventCard } = await import("@/components/protocol/alchemix/v2-event-card");
const { TransmuterEventCard } = await import("@/components/protocol/alchemix/transmuter-event-card");
const { alchemixExplainerTeaser } = await import("@/lib/alchemix/card-clauses");
const { alchemixCardProse } = await import("@/lib/alchemix/card-prose");
const { alchemistExportEvents, alchemixV2ExportEvents, transmuterExportEvents } = await import(
  "@/lib/alchemix/export-events"
);
const R = await import("@/lib/alchemix/readings-before");
const { repaysAsRun } = await import("@/lib/alchemix/repay-credit");
const { splitRidingTransfers, withRiders, logIndexOf } = await import("@/lib/alchemix/riding-transfers");
const { transmuterEarlyClaim } = await import("@/lib/alchemix/transmuter-early-claim");
const { transmuterExplainerLines } = await import("@/lib/alchemix/transmuter-lines");
const { movedAmount, v2Sentence } = await import("@/lib/alchemix/v2-lines");
const { groupEventsByTx } = await import("@/lib/shared/explainer-prose");
const { isAlchemistEvent } = await import("@/lib/shared/types/event-shape");

const json = (file) => JSON.parse(readFileSync(`scripts/${file}`, "utf8"));
const pages = [
  ...["sample", "closed", "reopened", "repaid"].map((name) => {
    const f = json(`fixtures/alchemix-position-page/${name}.json`);
    const c = f.position.figures.collateral;
    return { name, mytSymbol: c.mytSymbol, unit: c.underlying, events: f.timeline.events };
  }),
  ...json("verify/fixtures/alchemix-flows.json").fixtures.map((f) => ({
    ...f,
    unit: { symbol: f.underlyingSymbol, decimals: f.underlyingDecimals },
  })),
];
const byTime = (a, b) => a.blockNumber - b.blockNumber || logIndexOf(a) - logIndexOf(b);
const numbered = (events) => (e) => events.indexOf(e) + 1;

/** A transaction's events are one card; a market's row is its own. */
function cardsOf(events) {
  const out = [];
  for (const e of events) {
    const last = out.at(-1);
    const own = (x) => x.context.data.scope !== "line";
    if (last && own(e) && own(last[0]) && last[0].txHash === e.txHash) last.push(e);
    else out.push([e]);
  }
  return out;
}

const rows = [];
/** `around` is what the page's contexts hold; `drawn` the bullets a card draws. */
function compare(name, cards, copyOf, pageOf) {
  for (const card of cards) {
    const said = copyOf(card);
    const { page, card: el, kind } = pageOf(card);
    rows.push({
      id: `${name} ${card[0].id}`,
      kind,
      page,
      words: said.sentences,
      title: said.title,
      el,
      n: card.length,
    });
  }
}

for (const { name, mytSymbol, unit, events: served } of pages) {
  const all = repaysAsRun(served.filter(isAlchemistEvent)).sort(byTime);
  const siblingsByTx = groupEventsByTx(all);
  const { drawn, ridersByTx } = splitRidingTransfers(all, (e) => e.context.data.scope === "position");
  // As the page holds them; with no reading before; with the vault's asset not named.
  for (const [shape, before, u] of [
    ["", R.readingsBefore(all), unit],
    ["no reading before", new Map(), unit],
    ["asset not named", R.readingsBefore(all), null],
  ]) {
    const held = {
      ...{ mytSymbol, siblingsByTx, ridersByTx, beforeByBlock: before, underlyingUnit: u },
      ...{ underlyingDecimals: u?.decimals ?? null, lineBlocks: R.lineEventBlocks(all) },
    };
    compare(
      `${name} ${shape}`,
      cardsOf(drawn),
      (card) => alchemistExportEvents(card, () => 1, held, new Set())[0],
      (card) => {
        const legs = withRiders(card, ridersByTx);
        const siblings = siblingsByTx.get(legs[0].txHash);
        const prose = alchemixCardProse(legs[0], {
          ...{ mytSymbol, underlyingDecimals: held.underlyingDecimals, unit: u },
          before: before.get(legs[0].context.data.stateAtBlockFromReading?.blockNumber) ?? null,
          lineEventInBlock: held.lineBlocks.has(legs[0].blockNumber),
        });
        const within = [
          [R.AlchemixReadingsBeforeContext, before],
          [R.AlchemixLineEventBlocksContext, held.lineBlocks],
          [R.AlchemixUnderlyingContext, u],
        ];
        return {
          kind: legs.map((l) => l.context.data.eventType).join("+"),
          page: drawnBullets(
            h(AlchemixEventExplainer, { legs, siblings, prose, skipLead: true }),
            alchemixExplainerTeaser(legs, siblings, prose),
          ),
          card: within.reduceRight(
            (inner, [C, value]) => h(C.Provider, { value }, inner),
            h(AlchemixEventCard, { legs, siblings, mytSymbol, underlyingDecimals: held.underlyingDecimals }),
          ),
        };
      },
    );
  }
}

for (const name of ["sample", "position"]) {
  const events = json(`fixtures/alchemix-v2-position-page/${name}.json`).position.events.sort(byTime);
  compare(
    `v2 ${name}`,
    events.map((e) => [e]),
    ([e]) => alchemixV2ExportEvents([e], () => 1)[0],
    ([e]) => {
      const page = [v2Sentence(e, movedAmount(e.context.data))].map((s) => drawnText(s));
      return { kind: `v2 ${e.context.data.eventType}`, page, card: h(AlchemixV2EventCard, { event: e }) };
    },
  );
}

for (const name of ["sample", "position"]) {
  const { position } = json(`fixtures/transmuter-position-page/${name}.json`);
  const all = position.events.sort(byTime);
  const { drawn, ridersByTx } = splitRidingTransfers(all, () => true);
  const mytSymbol = position.claim?.claimed?.symbol ?? position.mytSymbol ?? "vault shares";
  for (const early of [transmuterEarlyClaim(position), null])
    compare(
      `transmuter ${name}`,
      cardsOf(drawn),
      (card) => transmuterExportEvents(card, () => 1, { mytSymbol, ridersByTx, early })[0],
      (card) => {
        const legs = withRiders(card, ridersByTx);
        const claim = legs.some((l) => l.context.data.eventType === "transmuter_position_claimed");
        return {
          kind: legs.map((l) => l.context.data.eventType).join("+"),
          page: transmuterExplainerLines(legs, mytSymbol, claim ? early : null).map((s) => drawnText(s)),
          card: h(TransmuterEventCard, { legs, mytSymbol, early }),
        };
      },
    );
}

/** The numbers of an event the timeline does not number. */
const unnumbered = alchemixV2ExportEvents(pages.flatMap((p) => p.events).slice(0, 1), () => 0).map((e) => [
  e.n,
  e.last ?? null,
]);

// One entry a card, under its events' numbers, a card at the cut whole.
const long = pages.flatMap((p) => repaysAsRun(p.events.filter(isAlchemistEvent)).sort(byTime)).slice(0, 200);
const spans = Array.from({ length: 40 }, (_, i) => {
  const events = long.slice(0, 60 + i);
  const told = alchemistExportEvents(
    events,
    numbered(events),
    {
      ...{ mytSymbol: "mixUSDC", underlyingDecimals: 6, siblingsByTx: groupEventsByTx(events), ridersByTx: new Map() },
      ...{ beforeByBlock: new Map(), underlyingUnit: null, lineBlocks: new Set() },
    },
    new Set(),
  );
  return { events: events.length, told: told.map(({ n, last }) => [n, last ?? n]) };
});

report(
  rows.map(({ el: _, ...r }) => r),
  {
    several: rows.filter((r) => r.n > 1).length,
    unnamed: rows.filter((r) => !headSays(r.el, r.title)).map((r) => `${r.id}: ${r.title}`),
    spans,
    unnumbered,
  },
);
