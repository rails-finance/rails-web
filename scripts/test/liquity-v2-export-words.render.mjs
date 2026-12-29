// The sentences liquity-v2-export-words.test.mjs compares: each fixture event's
// as its card draws them and as the copy words them. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { headSays } from "./export-words.mjs";

globalThis.React = React;
const h = React.createElement;
const { LiquityExplainerTeaser, LiquityEventExplainer } = await import(
  "@/components/protocol/liquity/liquity-event-explainer"
);
const { claimSentences } = await import("@/components/protocol/liquity-family/coll-surplus-claim-words");
const { InSentence } = await import("@/components/shared/in-sentence");
const { liquityEventProseHeld } = await import("@/lib/liquity/event-prose-held");
const { isGroupedExplanation } = await import("@/components/protocol/liquity/liquity-event-explainer");
const { troveExportEvents, troveExportUnread } = await import("@/lib/liquity/trove-export-events");
const { liquityTroveHistory } = await import("@/lib/liquity/event-prose-position");
const { liquityFlowTimeline, liquityFocusEvents, liquityV2FlowEvents } = await import("@/lib/shared/liquity-flows");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");
const { collSurplusClaimEvent } = await import("@/lib/shared/liquity-coll-surplus-claim");
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { tidyLine } = await import("@/lib/shared/sentence-words");
const { CollSurplusCtx } = await import("@/components/protocol/liquity-family/coll-surplus-context");
const { LiquityEventCard } = await import("@/components/protocol/liquity/liquity-event-card");
const { liquityHeadSpec } = await import("@/components/protocol/liquity/liquity-head");
const { liquityT1Caption, liquityT1Words } = await import("@/lib/liquity/event-prose");

const DIR = "scripts/fixtures/liquity-v2-trove-page/";
const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'" };
const text = (html) => tidyLine(html.replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot|#x27);/g, (_, k) => ENTITY[k]));
const markup = (el) => renderToStaticMarkup(h(PageFixtureProvider, { value: { name: "v2" } }, h(InSentence, null, el)));
/** The teaser, then the bullets under it. */
const drawn = (first, body) => [
  ...(first ? [text(markup(first))] : []),
  ...(body
    ? markup(body)
        .split(/<span[^>]*>•<\/span>/)
        .slice(1)
        .map((s) => text(s.replace(/<h4[\s\S]*$/, "")))
    : []),
];

const rows = [];
const unread = [];
const surplus = [];
const kinds = new Set();
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const saved = JSON.parse(readFileSync(DIR + f, "utf8"));
  const base = saved.base ? JSON.parse(readFileSync(`${DIR}${saved.base}.json`, "utf8")) : null;
  const newest = saved.timeline?.events ?? [];
  const has = new Set(newest.map((e) => e.id));
  const events = liquityTroveHistory([...newest, ...(base?.timeline.events ?? []).filter((e) => !has.has(e.id))]);
  if (events.length === 0) continue;
  const flowEvents = liquityV2FlowEvents(events);
  const timeline = liquityFlowTimeline(flowEvents, {
    collSymbol: saved.collateralType,
    debtSymbol: "BOLD",
    surplusClaimed: false,
    now: events.at(-1).timestamp + 86_400,
    live: null,
  });
  const model = buildFlowModel(timeline);
  const focus = liquityFocusEvents(flowEvents, { collSymbol: saved.collateralType, debtSymbol: "BOLD" });
  const prices = (saved.prices ?? base?.prices)?.data;
  const currentPrice = prices?.[saved.collateralType.toLowerCase()];
  // With the page's replay, and before it is worked out.
  for (const held of [
    { model, events: focus, currentPrice, shutdownAt: null },
    { model: null, currentPrice: undefined, shutdownAt: null },
  ])
    events.forEach((event, i) => {
      kinds.add(event.context.data.operation);
      if (event.context.data.liquidation?.collSurplus > 0) surplus.push(surplusSaid(event));
      const prose = liquityEventProseHeld(event, events[i - 1], null, held);
      const at = {
        prose,
        ctx: event.context.data,
        coords: { txHash: event.txHash, blockNumber: event.blockNumber },
        eventId: event.id,
      };
      const upTo = events.slice(0, i + 1);
      // The page's read of the surplus is in, unclaimed.
      const [said] = troveExportEvents(upTo, () => i + 1, held, { creditTx: event.txHash, claimed: null }).slice(-1);
      const [out] = troveExportEvents(upTo, () => i + 1, held, null).slice(-1);
      if (out.sentences.length !== said.sentences.length)
        unread.push({
          left: said.sentences.filter((s) => !out.sentences.includes(s)),
          head: troveExportUnread([event], null, true),
        });
      rows.push({
        id: `${f} ${i + 1} ${event.context.data.operation}${held.model ? "" : ", no replay"}`,
        page: drawn(isGroupedExplanation(prose) ? null : h(LiquityExplainerTeaser, at), h(LiquityEventExplainer, at)),
        words: said.sentences,
      });
    });
}

/** A liquidation's surplus on its card, by its claim: claimed, unclaimed and not read. */
function surplusSaid(event) {
  return [{ timestamp: 1_797_500_000 }, null, undefined].map((claimed) => {
    const { txHash, blockNumber } = event;
    const ctx = event.context.data;
    const value = claimed === undefined ? null : { creditTx: txHash, claimed };
    const caption = liquityT1Caption(liquityT1Words(ctx, { surplusClaimed: claimed }));
    const card = h(CollSurplusCtx.Provider, { value }, h(LiquityEventCard, { event }));
    const held = { model: null, shutdownAt: null };
    return {
      caption,
      headed: headSays(card, caption),
      chip: liquityHeadSpec(ctx, { txHash, blockNumber }, claimed).surplus.word,
      said: liquityEventProseHeld(event, undefined, claimed, held)
        .L4.map((s) => s.text)
        .join(" "),
    };
  });
}

/** A claim of a surplus, alone and with another Trove's. */
const claims = ["4220300000000000000", "6220300000000000000"].map((paidRaw) => {
  const event = collSurplusClaimEvent({
    source: {
      surplus: 4.2203,
      surplusRaw: "4220300000000000000",
      decimals: 18,
      pool: `0x${"cc".repeat(20)}`,
      claimed: { txHash: `0x${"ab".repeat(32)}`, block: 24_100_000, timestamp: 1_797_500_000, paidRaw, price: 1470 },
    },
    family: "liquity-v2",
    protocolName: "Liquity V2",
    chainId: 1,
    symbol: "WETH",
    owner: `0x${"cd".repeat(20)}`,
    creditTx: `0x${"ef".repeat(32)}`,
    creditKind: "liquidation",
    creditAt: 1_797_400_000,
  });
  const [said] = troveExportEvents([event], () => 1, { model: null, shutdownAt: null }, null);
  return { page: claimSentences(event).map((x) => text(markup(x))), words: said.sentences };
});

process.stdout.write(
  JSON.stringify({
    count: rows.length,
    kinds: [...kinds],
    empty: rows.filter((r) => r.page.length === 0).map((r) => r.id),
    differ: rows.filter((r) => JSON.stringify(r.page) !== JSON.stringify(r.words)).slice(0, 3),
    claims,
    unread,
    surplus,
    heads: [troveExportUnread([], null, true), troveExportUnread([], null, false)],
    other: troveExportEvents(
      [{ id: "x", timestamp: 1, txHash: "0x1", actionLabel: "Vote", context: { protocol: "other", data: {} } }],
      () => 1,
      { model: null, shutdownAt: null },
      null,
    ),
  }),
);
