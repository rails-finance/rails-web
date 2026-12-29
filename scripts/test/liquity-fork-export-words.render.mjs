// The sentences liquity-fork-export-words.test.mjs compares: each fixture
// event's as its card draws them and as the copy words them, over the variants
// the wording turns on, at the ledger's decimals and before it. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, drawnText, h, headSays, report } from "./export-words.mjs";

const { EventPageContext } = await import("@/components/shared/event-page-aside");
const { EventLedgerContext } = await import("@/components/shared/event-ledger-context");
const { LiquityForkEventCard } = await import("@/components/protocol/liquity-fork/liquity-fork-event-card");
const { LiquityForkEventExplainer } = await import("@/components/protocol/liquity-fork/liquity-fork-event-explainer");
const { EBISU_DEPLOYMENT } = await import("@/components/protocol/ebisu/ebisu-event-card");
const { ASYMMETRY_DEPLOYMENT } = await import("@/components/protocol/asymmetry/asymmetry-event-card");
const { claimSentences } = await import("@/components/protocol/liquity-family/coll-surplus-claim-words");
const { forkEventCoords, forkEventFacts, tellForkEvent } = await import("@/lib/liquity-fork/export-events");
const { liquityEventDecimals } = await import("@/lib/liquity/event-ledgers");
const { withCollDecimals } = await import("@/lib/shared/coll-figure");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");
const { CollSurplusCtx } = await import("@/components/protocol/liquity-family/coll-surplus-context");
const { collSurplusClaimEvent } = await import("@/lib/shared/liquity-coll-surplus-claim");
const { liquityFlowTimeline, liquityFocusEvents, liquityForkFlowEvents } = await import("@/lib/shared/liquity-flows");
const { liquityForkExplainerTeaser } = await import("@/lib/shared/liquity-fork-explainer-clauses");
const { isAsymmetryEvent, isEbisuEvent } = await import("@/lib/shared/types/event-shape");

const DIR = "scripts/fixtures/liquity-fork-trove-page/";
const FORKS = {
  ebisu: { fork: EBISU_DEPLOYMENT, is: isEbisuEvent },
  asymmetry: { fork: ASYMMETRY_DEPLOYMENT, is: isAsymmetryEvent },
};
const DELEGATE = `0x${"b1".repeat(20)}`;
const OP = { debtFromOperation: "0", debtUpfrontFee: "0", debtFromRedist: "0", collFromOperation: "0" };
const op = (more) => ({ operation: { ...OP, collFromRedist: "0", accruedInterest: "3.5", ...more } });
const FULL = {
  collBefore: "2.4",
  debtBefore: "3000",
  collAfter: "2.4",
  debtAfter: "3000",
  collDelta: "0",
  debtDelta: "0",
};
const SHUT = { collAfter: "0", debtAfter: "0", collDelta: "-2.4", debtDelta: "-3000" };
const LIQUIDATED = {
  ...{ debtOffsetBySP: "3000", debtRedistributed: "0", collSentToSP: "2.1", collRedistributed: "0" },
  ...{ collSurplus: "0", collGasCompensation: "0.012" },
};
const REDEEMED = { feeKeptColl: "0.0002", attempted: "500", actual: "500", collSent: "0.12" };

/** Every kind of row, each way its sentences turn; `adjustTrove`'s empty one as the transform marks it. */
function shapes(e) {
  const kind = (eventType, ...ways) => ways.map((way) => as(e, { ...FULL, eventType, isOpen: false, ...way }));
  const move = (collDelta, debtDelta, more = {}) => ({
    ...{ collDelta: String(collDelta), debtDelta: String(debtDelta) },
    ...{ collAfter: String(2.4 + collDelta), debtAfter: String(3000 + debtDelta) },
    ...op({ collFromOperation: String(collDelta), debtFromOperation: String(debtDelta), ...more }),
  });
  const batch = { isBatched: true, batchManager: DELEGATE };
  const rates = { interestRate: "3.5", rateBefore: "2.1" };
  const opened = { ...FULL, collBefore: "0", debtBefore: "0", collDelta: "2.4", debtDelta: "3000", isOpen: true };
  const batchRate = {
    ...{ rateAfter: "3.5", rateBefore: "2.1", managementFee: "0.2", managementFeeBefore: "0.25" },
    ...{ troveDebt: "3000", troveFee: "1.2", batchDebt: "9000", batchFee: "3.6" },
    ...{ troveShares: "3000", totalShares: "9000" },
  };
  const sources = [1, 2].map((n) => ({
    ...{ troveId: `${n}2345678901234567890`, blockNumber: 23_000_000 + n, timestamp: 1_760_000_000 + n * 9e4 },
    ...{ txHash: `0x${String(n).repeat(64)}`, debtRedistributed: "4000", collRedistributed: "1.6" },
  }));
  const redist = { debtFromRedist: "800", collFromRedist: "0.3" };
  return [
    e,
    as(e, { priceAtBlock: undefined, operation: undefined }),
    ...kind("openTrove", { ...opened, ...op({ debtFromOperation: "2998", debtUpfrontFee: "2" }) }, opened),
    ...kind("openTroveAndJoinBatch", { ...opened, ...batch, ...op({ debtUpfrontFee: "2" }) }),
    ...kind("closeTrove", SHUT, { ...SHUT, ...op({ debtFromOperation: "-3000", collFromOperation: "-2.4" }) }),
    ...kind(
      "adjustTrove",
      ...[move(0.5, 0), move(-0.5, 0), move(0, 700, { debtUpfrontFee: "0.6" }), move(0, -700), move(0.5, 700)],
      ...[move(-0.5, -700), move(-0.5, 700), { ...move(0.3, 800, redist), redistSources: sources }],
      { ...move(0.3, 800, redist), operation: { ...OP, ...redist, accruedInterest: "0" } },
    ),
    ...kind("adjustTrove", op({})).map((x) => ({ ...x, actionType: "adjustTrove_noChange" })),
    ...kind("adjustTroveInterestRate", { ...rates, ...op({ debtUpfrontFee: "1.4" }) }, rates, {
      ...rates,
      rateBefore: "9",
    }),
    ...kind("applyPendingDebt", { debtAfter: "3004", debtDelta: "4", ...op({ accruedInterest: "4" }) }),
    ...kind("applyPendingDebt", { ...move(0.3, 800, redist), redistSources: sources.slice(1) }, batch),
    ...kind(
      "redeemCollateral",
      ...[move(-0.12, -500), move(-0.7, -2000), move(-0.9, -3000)].flatMap((m) => [
        { ...m, redemption: REDEEMED },
        { ...m, ...batch, redemption: { ...REDEEMED, attempted: "9000", actual: "8000", collSent: "2" } },
        { ...m, redemption: undefined, operation: undefined },
      ]),
      { ...move(-0.12, -500), ...op({ ...redist, debtFromOperation: "-500" }), redistSources: sources },
    ),
    ...kind(
      "liquidate",
      ...[
        LIQUIDATED,
        { ...LIQUIDATED, collSurplus: "0.25", penaltySp: 0.05, penaltyRedist: 0.1 },
        { ...LIQUIDATED, debtOffsetBySP: "0", debtRedistributed: "3000", collSentToSP: "0", collRedistributed: "2.1" },
        { ...LIQUIDATED, debtOffsetBySP: "1000", debtRedistributed: "2000", collSurplus: "0.25" },
        undefined,
      ].flatMap((liquidation) => [
        { ...SHUT, liquidation, mcrAtEvent: 1.2 },
        { ...SHUT, liquidation, ...batch, priceAtBlock: undefined },
      ]),
    ),
    ...kind(
      "setInterestBatchManager",
      { ...batch, ...rates },
      { ...batch, ...rates, ...op({ debtUpfrontFee: "1.4" }) },
    ),
    ...kind("removeFromBatch", rates, { ...rates, ...op({ debtUpfrontFee: "1.4" }) }),
    ...kind("setBatchManagerAnnualInterestRate", { ...batch, ...rates, batchRate }, { ...batch, ...rates }),
    ...kind("lowerBatchManagerAnnualFee", { ...batch, batchRate }, batch),
    ...kind("transferTrove", {
      ...{ operation: undefined, interestRate: undefined },
      transfer: { transferType: "transfer", fromAddress: DELEGATE, toAddress: `0x${"c2".repeat(20)}` },
    }),
  ];
}

const rows = [];
const drawnCards = [];
let decimalsMoved = 0;
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { fork, is } = FORKS[f.split("-")[0]];
  const saved = JSON.parse(readFileSync(DIR + f, "utf8"));
  const flowEvents = liquityForkFlowEvents(saved.events, is);
  const symbols = { collSymbol: saved.collateralType, debtSymbol: fork.debtSymbol };
  const now = saved.events.at(-1).timestamp + 86_400;
  const timeline = liquityFlowTimeline(flowEvents, { ...symbols, surplusClaimed: false, now, live: null });
  const focus = {
    model: buildFlowModel(timeline),
    events: liquityFocusEvents(flowEvents, symbols.collSymbol, symbols.debtSymbol),
  };
  const early = tellForkEvent(fork, { is, focus: null, surplus: null });
  const ready = tellForkEvent(fork, { is, focus, surplus: null });
  for (const e of saved.events) {
    const dec = liquityEventDecimals(focus.model, focus.events, e.id, "collateral");
    for (const [i, event] of shapes(e).entries())
      for (const [tell, decimals] of [
        [early, null],
        [ready, dec],
      ]) {
        const ctx = event.context.data;
        const facts = forkEventFacts(fork.family, event);
        // A redemption after the branch's shutdown is the urgent one.
        for (const path of ctx.eventType === "redeemCollateral" && i === 0 ? ["served", "urgent"] : ["served"]) {
          const at = path === "urgent" ? { ...event, timestamp: 1_900_000_000 } : event;
          const read = path === "urgent" ? forkEventFacts(fork.family, at) : facts;
          const said = tell(at, new Set());
          const teaser = withCollDecimals(decimals, () =>
            liquityForkExplainerTeaser(ctx, forkEventCoords(at), fork.words, fork.provs, read),
          );
          const { txHash, blockNumber } = at;
          const body = h(
            EventLedgerContext,
            { value: { has: () => false, render: () => null, decimals: () => decimals } },
            h(LiquityForkEventExplainer, {
              ...{ ctx, fork: fork.words, builders: fork.provs, txHash, blockNumber, skipLead: true, facts: read },
            }),
          );
          rows.push({
            id: `${f} ${e.id}, shape ${i}, ${path}, ${decimals} decimals`,
            kind: read.redemption === "urgent" ? "urgent redemption" : ctx.eventType,
            page: drawnBullets(body, teaser),
            words: said.sentences,
          });
          if (decimals == null) drawnCards.push({ event: at, fork, title: said.title });
        }
      }
    decimalsMoved += JSON.stringify(early(e, new Set())) === JSON.stringify(ready(e, new Set())) ? 0 : 1;
  }
}

/** A claim of a surplus, alone and with another Trove's. */
const claims = ["4220300000000000000", "6220300000000000000"].map((paidRaw) => {
  const event = collSurplusClaimEvent({
    source: {
      ...{ surplus: 4.2203, surplusRaw: "4220300000000000000", decimals: 18, pool: `0x${"cc".repeat(20)}` },
      claimed: { txHash: `0x${"ab".repeat(32)}`, block: 24_100_000, timestamp: 1_797_500_000, paidRaw, price: 1470 },
    },
    ...{ family: "asymmetry", protocolName: "Asymmetry", chainId: 1, symbol: "tBTC", owner: DELEGATE },
    ...{ creditTx: `0x${"ef".repeat(32)}`, creditKind: "liquidation", creditAt: 1_797_400_000 },
  });
  const said = tellForkEvent(ASYMMETRY_DEPLOYMENT, { is: isAsymmetryEvent, focus: null, surplus: null })(
    event,
    new Set(),
  );
  return { page: claimSentences(event).map((s) => drawnText(s)), words: said.sentences };
});

/** A liquidation's surplus: claimed, still in the pool, and the pool not read. */
const surplus = [{ claimed: { timestamp: 1_797_500_000 } }, { claimed: null }, null].map((read) => {
  const { event, fork } = drawnCards.find(({ event: e }) => Number(e.context.data.liquidation?.collSurplus) > 0);
  const { is } = Object.values(FORKS).find((f) => f.fork === fork);
  const held = { is, focus: null, surplus: read && { creditTx: event.txHash, ...read } };
  const { txHash, blockNumber, timestamp, id: eventId } = event;
  const contract = {
    ...{ heading: "Event", title: "head", facts: [], n: 1, total: 1, blockNumber, txHash, eventId },
    ...{ previousHref: null, nextHref: null },
  };
  const card = h(
    EventPageContext.Provider,
    { value: { title: "Event", timestamp, contract } },
    h(CollSurplusCtx.Provider, { value: held.surplus }, h(LiquityForkEventCard, { event, fork })),
  );
  const said = tellForkEvent(fork, held)(event, new Set());
  const row = h(CollSurplusCtx.Provider, { value: held.surplus }, h(LiquityForkEventCard, { event, fork }));
  return {
    title: said.title,
    headed: headSays(row, said.title),
    words: said.sentences.join(" "),
    page: drawnText(card),
  };
});

const cards = drawnCards.filter((_, i) => i % 7 === 0);
report(rows, {
  unnamed: cards
    .filter((r) => !headSays(h(LiquityForkEventCard, { event: r.event, fork: r.fork }), r.title))
    .map((r) => `${r.event.context.data.eventType}: ${r.title}`),
  decimalsMoved,
  claims,
  surplus,
});
