// The sentences frankencoin-export-words.test.mjs compares: each fixture
// event's as its card draws them and as the copy words them, with its receipt's
// read in and out, over every kind and what each may leave out. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, h, headSays, report } from "./export-words.mjs";

const { FrankencoinEventCard } = await import("@/components/protocol/frankencoin/frankencoin-event-card");
const { FrankencoinExplanation } = await import("@/components/protocol/frankencoin/frankencoin-event-explainer");
const { tellFrankencoinEvent } = await import("@/lib/frankencoin/export-events");
const { FrankencoinPageFactsProvider, frankencoinPageFacts } = await import("@/lib/frankencoin/page-facts");

const DIR = "scripts/fixtures/frankencoin-position-page/";
const OTHER = `0x${"9".repeat(40)}`;
const DAY = 86_400;
const rows = [];
const unnamed = [];
let saved = 0;

const within = (facts, node) => h(FrankencoinPageFactsProvider, { value: facts }, node);

function compare(e, read, facts, id) {
  const ctx = e.context.data;
  const tell = tellFrankencoinEvent({
    facts,
    readOf: () => ({ read, pending: read == null }),
  });
  const said = tell(e, new Set());
  const card = {
    ...{ ctx, txHash: e.txHash, blockNumber: e.blockNumber, timestamp: e.timestamp, eventId: e.id, read },
  };
  const page = drawnBullets(within(facts, h(FrankencoinExplanation, card)));
  rows.push({ id, kind: ctx.eventType, notLoaded: said.notLoaded, page, words: said.sentences });
  return said;
}

/** The row as each kind, over what it moves and what it may leave out. */
const shapes = (e) => {
  const kinds = {
    owner: [
      "open",
      "clone",
      "mint",
      "repay",
      "add_collateral",
      "withdraw_collateral",
      "adjust_price",
      "adjust",
      "close",
    ],
    others: [
      "auction_settlement",
      "denied",
      "challenge_started",
      "challenge_averted",
      "challenge_succeeded",
      "forced_sale",
    ],
  };
  const balances = ["0", "12", undefined].flatMap((collateral) =>
    ["0", "20000", undefined].flatMap((minted) =>
      ["1500", "2400"].map((liqPrice) => ({ collateral, minted, liqPrice })),
    ),
  );
  const before = [
    { collateralBefore: "15", mintedBefore: "30000", liqPriceBefore: "2000" },
    { collateralBefore: "3", mintedBefore: "500", liqPriceBefore: "1500" },
    { collateralBefore: undefined, mintedBefore: undefined, liqPriceBefore: undefined },
  ];
  const sale = { challengeSize: "3", bid: "9000", acquiredCollateral: "3", forcedSaleAmount: "4", challenger: OTHER };
  return ["v1", "v2"].flatMap((hub) => [
    ...[...kinds.owner, ...kinds.others].flatMap((eventType) =>
      balances.flatMap((after) =>
        before.flatMap((b) =>
          [false, true].map((collateralUnderstated) =>
            as(e, {
              hub,
              eventType,
              challengeNumber: "3",
              deniedBy: OTHER,
              ...sale,
              ...after,
              ...b,
              collateralUnderstated,
            }),
          ),
        ),
      ),
    ),
    ...[true, false].flatMap((initialization) =>
      [OTHER, undefined].map((newOwner) =>
        as(e, { hub, eventType: "ownership_transferred", initialization, newOwner, previousOwner: e.wallet }),
      ),
    ),
  ]);
};

for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { timeline, chain, reads } = JSON.parse(readFileSync(DIR + f, "utf8"));
  const { events } = timeline;
  saved += events.length;
  const base = frankencoinPageFacts(events, chain.challengePeriod, chain.original);
  const terms = {
    ...{ expiration: chain.expiration, annualInterestPPM: chain.annualInterestPPM },
    ...{ reserveContributionPPM: chain.reserveContributionPPM, challengedAmount: chain.challengedAmount },
  };
  const at = events.at(-1);
  const helds = [
    { ...base, terms, closedNow: chain.isClosed },
    { ...base, terms: null, closedNow: null, openingPending: true },
    {
      ...base,
      terms,
      closedNow: true,
      priceRaises: [at.timestamp - DAY],
      withdrawals: [],
      deniedAt: at.timestamp + DAY,
    },
    {
      ...base,
      terms,
      priceRaises: [at.timestamp - 9 * DAY],
      withdrawals: [],
      txKinds: { [at.txHash]: ["forced_sale"] },
    },
  ];
  for (const [i, facts] of helds.entries()) {
    for (const e of events) {
      compare(e, reads[e.id] ?? null, facts, `${f} ${e.id}, facts ${i}, read`);
      const { title } = compare(e, null, facts, `${f} ${e.id}, facts ${i}`);
      if (!headSays(within(facts, h(FrankencoinEventCard, { event: e })), title)) unnamed.push(title);
    }
    // Every read the fixture holds, on every kind of row.
    const held = Object.values(reads);
    for (const [n, e] of shapes(at).entries())
      for (const read of [null, held[n % held.length], held[(n + 1) % held.length]])
        compare(e, read, facts, `${f} shape ${n}, facts ${i}`);
  }
}

report(rows, {
  saved,
  unnamed,
  marked: [...new Set(rows.filter((r) => r.notLoaded).map((r) => r.kind))].sort(),
  sentences: new Set(rows.flatMap((r) => r.words.map((w) => w.replace(/[\d.,%]+/g, "#")))).size,
});
