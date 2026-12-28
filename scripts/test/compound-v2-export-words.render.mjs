// The sentences compound-v2-export-words.test.mjs compares: each fixture
// event's as its card draws them and as the copy words them, over the variants
// the wording turns on. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, h, headSays, report } from "./export-words.mjs";

const { CompoundV2EventExplainer, CompoundV2ExplainerTeaser, isGroupedExplanation } = await import(
  "@/components/protocol/compound-v2/compound-v2-event-explainer"
);
const { CompoundV2EventCard } = await import("@/components/protocol/compound-v2/compound-v2-event-card");
const { compoundV2ActedBy } = await import("@/components/protocol/compound-v2/compound-v2-event-header");
const { UnseenDebtProvider, unseenDebtOf } = await import("@/components/shared/unlisted-debt-context");
const { compoundV2EventProse } = await import("@/lib/compound-v2/event-prose");
const { tellCompoundV2Event } = await import("@/lib/compound-v2/export-events");

const DIR = "scripts/fixtures/compound-v2-position-page/";
const OTHER = `0x${"9".repeat(40)}`;
const BOT = `0x${"8".repeat(40)}`;

/** As recorded; by others; from and to nothing; each transfer; each seizure leg; each kind of liquidation. */
function shapes(e) {
  const move = (eventType) => as(e, { eventType, cTokensDelta: "12.5", counterparty: OTHER });
  const liquidated = { eventType: "liquidation", assetsDelta: "120.5", liquidator: OTHER, txFrom: BOT };
  const seized = { seizeTokens: "44.25", collateralSymbol: "ETH", collateralMarket: "eth" };
  return [
    e,
    as(e, { txFrom: OTHER, caller: BOT }),
    as(e, { supplyAfter: "0", debtAfter: "0", debtBefore: "0" }),
    as(e, { debtAfter: undefined, debtBefore: undefined, supplyAfter: undefined }),
    ...["transfer_in", "transfer_out", "seize_in", "seize_out", "seize_burn"].map(move),
    as(e, { ...liquidated, ...seized, debtAfter: "3" }),
    as(e, { ...liquidated, ...seized, debtAfter: "0" }),
    as(e, { ...liquidated, seizeTokens: undefined, collateralSymbol: undefined, collateralMarket: undefined }),
    // A market the protocol had deprecated by then.
    { ...as(e, { ...liquidated, ...seized, market: "sai", marketSymbol: "SAI" }), blockNumber: 26_000_000 },
    as(e, { eventType: "accrue" }),
  ];
}

const rows = [];
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { timeline } = JSON.parse(readFileSync(DIR + f, "utf8"));
  for (const e of timeline?.events ?? [])
    for (const [i, event] of shapes(e).entries())
      for (const debts of [[], [{ key: event.context.data.market, symbol: event.context.data.marketSymbol }]])
        for (const alone of [true, false]) {
          const ctx = event.context.data;
          const siblings = alone ? [event] : timeline.events.map((x) => (x === e ? event : x));
          const externalBy = compoundV2ActedBy(event) ?? undefined;
          const prose = compoundV2EventProse({
            ctx,
            siblings,
            self: event,
            externalBy,
            blockNumber: event.blockNumber,
          });
          const teaser = isGroupedExplanation(prose) ? null : h(CompoundV2ExplainerTeaser, { prose, echo: () => null });
          const pane = h(CompoundV2EventExplainer, { ctx, event, externalBy, siblings });
          const said = tellCompoundV2Event(new Map([[event.txHash, siblings]]), unseenDebtOf(debts))(event, new Set());
          rows.push({
            id: `${f} ${event.id}, shape ${i}`,
            kind: ctx.eventType,
            page: drawnBullets(h(UnseenDebtProvider, { debts }, pane), teaser),
            words: said.sentences,
            title: said.title,
            event,
          });
        }
}

// The explanation leaves a transfer's other account, a liquidator and a seizure's other party to the head.
const named = rows.filter((r) => /^(transfer|seize_(in|out)|liquidation)/.test(r.kind)).slice(0, 120);
report(
  rows.map(({ event: _, ...r }) => r),
  {
    named: named.length,
    addressed: named.every((r) => / 0x\w{4}…\w{4}$/.test(r.title)),
    unnamed: named.filter((r) => !headSays(h(CompoundV2EventCard, { event: r.event }), r.title)).map((r) => r.title),
    distinct: new Set(rows.flatMap((r) => r.words)).size,
    withheld: rows.filter((r) => r.words.some((w) => w.includes("latest read finds debt"))).length,
  },
);
