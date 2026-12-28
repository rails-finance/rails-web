// The sentences morpho-export-words.test.mjs compares: each fixture event's as
// its card draws them and as the copy words them, over the variants the
// wording turns on and what the market's reads answer. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, h, headSays, report } from "./export-words.mjs";

const { MorphoEventExplainer } = await import("@/components/protocol/morpho/morpho-event-explainer");
const { MorphoEventCard } = await import("@/components/protocol/morpho/morpho-event-card");
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { UnseenDebtProvider, unseenDebtOf } = await import("@/components/shared/unlisted-debt-context");
const { tellMorphoEvent } = await import("@/lib/morpho/export-events");
const { withHeldDebt } = await import("@/lib/morpho/held-debt");
const { MorphoNeighboursProvider, morphoNeighbours } = await import("@/lib/morpho/timeline-neighbours");
const { previousEventOf } = await import("@/lib/shared/event-order");

const DIR = "scripts/fixtures/morpho-position-page/";
const OTHER = `0x${"9".repeat(40)}`;
const BOT = `0x${"8".repeat(40)}`;
const KINDS = ["supply_collateral", "withdraw_collateral", "borrow", "repay", "supply", "withdraw", "liquidation"];
/** The collateral and the debt after, and the debt before: both held, one of them, neither, a leaving under a cent. */
const AFTER = [
  ["10", "12000", "11000"],
  ["10", "0", "11000"],
  ["0", "0", "11000"],
  ["0", "12000", "0"],
  ["10", "0.004", "4000"],
  ["10", "30000", "20000"],
  [undefined, undefined, undefined],
];
/** The states a kind cannot leave: a borrow owes, and supplied collateral is held. */
const NEVER = { borrow: [1, 2], supply_collateral: [2, 3] };
const SIDES = { supply_collateral: 1, withdraw_collateral: -1, borrow: 1, repay: -1, supply: 1, withdraw: -1 };

/** As recorded; and each kind over each state it leaves, by the owner and by others. */
const shapes = (e) => [
  e,
  ...KINDS.flatMap((eventType) =>
    AFTER.filter((_, i) => !NEVER[eventType]?.includes(i)).flatMap(([collateralAfter, debtAfter, debtBefore]) =>
      [
        { txFrom: e.wallet, caller: e.wallet },
        { txFrom: OTHER, caller: BOT },
      ].map((who) =>
        as(e, {
          ...{ eventType, collateralAfter, debtAfter, debtBefore, borrowedAfter: debtAfter, ...who },
          side: /collateral|liquidation/.test(eventType) ? "collateral" : "loan",
          assetsDelta: String((SIDES[eventType] ?? -1) * 4),
          loanRepaid: eventType === "liquidation" ? "11000" : undefined,
          interestSincePrevious: "12.5",
          suppliedAfter: "-3",
        }),
      ),
    ),
  ),
];

/** What the market's reads answer: none in, then a price and rates that moved in the block and since. */
const READS = [null, [3300, 0.04, 0.04, 0.04], [2400, 0.04, 0.09, 0.04], [900, 0.04, 0.04, 0.09]];
const reading = (block, [price, before, after]) => ({
  ...{ marketId: "m", lltv: 0.86, lif: 1.0438 },
  prev: { block: block - 1, price, borrowApr: before },
  at: { block, price, borrowApr: after },
});

const rows = [];
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { events } = JSON.parse(readFileSync(DIR + f, "utf8")).timeline;
  for (const [n, e] of events.entries())
    for (const [s, event] of shapes(e).entries())
      for (const [i, read] of READS.entries()) {
        const list = events.map((x) => (x === e ? event : x));
        const debts = i === 1 && s % 2 ? [{ symbol: event.context.data.loanSymbol }] : [];
        const blocks = Object.fromEntries(
          read
            ? list.map((x) => [
                x.blockNumber,
                reading(x.blockNumber, x.blockNumber === e.blockNumber ? read : [read[0], read[3], read[3]]),
              ])
            : [],
        );
        const previousOf = previousEventOf(list, (x) => list.indexOf(x) + 1);
        const said = tellMorphoEvent({
          marketAt: (block) => blocks[block] && { status: "ok", ...blocks[block] },
          neighbours: morphoNeighbours(list),
          previousOf,
          unlisted: unseenDebtOf(debts, "position"),
        })(event, new Set());
        const pane = h(MorphoEventExplainer, {
          ctx: withHeldDebt(event.id, event.context.data, previousOf).ctx,
          txHash: event.txHash,
          blockNumber: event.blockNumber,
          eventId: event.id,
        });
        const around = (inner) =>
          h(
            PageFixtureProvider,
            { value: { name: "sample", morphoBlocks: blocks } },
            h(UnseenDebtProvider, { debts, noun: "position" }, h(MorphoNeighboursProvider, { events: list }, inner)),
          );
        rows.push({
          id: `${f} event ${n + 1}, shape ${s}, read ${i}`,
          kind: event.context.data.eventType,
          page: drawnBullets(around(pane)),
          words: said.sentences,
          title: said.title,
          notLoaded: said.notLoaded,
          read: read != null,
          event,
        });
      }
}

report(
  rows.map(({ event: _, ...r }) => r),
  {
    actors: rows.filter((r) => / · by 0x9999…9999$/.test(r.title)).length,
    unnamed: rows
      .filter((_, i) => i % 11 === 0)
      .filter((r) => !headSays(h(MorphoEventCard, { event: r.event }), r.title))
      .map((r) => r.title),
    marked: {
      out: rows.filter((r) => !r.read && r.notLoaded).length,
      in: rows.filter((r) => r.read && r.notLoaded).length,
    },
    said: ["to reach liquidation", "during this block", "since the previous event", "of debt unpaid"].filter((s) =>
      rows.some((r) => r.words.some((w) => w.includes(s))),
    ),
  },
);
