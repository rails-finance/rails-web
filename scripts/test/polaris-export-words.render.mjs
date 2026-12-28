// The sentences polaris-export-words.test.mjs compares: each fixture event's as
// its card draws them and as the copy words them, over the variants the wording
// turns on, and the PSM outcome's line beside the page's. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, drawnText, h, headSays, report } from "./export-words.mjs";

const { PolarisDeploymentProvider } = await import("@/components/protocol/polaris/polaris-deployment");
const { PolarisEventCard } = await import("@/components/protocol/polaris/polaris-event-card");
const { isGroupedExplanation, PolarisEventExplainer, PolarisExplainerTeaser } = await import(
  "@/components/protocol/polaris/polaris-event-explainer"
);
const { POLARIS_2026_08 } = await import("@/lib/polaris/deployments");
const { polarisLifetime } = await import("@/lib/polaris/economics");
const { polarisPsmOutcome, polarisPsmOutcomeSentence } = await import("@/lib/polaris/economics-explanation");
const { polarisEventProse, polarisSentByOther } = await import("@/lib/polaris/event-prose");
const { tellPolarisEvent } = await import("@/lib/polaris/export-events");
const { buildPolarisTimeline } = await import("@/lib/sources/api/polaris-timeline");

const DIR = "scripts/fixtures/polaris-position-page/";
const KEEPER = `0x${"9".repeat(40)}`;
const NONE = { accruedInterest: "0", stableGain: "0", bcTokenGain: "0", stablesMintedToEnsureZeroDebt: "0" };
const QUIET = { ...NONE, mintRedeemCollGain: "0", mintRedeemDebtGain: "0", collChange: "0", debtChange: "0" };
const BUILT = {
  ...{ accruedInterest: "1.5", stableGain: "0.7", bcTokenGain: "0.002" },
  ...{ mintRedeemCollGain: "-0.4", mintRedeemDebtGain: "-300", stablesMintedToEnsureZeroDebt: "12.5" },
};
const claim = {
  ...{ txHash: `0x${"ab".repeat(32)}`, timestamp: 1_790_900_000, block: 11_900_000, from: KEEPER },
  ...{ amount: "2.5", amountRaw: "2500000000000000000" },
};
const surplus = (more) => ({
  ...{ owner: KEEPER, credit: "2.5", creditRaw: "2500000000000000000", creditBlock: 11_812_879 },
  ...{ scannedToBlock: 11_950_000, read: true, claim: null, ...more },
});

/** Each kind of event, each way its sentences turn. */
function shapes(e) {
  const moves = [
    { collChange: "1.25", debtChange: "900" },
    { collChange: "1.25", debtChange: "0" },
    { collChange: "0", debtChange: "900" },
    { collChange: "-1.25", debtChange: "-900" },
    { collChange: "-1.25", debtChange: "0" },
    { collChange: "0", debtChange: "-900" },
    { collChange: "0", debtChange: "0" },
  ];
  const brought = [QUIET, BUILT, { ...BUILT, mintRedeemCollGain: "0.4", mintRedeemDebtGain: "300" }];
  const kinds = ["open", "adjust", "close"].flatMap((eventType) =>
    moves.flatMap((m) =>
      brought.flatMap((b) =>
        [{}, { priceAtBlock: undefined }].map((price) => as(e, { ...b, ...m, ...price, eventType })),
      ),
    ),
  );
  const struck = {
    ...{ eventType: "liquidate", collLiquidated: "4", debtLiquidated: "9000", collateralComp: "0.02" },
    ...{ newColl: "0", newDebt: "0" },
  };
  const liquidations = [true, false].flatMap((spAbsorbed) =>
    [
      { collSurplus: "0" },
      { collSurplus: "2.5" },
      { collSurplus: "2.5", surplus: surplus({}) },
      { collSurplus: "2.5", surplus: surplus({ claim }) },
      { collSurplus: "2.5", surplus: surplus({ claim: { ...claim, amount: "7", amountRaw: "7000000000000000000" } }) },
    ].flatMap((left) =>
      [{}, { priceAtBlock: undefined }].map((price) => as(e, { ...BUILT, ...struck, ...left, ...price, spAbsorbed })),
    ),
  );
  const transfers = [{ fromAddr: KEEPER, toAddr: `0x${"c2".repeat(20)}` }, {}].map((sides) =>
    as(e, { ...QUIET, eventType: "transfer", fromAddr: undefined, toAddr: undefined, ...sides }),
  );
  return [e, ...kinds, ...liquidations, ...transfers];
}

const within = (el) => h(PolarisDeploymentProvider, { apiId: POLARIS_2026_08.apiId, children: el });
const rows = [];
const unnamed = [];
const outcomes = [];
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const saved = JSON.parse(readFileSync(DIR + f, "utf8"));
  const { events } = buildPolarisTimeline(POLARIS_2026_08, saved.rows, saved.market, saved.id, saved.totalEvents);
  events.forEach((e, at) => {
    for (const [i, event] of (at < 3 ? shapes(e) : [e]).entries())
      for (const holder of [e.context.data.txFrom, KEEPER, null]) {
        const ctx = event.context.data;
        const said = tellPolarisEvent(new Map([[event.id, holder]]))(event, new Set());
        const sentByOther = polarisSentByOther(ctx, holder);
        const prose = polarisEventProse({ ctx, sentByOther });
        const { txHash, blockNumber } = event;
        const teaser = isGroupedExplanation(prose)
          ? null
          : within(h(PolarisExplainerTeaser, { prose, echo: () => null }));
        rows.push({
          id: `${f} ${event.id}, shape ${i}, holder ${holder}`,
          kind: ctx.eventType,
          page: drawnBullets(within(h(PolarisEventExplainer, { ctx, txHash, blockNumber, sentByOther })), teaser),
          words: said.sentences,
        });
        if (rows.length % 11 === 0 && !headSays(within(h(PolarisEventCard, { event, holder })), said.title))
          unnamed.push(said.title);
      }
  });
  const life = polarisLifetime(events);
  for (const lifetime of [life, { ...life, psmRowsUnpriced: 1 }, { ...life, psmRowsUnpriced: 3 }])
    for (const price of [saved.chain?.price?.pethInDebt, undefined]) {
      const line = polarisPsmOutcomeSentence(lifetime, "USDp", price);
      const drawn = polarisPsmOutcome(lifetime, "USDp", price);
      outcomes.push({ page: drawn ? drawnText(drawn) : null, line });
    }
}
report(rows, { unnamed, outcomes });
