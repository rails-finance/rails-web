// The sentences liquity-v1-export-words.test.mjs compares: each fixture event's
// as its card draws them and as the copy words them, with its receipt's read in
// and out, over every kind and what each may leave out. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, drawnText, h, headSays, report, text } from "./export-words.mjs";
import { renderToStaticMarkup } from "react-dom/server";

const { LiquityV1EventCard } = await import("@/components/protocol/liquity-v1/liquity-v1-event-card");
const { LiquityV1Explanation } = await import("@/components/protocol/liquity-v1/liquity-v1-event-explainer");
const { CollSurplusClaimCard } = await import("@/components/protocol/liquity-family/coll-surplus-claim-card");
const { CollSurplusCtx } = await import("@/components/protocol/liquity-family/coll-surplus-context");
const { claimSentences } = await import("@/components/protocol/liquity-family/coll-surplus-claim-words");
const { EventLedgerContext } = await import("@/components/shared/event-ledger-context");
const { collSurplusClaimEvent } = await import("@/lib/shared/liquity-coll-surplus-claim");
const { liquityEventDecimals } = await import("@/lib/liquity/event-ledgers");
const { tellLiquityV1Event } = await import("@/lib/liquity-v1/export-events");
const { liquityV1FlowEvents } = await import("@/lib/liquity-v1/flows");
const { liquityV1OwnerOutcome } = await import("@/lib/liquity-v1/owner-outcome");
const { liquityFlowTimeline, liquityFocusEvents } = await import("@/lib/shared/liquity-flows");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");

const DIR = "scripts/fixtures/liquity-v1-trove-page/";
const rows = [];
const unnamed = [];
/** What a head says of a surplus, by its claim. */
const heads = new Set();
let saved = 0;

/** The page's replay of a life. */
const replay = (events, reads) => {
  const mapped = liquityV1FlowEvents({ events, reads, asked: new Set(reads.keys()), daily: null, surplus: null });
  const timeline = liquityFlowTimeline(mapped.events, {
    ...{ collSymbol: "ETH", debtSymbol: "LUSD", family: "v1", surplusClaimed: false, live: null },
    now: events.at(-1).timestamp + 86_400,
  });
  return { model: buildFlowModel(timeline), events: liquityFocusEvents(mapped.events, "ETH", "LUSD", "v1") };
};

function compare(e, { read, focus, ownerOutcome }, id) {
  const said = tellLiquityV1Event({ readOf: () => read, focus, ownerOutcome, surplus: null })(e, new Set());
  const ctx = e.context.data;
  const card = {
    ...{ ctx, txHash: e.txHash, blockNumber: e.blockNumber, wallet: e.wallet, read },
    ownerOutcome: ctx.eventType === "liquidation" ? ownerOutcome : null,
  };
  const ledgers = focus && {
    has: () => true,
    render: () => null,
    decimals: (side) => liquityEventDecimals(focus.model, focus.events, e.id, side),
  };
  const drawn = h(EventLedgerContext.Provider, { value: ledgers }, h(LiquityV1Explanation, card));
  rows.push({ id, kind: ctx.eventType, notLoaded: said.notLoaded, page: drawnBullets(drawn), words: said.sentences });
}

/** The row as each kind, over what it moves and leaves, with its price, received and fee stated or not. A
 *  redemption takes its debt's worth, so it leaves the Trove safer. */
const shapes = (e) =>
  ["openTrove", "adjustTrove", "closeTrove", "redemption", "liquidation"].flatMap((eventType) =>
    (eventType === "redemption" ? ["-1"] : ["3", "0", "-3"]).flatMap((collDelta) =>
      (eventType === "redemption" ? ["-2500"] : ["2500", "0", "-2500"]).flatMap((debtDelta) =>
        [
          ["0", "0"],
          ["5", "0"],
          ["5", "6000"],
        ].flatMap(([collAfter, debtAfter]) =>
          [undefined, { usd: 900, exact: "900" }, { usd: 2000, exact: "2000" }].flatMap((priceAtBlock) =>
            [{}, { lusdReceived: "2487.5", borrowingFee: "12.5" }, { lusdReceived: "2500", borrowingFee: "0" }].map(
              (paid) =>
                as(e, {
                  ...{
                    lusdReceived: undefined,
                    borrowingFee: undefined,
                    eventType,
                    collDelta,
                    debtDelta,
                    collAfter,
                    debtAfter,
                  },
                  ...{ priceAtBlock, ...paid },
                  collBefore: String(Number(collAfter) - Number(collDelta)),
                  debtBefore: String(Number(debtAfter) - Number(debtDelta)),
                }),
            ),
          ),
        ),
      ),
    ),
  );

for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { events: all, reads } = JSON.parse(readFileSync(DIR + f, "utf8"));
  saved += all.length;
  const readOf = new Map(Object.entries(reads.events));
  for (const epoch of new Set(all.map((e) => e.context.data.epoch))) {
    const events = all.filter((e) => e.context.data.epoch === epoch);
    const focus = replay(events, readOf);
    const outcome = liquityV1OwnerOutcome(events, readOf);
    const near = outcome && {
      ...outcome,
      nearLine: { kinds: ["withdraw"], timestamp: events[0].timestamp, ratioAfter: 1.12 },
    };
    const outcomes = [null, outcome, near, near && { ...near, nearLine: { ...near.nearLine, kinds: ["borrow"] } }];
    const helds = [focus, null].flatMap((replayed) =>
      outcomes.map((ownerOutcome) => ({ focus: replayed, ownerOutcome })),
    );
    for (const e of events) {
      for (const [i, held] of helds.entries())
        for (const read of [readOf.get(e.txHash.toLowerCase()) ?? null, null])
          compare(e, { ...held, read }, `${f} ${e.id}, held ${i}, read ${read != null}`);
      // The card's head before and after the surplus was claimed, and with the claim not read.
      for (const claimed of [undefined, null, { timestamp: 1_800_000_000 }, { timestamp: null }]) {
        const surplus = claimed === undefined ? null : { tx: e.txHash, surplusRaw: null, claimed };
        const { title } = tellLiquityV1Event({ readOf: () => null, focus, ownerOutcome: null, surplus })(e, new Set());
        const card = h(LiquityV1EventCard, { event: e });
        const value = claimed === undefined ? null : { creditTx: e.txHash, claimed };
        if (/ETH/.test(title))
          heads.add(`${claimed === undefined ? "unread" : claimed && "claimed"} ${title.replace(/.* ETH /, "")}`);
        // The head dates a claim after its word.
        if (!headSays(h(CollSurplusCtx.Provider, { value }, card), title)) unnamed.push(title);
      }
    }
    const last = events.at(-1);
    const read = { ...[...readOf.values()][0], priceUsd: 1500, lusdMintedToOwner: "2487.5", borrowingFee: "12.5" };
    for (const [i, e] of shapes(last).entries())
      for (const one of [
        null,
        read,
        { ...read, priceUsd: null },
        { ...read, lusdMintedToOwner: "2500", borrowingFee: "0" },
      ])
        compare(e, { focus: i % 2 ? focus : null, ownerOutcome: near, read: one }, `${f} epoch ${epoch}, shape ${i}`);

    // The claim of what the life left, alone and with other Troves'.
    for (const paidRaw of ["4347192569000000000", "9347192569000000000", null])
      for (const creditKind of ["liquidation", "redemption"]) {
        const event = collSurplusClaimEvent({
          source: {
            ...{ surplus: 4.347192569, surplusRaw: "4347192569000000000", pool: `0x${"5".repeat(40)}` },
            claimed: {
              txHash: `0x${"c".repeat(64)}`,
              block: last.blockNumber + 9,
              timestamp: last.timestamp + 99,
              logIndex: 1,
              paidRaw,
            },
          },
          ...{ family: "liquity-v1", protocolName: "Liquity V1", chainId: 1, symbol: "ETH", owner: last.wallet },
          ...{ creditTx: last.txHash, creditKind, creditAt: last.timestamp },
        });
        const said = tellLiquityV1Event({ readOf: () => null, focus, ownerOutcome: null, surplus: null })(
          event,
          new Set(),
        );
        rows.push({
          id: `claim ${paidRaw}`,
          kind: "claim",
          page: claimSentences(event).map(drawnText),
          words: said.sentences,
        });
        const card = h(CollSurplusClaimCard, { event, persistPrefix: "liquity-v1" });
        if (!text(renderToStaticMarkup(card)).includes(said.title)) unnamed.push(said.title);
      }
  }
}

report(rows, {
  saved,
  unnamed,
  heads: [...heads].sort(),
  marked: [...new Set(rows.filter((r) => r.notLoaded).map((r) => r.kind))].sort(),
});
