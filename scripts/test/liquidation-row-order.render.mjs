// Run by scripts/test/liquidation-row-order.test.mjs through tsx: the saved
// liquidation of each Trove family, Polaris and LlamaLend as a timeline row,
// groups that sum several liquidations, and which of the Trove families' groups
// would take one. Prints them as JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const h = React.createElement;
const { InTimeline } = await import("./spine-flank-caption.providers.tsx");
const { timelineRow } = await import("./timeline-row-name.mjs");
const { SpineColumn } = await import("@/components/shared/spine-column");
const saved = (at) => JSON.parse(readFileSync(new URL(`../fixtures/${at}.json`, import.meta.url), "utf8"));
const row = (node) => timelineRow(renderToStaticMarkup(h(InTimeline, null, node)));
const isLiquidation = ({ context: { data: d } }) => [d.eventType, d.operation].some((x) => /^liquidat/.test(x));
/** The phone's row: its amounts in the order the markup draws them. */
const phone = (spine) =>
  [
    ...renderToStaticMarkup(h(SpineColumn, { ...spine, pill: { words: "Liquidated" } })).matchAll(
      /data-spine-leg-value="">([^<]*)</g,
    ),
  ].map((m) => m[1]);

// ── Liquity V1: the receipt read served on its row divides the ETH ──
const { LiquityV1EventCard } = await import("@/components/protocol/liquity-v1/liquity-v1-event-card");
const { liquityV1Legs } = await import("@/components/protocol/liquity-v1/liquity-v1-event-header");
const { liquidationSplit } = await import("@/lib/liquity-v1/event-figures");
const v1Page = saved("liquity-v1-trove-page/liquidated");
const v1Saved = v1Page.events.find(isLiquidation);
const eventRead = v1Page.reads.events[v1Saved.txHash];
const v1 = { ...v1Saved, context: { ...v1Saved.context, data: { ...v1Saved.context.data, eventRead } } };
const v1Ctx = v1.context.data;

// ── Liquity V2 and a fork ──
const { LiquityEventCard } = await import("@/components/protocol/liquity/liquity-event-card");
const { liquitySpine } = await import("@/components/protocol/liquity/liquity-spine");
const v2Page = saved("liquity-v2-trove-page/liquidated").timeline;
const v2 = (v2Page.events ?? v2Page.data ?? v2Page).find(isLiquidation);
const { ASYMMETRY_DEPLOYMENT } = await import("@/components/protocol/asymmetry/asymmetry-event-card");
const { LiquityForkEventCard } = await import("@/components/protocol/liquity-fork/liquity-fork-event-card");
const fork = saved("liquity-fork-trove-page/asymmetry-liquidated").events.find(isLiquidation);

// ── Polaris, its surplus in the head ──
const { PolarisDeploymentProvider } = await import("@/components/protocol/polaris/polaris-deployment");
const { PolarisEventCard } = await import("@/components/protocol/polaris/polaris-event-card");
const { POLARIS_2026_08 } = await import("@/lib/polaris/deployments");
const { buildPolarisTimeline } = await import("@/lib/sources/api/polaris-timeline");
const p = saved("polaris-position-page/liquidated");
const polaris = buildPolarisTimeline(POLARIS_2026_08, p.rows, p.market, p.id, p.totalEvents).events.find(isLiquidation);
const polarisCard = h(PolarisEventCard, { event: polaris, holder: null, eventNumber: 1 });

// ── LlamaLend, two tokens seized and no surplus, alone and as a group of two ──
const { LlamalendEventCard } = await import("@/components/protocol/llamalend/llamalend-event-card");
const { LLAMALEND_LIQUIDATION_RUNS } = await import("@/lib/llamalend/timeline-runs");
const { TimelineRunCard } = await import("@/components/shared/timeline-run-card");
const llama = saved("llamalend-position-page/sample").timeline.events.find(isLiquidation);
const twice = [llama, { ...llama, id: `${llama.id}-2`, txHash: `0x${"2".repeat(64)}` }];
const leg = (verb, value, symbol) => ({ verb, value, symbol, provWhat: verb });

// ── The Trove families' groups ──
const { LIQUITY_TIMELINE_RUNS } = await import("@/lib/liquity/timeline-runs");
const { LIQUITY_V1_REDEMPTION_RUNS } = await import("@/lib/liquity-v1/timeline-runs");
const { liquityForkTimelineRuns } = await import("@/lib/shared/liquity-fork-timeline-runs");
const { isAsymmetryEvent } = await import("@/lib/shared/types/event-shape");
const taken = (runs, e) => runs.some((r) => r.match(e));

console.log(
  JSON.stringify({
    rows: {
      v1: row(h(LiquityV1EventCard, { event: v1, isLast: false, eventNumber: 1 })),
      v2: row(h(LiquityEventCard, { event: v2, isLast: false })),
      asymmetry: row(
        h(LiquityForkEventCard, { event: fork, isLast: false, eventNumber: 1, fork: ASYMMETRY_DEPLOYMENT }),
      ),
      polaris: row(h(PolarisDeploymentProvider, { apiId: POLARIS_2026_08.apiId, children: polarisCard })),
      llamalend: row(h(LlamalendEventCard, { event: llama, isLast: false, eventNumber: 1 })),
    },
    phone: {
      v1: phone({
        icon: "warning",
        warningLegs: liquityV1Legs(v1Ctx, {}, null, liquidationSplit(v1Ctx, null, eventRead)),
      }),
      v2: phone(liquitySpine(v2, false)),
    },
    grouped: {
      v1: taken(LIQUITY_V1_REDEMPTION_RUNS, v1),
      v2: taken(LIQUITY_TIMELINE_RUNS, v2),
      asymmetry: taken(liquityForkTimelineRuns({ is: isAsymmetryEvent, debtSymbol: "USDaf" }), fork),
    },
    groups: {
      llamalend: row(LLAMALEND_LIQUIDATION_RUNS[0].render(twice, { isLast: false, children: [] })),
      twoCollaterals: row(
        h(TimelineRunCard, {
          ...{ count: 2, memberNoun: "liquidation", tone: "critical", spineIcon: "warning", kindWord: "Liquidations" },
          ...{ firstTimestamp: 1, lastTimestamp: 2, isLast: false, folder: true },
          aggregates: [leg("Cleared", 900, "DAI"), leg("Seized", 2, "WETH"), leg("Seized", 0.5, "WBTC")],
        }),
      ),
    },
  }),
);
