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
const { skyExportEvents, tellSkyEvent } = await import("@/lib/sky-savings/export-events");
const { skySavingsSheet } = await import("@/components/protocol/sky-savings/sky-savings-sheet");
const { sheetMarkdown } = await import("@/lib/shared/sheet-markdown");
const { exact, skyTransition } = await import("@/lib/sky-savings/math");
const { formatExactDecimal } = await import("@/lib/utils/format");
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
      const of = new Map([[shape.id, previous]]);
      const said = tellSkyEvent(of)(shape, new Set());
      rows.push({
        kind: shape.context.data.eventType,
        page: drawn(skyEventBullets(shape.context.data, previous)),
        words: said.sentences,
      });
    }
});

// The position's copy has no Figures: its sentences hold those amounts in full.
const previousOf = new Map(
  events.map((e, i) => {
    const p = events[i - 1];
    return [e.id, p ? { ctx: p.context.data, timestamp: p.timestamp, blockNumber: p.blockNumber } : null];
  }),
);
const cut = skyExportEvents(events, (e) => events.indexOf(e) + 1, previousOf, new Set()).flatMap(({ n, sentences }) => {
  const c = events[n - 1].context.data;
  const t = skyTransition(c);
  const act = c.eventType === "self" ? [] : [t.usds, t.sharesDelta, t.sharesBefore, t.sharesAfter];
  return [...act, t.earnedAfter]
    .filter((v) => v !== 0n)
    .map((v) => formatExactDecimal(exact(v < 0n ? -v : v)))
    .filter((v) => !sentences.join(" ").includes(v))
    .map((v) => `${n}: ${v}`);
});

// Every amount an event's sentences round is in its Figures in full.
const lost = events.flatMap((e, i) => {
  const c = e.context.data;
  const p = i ? events[i - 1] : null;
  const previous = p && { ctx: p.context.data, timestamp: p.timestamp, blockNumber: p.blockNumber };
  const t = skyTransition(c);
  const since = previous ? t.earnedBefore - BigInt(previous.ctx.earnedAfter) : null;
  const coords = { block: e.blockNumber, txHash: e.txHash, holder: c.holder };
  const md = sheetMarkdown(skySavingsSheet({ c, coords, previous, sinceRaw: since || null })).join("\n");
  const moved = t.sharesDelta < 0n ? -t.sharesDelta : t.sharesDelta;
  const held = previous ? [t.sharesBefore, t.valueBefore, since, BigInt(previous.ctx.valueAfter)] : [];
  return [t.usds, moved, t.sharesAfter, t.valueAfter, t.earnedAfter, ...held]
    .filter((v) => v !== 0n)
    .map((v) => formatExactDecimal(exact(v < 0n ? -v : v)))
    .filter((v) => !md.includes(v))
    .map((v) => `${i + 1}: ${v}`);
});

// The panel's figures as they are drawn, with the raw amounts they state.
const panel = events.flatMap((e) => {
  const c = e.context.data;
  const t = skyTransition(c);
  const coords = { block: e.blockNumber, txHash: e.txHash, holder: c.holder };
  const raws = [...(t.sharesBefore > 0n ? [t.sharesBefore] : []), t.sharesAfter, t.earnedAfter];
  return skySavingsSheet({ c, coords, previous: null, sinceRaw: null }).panels[0].rows.map((r, i) => ({
    text: r.value.text,
    off: Math.abs(Number(r.value.text.replace(/ .*|,/g, "").replace("−", "-")) - Number(raws[i]) / 1e18),
  }));
});

// What each sentence prints, over every shape (ui-jobs 1322).
const all = [...new Set(rows.flatMap((r) => r.words))];
/** The share price keeps its decimals: it is no amount. */
const amounts = (s) => s.replace(/(at|share price rose to) \d+\.\d{6} USDS/g, "$1 the price");
const NUMBER = /−?\d[\d,]*(?:\.\d+)?/g;
const cents = (t) => Math.round(Number(t.replace(/,/g, "").replace("−", "-")) * 100);
/** The three figures a sentence adds up, and whether they do as printed. */
const sums = all.flatMap((s) => {
  const n = (re) => (re.exec(s)?.slice(1) ?? []).map(cents);
  const [b, m, t] = n(/event: (\S+) before, plus (\S+) since.* makes (\S+) USDS/);
  return t == null ? [] : [b + m === t];
});

process.stdout.write(
  JSON.stringify({
    count: rows.length,
    kinds: [...new Set(rows.map((r) => r.kind))].sort(),
    empty: rows.filter((r) => r.page.length === 0 || r.page.some((s) => !s)).length,
    zeros: all.filter((s) => /(^|[^\d.,])−?0\.0+(?!\d)/.test(s)).slice(0, 3),
    long: all
      .filter((s) =>
        (amounts(s).match(NUMBER) ?? []).some((t) => /[1-9][\d,]*\.\d{3,}/.test(t.replace(/^−?0\..*/, ""))),
      )
      .slice(0, 3),
    lost,
    panel,
    sums: sums.length,
    wrong: sums.filter((ok) => !ok).length,
    apart: all.filter((s) => /^Interest earned since the first event stood at/.test(s)).length,
    // From and to are both given unless they print the same.
    still: all.filter((s) => / from (\\S+) to \\1 /.test(s)).slice(0, 3),
    ended: all.filter((s) => /The balance (grew|fell) to/.test(s)).length,
    cut,
    differ: rows.filter((r) => JSON.stringify(r.page) !== JSON.stringify(r.words)).slice(0, 3),
  }),
);
