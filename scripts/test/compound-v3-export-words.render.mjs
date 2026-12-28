// The sentences compound-v3-export-words.test.mjs compares: each fixture
// event's as its card draws them and as the copy words them, over the variants
// the wording turns on. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, h, headSays, report } from "./export-words.mjs";

const { CompoundEventExplainer, CompoundExplainerTeaser, compoundExternal, isGroupedExplanation } = await import(
  "@/components/protocol/compound/compound-event-explainer"
);
const { CompoundEventCard } = await import("@/components/protocol/compound/compound-event-card");
const { marketOf } = await import("@/lib/compound/asset-catalog");
const { compoundEventProse } = await import("@/lib/compound/event-prose");
const { tellCompoundEvent } = await import("@/lib/compound/export-events");
const { groupEventsByTx } = await import("@/lib/shared/explainer-prose");

const DIR = "scripts/fixtures/compound-v3-position-page/";
const OTHER = `0x${"9".repeat(40)}`;
const BOT = `0x${"8".repeat(40)}`;
const BULKER = "0xa397a8c2086c554b531c02e29f3291c9704b00c7";

/** The base moved by `delta` to `after`. */
const base = (e, eventType, delta, after) =>
  as(e, {
    eventType,
    isBase: true,
    assetSymbol: "USDC",
    assetsDelta: delta,
    baseAfter: after,
    baseInterest: undefined,
  });

/** As recorded; by others; each way a base move crosses zero; each kind of row; an absorb's three outcomes. */
function shapes(e) {
  const coll = (eventType, more) =>
    as(e, { eventType, isBase: false, assetSymbol: "WETH", assetsDelta: "2.5", counterparty: OTHER, ...more });
  const absorb = (more) => ({
    ...base(e, "absorb_debt", "900", "100"),
    ...as(e, { eventType: "absorb_debt", ...more }),
  });
  return [
    e,
    as(e, { txFrom: OTHER, funder: OTHER }),
    as(e, { txFrom: OTHER, funder: BOT }),
    as(e, { txFrom: OTHER, funder: BULKER }),
    as(e, { baseAfter: undefined }),
    as(e, { baseUnsettled: true }),
    base(e, "supply", "500", "300"),
    base(e, "supply", "500", "-300"),
    base(e, "supply", "500", "800"),
    base(e, "supply", "0", "0"),
    base(e, "withdraw", "-500", "-300"),
    base(e, "withdraw", "-500", "300"),
    base(e, "withdraw", "-500", "-800"),
    base(e, "withdraw", "0", "0"),
    ...["transfer_in", "transfer_out"].map((t) => as(base(e, t, "50", "-20"), { counterparty: OTHER })),
    ...["supply_collateral", "withdraw_collateral", "transfer_collateral_in", "transfer_collateral_out"].flatMap(
      (t) => [coll(t, { baseAfter: "0" }), coll(t, { baseAfter: "-75.5" })],
    ),
    coll("absorb_collateral", { usdValue: undefined }),
    coll("absorb_collateral", { usdValue: "4100.5" }),
    absorb({ assetsDelta: "900", baseAfter: "0", usdValue: undefined }),
    absorb({ assetsDelta: "900", baseAfter: "0", usdValue: "9000", absorbedCollateral: [{ usdValue: "10" }] }),
    as(e, { eventType: "buy_collateral" }),
  ];
}

const rows = [];
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { timeline } = JSON.parse(readFileSync(DIR + f, "utf8"));
  for (const e of timeline.events)
    for (const [i, event] of shapes(e).entries())
      for (const alone of [true, false]) {
        const ctx = event.context.data;
        const all = groupEventsByTx(alone ? [event] : timeline.events.map((x) => (x === e ? event : x)));
        const siblings = all.get(event.txHash);
        const external = compoundExternal(ctx, event.wallet, 1, false);
        const prose = compoundEventProse({ ctx, market: marketOf(ctx.market), siblings, self: event, external });
        const teaser = isGroupedExplanation(prose) ? null : h(CompoundExplainerTeaser, { prose, echo: () => null });
        const said = tellCompoundEvent(all)(event, new Set());
        rows.push({
          id: `${f} ${event.id}, shape ${i}`,
          kind: ctx.eventType,
          page: drawnBullets(
            h(CompoundEventExplainer, { ctx, event, siblings, txHash: event.txHash, blockNumber: event.blockNumber }),
            teaser,
          ),
          words: said.sentences,
          title: said.title,
          event,
          external: external != null,
          notLoaded: said.notLoaded,
        });
      }
}

const titled = rows.filter((r) => r.kind !== "buy_collateral").slice(0, 200);
report(
  rows.map(({ event: _, ...r }) => r),
  {
    named: rows.filter((r) => r.kind.startsWith("transfer")).every((r) => / 0x\w{4}…\w{4}$/.test(r.title)),
    unnamed: titled.filter((r) => !headSays(h(CompoundEventCard, { event: r.event }), r.title)).map((r) => r.title),
    marked: rows.every((r) => r.notLoaded === r.external) && rows.some((r) => r.external),
  },
);
