// Run by scripts/test/polaris-balance-update.test.mjs through tsx: what a CDP's
// rows are called, and a balance update's explanation, printed as JSON.
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { readPolarisPageFixture } from "@/lib/polaris/position-page-fixture";
import { polarisEventHeading, polarisEventTitle } from "@/lib/polaris/explorer";
import { polarisEventProse, polarisExplanationRuns, polarisT1Words } from "@/lib/polaris/event-prose";
import { isPolarisTouch } from "@/lib/polaris/touch-runs";
import { actionLabel, getEventActionKey } from "@/lib/shared/event-filter-helpers";
import { buildPolarisTimeline } from "@/lib/sources/api/polaris-timeline";

const saved = await readPolarisPageFixture("scripts/fixtures/polaris-position-page/sample.json", "usdp", "2420");
const { events } = buildPolarisTimeline(POLARIS_2026_08, saved.rows, "usdp", "2420", saved.totalEvents);

const says = (over, sentByOther = false) => {
  const ctx = {
    eventType: "adjust",
    operation: 4,
    market: "usdp",
    cdpId: "1",
    stableSymbol: "USDp",
    collChange: "0",
    debtChange: "0",
    ...over,
  };
  const texts = [];
  JSON.stringify(polarisExplanationRuns(polarisEventProse({ ctx, sentByOther })), (k, v) => {
    if (k === "text" && typeof v === "string") texts.push(v);
    return v;
  });
  return texts.join("");
};

process.stdout.write(
  JSON.stringify({
    rows: events.map((e) => ({
      operation: e.context.data.operation,
      update: isPolarisTouch(e),
      names: [
        e.actionLabel,
        polarisT1Words(e.context.data).kind,
        polarisEventHeading(e),
        polarisEventTitle(POLARIS_2026_08, e).kind,
        actionLabel(getEventActionKey(e), "polaris"),
      ],
    })),
    parts: says({
      accruedInterest: "1.5",
      stableGain: "0.25",
      mintRedeemCollGain: "-0.5",
      mintRedeemDebtGain: "20",
    }),
    keeper: says({ accruedInterest: "1.5" }, true),
    empty: says({}),
  }),
);
