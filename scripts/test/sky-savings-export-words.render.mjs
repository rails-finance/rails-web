// The sentences sky-savings-export-words.test.mjs compares: each fixture event's
// as its card draws them and as the copy words them, over each previous event
// and each shape the words turn on. Run through tsx.
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const h = React.createElement;
const { ProseExplainer } = await import("@/lib/shared/explainer-prose");
const { InSentence } = await import("@/components/shared/in-sentence");
const { skyEventBullets } = await import("@/lib/sky-savings/explainer-clauses");
const { skyExportEvents } = await import("@/lib/sky-savings/export-events");
const { tidyLine } = await import("@/lib/shared/sentence-words");

const { timeline } = JSON.parse(readFileSync("scripts/fixtures/sky-savings-position-page/sample.json", "utf8"));
const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'" };
const text = (html) => tidyLine(html.replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot|#x27);/g, (_, k) => ENTITY[k]));
/** Each bullet as the card draws it. */
const drawn = (items) =>
  items.map((b) => text(renderToStaticMarkup(h(InSentence, null, h(ProseExplainer, { items: [b] }))).replace("•", "")));

const OTHER = `0x${"9".repeat(40)}`;
const as = (e, data) => ({ ...e, context: { ...e.context, data: { ...e.context.data, ...data } } });
const less = (v, by) => (BigInt(v) - BigInt(by)).toString();
/** As recorded; with another address on either end; with a code; with a wei of rounding; from an empty balance. */
const shapes = (e) => {
  const c = e.context.data;
  return [
    e,
    as(e, { counterparty: OTHER, actor: OTHER }),
    as(e, { counterparty: null }),
    as(e, { referral: 0 }),
    as(e, { earnedAfter: less(c.earnedAfter, 1) }),
    as(e, { earnedAfter: "-1" }),
    as(e, { earnedAfter: "5" }),
    as(e, { sharesAfter: c.sharesDelta, valueAfter: c.usds }),
  ];
};

const rows = [];
const events = [...timeline.data.events].sort((a, b) => a.blockNumber - b.blockNumber);
events.forEach((e, i) => {
  const p = events[Math.max(0, i - 1)];
  const at = { ctx: p.context.data, timestamp: p.timestamp, blockNumber: p.blockNumber };
  const changes = (count) => ({ ...at, rateChanges: { count, from: "0.040000", to: "0.045000" } });
  for (const shape of shapes(e))
    for (const previous of [null, undefined, at, changes(1), changes(3)]) {
      const [said] = skyExportEvents([shape], () => 1, new Map([[shape.id, previous]]), new Set());
      rows.push({
        kind: shape.context.data.eventType,
        page: drawn(skyEventBullets(shape.context.data, previous)),
        words: said.sentences,
      });
    }
});

process.stdout.write(
  JSON.stringify({
    count: rows.length,
    kinds: [...new Set(rows.map((r) => r.kind))].sort(),
    empty: rows.filter((r) => r.page.length === 0 || r.page.some((s) => !s)).length,
    differ: rows.filter((r) => JSON.stringify(r.page) !== JSON.stringify(r.words)).slice(0, 3),
  }),
);
