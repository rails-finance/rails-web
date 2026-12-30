// Run by scripts/test/liquidation-fee-card.test.mjs through tsx: a transfer to
// the treasury on Aave V3 and SparkLend as its card, its explanation, its copy,
// its title and its flow leg read it, with its liquidation loaded and not, and
// with the index's mark and without. Prints JSON.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const { cases, metas } = JSON.parse(readFileSync(0, "utf8"));
const guard = createRequire(import.meta.url).resolve("server-only");
createRequire(import.meta.url).cache[guard] = { id: guard, filename: guard, loaded: true, exports: {} };
const { drawnBullets, drawnText, h } = await import("./export-words.mjs");
const { OnEventPage } = await import("./family-links.providers");
const { aaveV3Neighbours } = await import("@/lib/aave-v3/event-neighbours");
const { aaveV3RowsToEvents } = await import("@/lib/sources/api/aave-v3-timeline");
const { sparkRowsToEvents } = await import("@/lib/sources/api/spark-timeline");
const { AaveV3CtEventCard } = await import("@/components/protocol/aave-v3/aave-v3-ct-event-card");
const { AaveV3EventExplainer } = await import("@/components/protocol/aave-v3/aave-v3-event-explainer");
const { SparkEventCard } = await import("@/components/protocol/spark/spark-event-card");
const { SparkEventExplainer } = await import("@/components/protocol/spark/spark-event-explainer");
const { tellAaveV3Event } = await import("@/lib/aave-v3/export-events");
const { tellSparkEvent } = await import("@/lib/spark/export-events");
const { aaveV3EventHeading } = await import("@/lib/aave-v3/explorer");
const { sparkEventHeading } = await import("@/lib/spark/explorer");
const { aaveV3EventLegs, aaveV3LiquidationTxs } = await import("@/lib/aave-v3/chain-truth-tower");
const { sparkEventLegs, sparkLiquidationTxs } = await import("@/lib/spark/flows-timeline");
const { exportActionLabel, getEventActionKey } = await import("@/lib/shared/event-filter-helpers");

const FAMILY = {
  "aave-v3": {
    build: aaveV3RowsToEvents,
    card: AaveV3CtEventCard,
    explainer: AaveV3EventExplainer,
    tell: (o) => tellAaveV3Event({ market: "core", ...o }),
    heading: (e, siblings) => aaveV3EventHeading(e, "ethereum", siblings),
    legs: (e, events) => aaveV3EventLegs(e, aaveV3LiquidationTxs(events)),
  },
  spark: {
    build: sparkRowsToEvents,
    card: SparkEventCard,
    explainer: SparkEventExplainer,
    tell: tellSparkEvent,
    heading: sparkEventHeading,
    legs: (e, events) => sparkEventLegs(e, sparkLiquidationTxs(events)),
  },
};
const out = cases.map(({ family, rows }) => {
  const f = FAMILY[family];
  const { events } = f.build(rows, rows[0].wallet, new Map(metas.map(([address, m]) => [address, { address, ...m }])));
  const e = events.find((x) => x.context.data.eventType === "transfer_out");
  const neighbours = aaveV3Neighbours(events);
  const { siblings, previous } = neighbours.get(e.id);
  const said = f.tell({ neighbours, sharedBlocks: new Set(), readBefore: () => "tooLong", unlisted: null })(
    e,
    new Set(),
  );
  const card = (event) => drawnText(h(OnEventPage, null, h(f.card, { event, market: "core", siblings, previous })));
  return {
    title: said.title,
    heading: f.heading(e, siblings),
    copied: said.sentences,
    drawn: drawnBullets(
      h(f.explainer, {
        ...{ ctx: e.context.data, txHash: e.txHash, blockNumber: e.blockNumber, owner: e.wallet },
        ...{ siblings, previous, timestamp: e.timestamp },
      }),
    ),
    card: card(e),
    key: getEventActionKey(e),
    exported: exportActionLabel(e),
    legs: f.legs(e, events).map((l) => l.leg),
    /** What the flows take off this asset over the rows given, in its smallest unit. */
    taken: events
      .flatMap((x) => f.legs(x, events))
      .filter((l) => l.leg === "liquidatedCollateral" || l.leg === "transferredOut")
      .reduce((n, l) => n + l.amount, 0),
  };
});
process.stdout.write(JSON.stringify(out));
