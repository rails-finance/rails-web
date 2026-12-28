// The sentences dolomite-export-words.test.mjs compares: each fixture event's as
// its card draws them and as the copy words them, over the variants the
// wording turns on. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, h, headSays, report } from "./export-words.mjs";

const { DolomiteEventExplainer } = await import("@/components/protocol/dolomite/dolomite-event-explainer");
const { DolomiteEventCard } = await import("@/components/protocol/dolomite/dolomite-event-card");
const { dolomiteExplainerTeaser } = await import("@/lib/dolomite/explainer-clauses");
const { tellDolomiteEvent } = await import("@/lib/dolomite/export-events");

const DIR = "scripts/fixtures/dolomite-position-page/";
const OTHER = `0x${"9".repeat(40)}`;
const HASHED = "71234567890123456789012345678901234567890123456789012345678901234567890123456";
const KINDS = [
  ...["deposit", "withdraw", "transfer_in", "transfer_out", "trade_taker", "trade_maker"],
  ...["liquidation", "seize_out", "seize_in", "liquidation_payout", "vaporize", "call"],
];
/** The balance before and after: above zero, onto and off it, across it each way, deeper into debt and out. */
const MOVES = [
  ["5", "9"],
  ["9", "0"],
  ["5", "-3"],
  ["-3", "5"],
  ["-3", "0"],
  ["-3", "-9"],
  ["-9", "-3"],
  [undefined, undefined],
];
/** Who the other side is, and who sent the transaction. */
const parties = (wallet) => [
  { counterparty: undefined, liquidator: undefined, otherMarketSymbol: undefined, txFrom: wallet },
  { counterparty: OTHER, liquidator: OTHER, otherMarketSymbol: "DAI", txFrom: wallet },
  { counterparty: OTHER, counterpartyAccountNumber: "0", liquidator: OTHER, txFrom: OTHER, caller: OTHER },
  { counterparty: wallet, counterpartyAccountNumber: HASHED, txFrom: wallet },
  { counterparty: wallet, counterpartyAccountNumber: "101", txFrom: OTHER, caller: OTHER },
];

const rows = [];
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { events } = JSON.parse(readFileSync(DIR + f, "utf8")).timeline;
  for (const e of events)
    for (const event of [
      e,
      ...KINDS.flatMap((eventType) =>
        MOVES.flatMap(([before, after]) =>
          parties(e.wallet).map((p) =>
            as(e, {
              ...{ counterpartyAccountNumber: undefined, caller: undefined, ...p, eventType },
              ...{ parBefore: before, parAfter: after, balanceBefore: before, balanceAfter: after },
            }),
          ),
        ),
      ),
    ])
      for (const alone of [true, false]) {
        const ctx = event.context.data;
        const siblings = alone
          ? [event]
          : events.filter((x) => x.txHash === e.txHash).map((x) => (x === e ? event : x));
        const coords = {
          txHash: event.txHash,
          blockNumber: event.blockNumber,
          owner: event.wallet,
          marketId: ctx.marketId,
        };
        const said = tellDolomiteEvent(new Map([[event.txHash, siblings]]))(event, new Set());
        rows.push({
          id: `${f} ${event.id} ${ctx.eventType} ${ctx.parBefore} to ${ctx.parAfter}`,
          kind: ctx.eventType,
          page: drawnBullets(
            h(DolomiteEventExplainer, {
              ...{ ctx, event, siblings, skipLead: true },
              ...{ txHash: event.txHash, blockNumber: event.blockNumber, wallet: event.wallet },
            }),
            dolomiteExplainerTeaser(ctx, coords, siblings, event),
          ),
          words: said?.sentences ?? null,
          title: said?.title ?? null,
          event,
        });
      }
}

report(
  rows.map(({ event: _, ...r }) => r),
  {
    named: rows
      .filter((r) => r.kind.startsWith("transfer") && r.event.context.data.counterparty)
      .every((r) => / (to|from) \S/.test(r.title)),
    actors: rows.filter((r) => / · by 0x9999…9999$/.test(r.title)).length,
    unnamed: rows
      .filter((_, i) => i % 7 === 0)
      .filter((r) => !headSays(h(DolomiteEventCard, { event: r.event }), r.title))
      .map((r) => r.title),
  },
);
