// The sentences fx-export-words.test.mjs compares: each recorded event's as
// its card draws them and as the exports word them
// (scripts/verify/fixtures/fx-flows.json). Run through tsx.
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const h = React.createElement;
const { buildFxTimeline } = await import("@/lib/sources/api/fx-timeline");
const { FxEventExplainer } = await import("@/components/protocol/fx/fx-event-explainer");
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { FxFixtureReadsProvider } = await import("@/lib/fx/fixture-reads");
const { InSentence } = await import("@/components/shared/in-sentence");
const { fxEventClauses } = await import("@/lib/fx/event-sentences");
const { clauseWords, sentenceWords, tidyLine } = await import("@/lib/shared/sentence-words");

const FILE = JSON.parse(readFileSync("scripts/verify/fixtures/fx-flows.json", "utf8")).fixtures;
const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'" };
/** The page's bullets, one string each. */
const drawn = (el) =>
  renderToStaticMarkup(el)
    .split(/<span class="shrink-0">•<\/span>/)
    .slice(1)
    .map((s) => tidyLine(s.replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot|#x27);/g, (_, k) => ENTITY[k])));

const rows = [];
for (const f of FILE) {
  const { events } = buildFxTimeline(f.resp);
  const peers = new Map();
  for (const e of events)
    if (e.context.data.eventType === "tickRebalance") peers.set(e.blockNumber, (peers.get(e.blockNumber) ?? 0) + 1);
  // With the page's reads, and with none of them answered.
  for (const reads of [f.reads, {}])
    for (const e of events) {
      const row = {
        ctx: e.context.data,
        txHash: e.txHash,
        blockNumber: e.blockNumber,
        blockPeers: peers.get(e.blockNumber),
      };
      rows.push({
        id: `${f.pool}-${f.id} block ${e.blockNumber} ${row.ctx.eventType}${reads === f.reads ? "" : ", unread"}`,
        page: drawn(
          h(
            PageFixtureProvider,
            { value: { name: "fx" } },
            h(FxFixtureReadsProvider, { value: { reads } }, h(InSentence, null, h(FxEventExplainer, row))),
          ),
        ),
        words: clauseWords(fxEventClauses(row, { value: { reads }, settled: true })),
      });
    }
}
// The file holds no change of owner: one made from the first event.
const moved = (() => {
  const { events } = buildFxTimeline(FILE[0].resp);
  const [e] = events;
  const to = `0x${"ab".repeat(20)}`;
  const from = `0x${"cd".repeat(20)}`;
  const row = {
    ctx: { ...e.context.data, eventType: "transfer", transferFrom: from, transferTo: to },
    txHash: e.txHash,
    blockNumber: e.blockNumber,
  };
  return {
    page: drawn(h(InSentence, null, h(FxEventExplainer, row))),
    words: clauseWords(fxEventClauses(row, { value: null, settled: true })),
  };
})();
const Drawn = () => "words of its own";
process.stdout.write(
  JSON.stringify({
    kinds: [...new Set(rows.map((r) => r.id.split(" ").at(3).replace(",", "")))],
    count: rows.length,
    empty: rows.filter((r) => r.page.length === 0).map((r) => r.id),
    differ: rows.filter((r) => JSON.stringify(r.page) !== JSON.stringify(r.words)).slice(0, 3),
    moved,
    opaque: sentenceWords(h("p", null, "It holds ", h(Drawn), ".")),
  }),
);
