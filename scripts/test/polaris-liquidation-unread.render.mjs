// Run by polaris-liquidation-unread.test.mjs through tsx: the fixture's
// liquidation, open on its page, as served and with a share left out, and its
// share picture's figures, printed as JSON.
import { readFileSync } from "node:fs";
import { drawnText, h } from "./export-words.mjs";

const { OnEventPage } = await import("./family-links.providers");
const { PolarisDeploymentProvider } = await import("@/components/protocol/polaris/polaris-deployment");
const { PolarisEventCard } = await import("@/components/protocol/polaris/polaris-event-card");
const { POLARIS_2026_08 } = await import("@/lib/polaris/deployments");
const { eventCardModel } = await import("@/lib/share/event-model");
const { buildPolarisTimeline } = await import("@/lib/sources/api/polaris-timeline");

const f = JSON.parse(readFileSync("scripts/fixtures/polaris-position-page/liquidated.json", "utf8"));
const { events } = buildPolarisTimeline(POLARIS_2026_08, f.rows, f.market, f.id, f.totalEvents);
const liquidation = events.find((e) => e.context.data.eventType === "liquidate");
const drawn = (left) => {
  const data = Object.fromEntries(Object.entries(liquidation.context.data).filter(([k]) => k !== left));
  const event = { ...liquidation, context: { ...liquidation.context, data } };
  const card = h(OnEventPage, null, h(PolarisEventCard, { event, holder: null }));
  return {
    card: drawnText(h(PolarisDeploymentProvider, { apiId: POLARIS_2026_08.apiId, children: card })),
    picture: eventCardModel(event, { session: POLARIS_2026_08.session, subject: "#1" }).flows,
  };
};
console.log(
  JSON.stringify({ served: drawn(), collateralComp: drawn("collateralComp"), collSurplus: drawn("collSurplus") }),
);
