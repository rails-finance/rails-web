// The sentences moonwell-export-words.test.mjs compares: each fixture event's
// as its card draws them and as the copy words them, over the variants the
// wording turns on. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, h, headSays, report } from "./export-words.mjs";

const { MoonwellEventExplainer, MoonwellExplainerTeaser, isGroupedMoonwellExplanation } = await import(
  "@/components/protocol/moonwell/moonwell-event-explainer"
);
const { MoonwellEventCard } = await import("@/components/protocol/moonwell/moonwell-event-card");
const { moonwellEventProse } = await import("@/lib/moonwell/event-prose");
const { MOONWELL_ETHEREUM_IDENTITY } = await import("@/lib/moonwell/deployment-context");
const { tellMoonwellEvent } = await import("@/lib/moonwell/export-events");
const { externalActor } = await import("@/lib/shared/external-actor");

const DIR = "scripts/fixtures/moonwell-position-page/";
const OTHER = `0x${"9".repeat(40)}`;
const BOT = `0x${"8".repeat(40)}`;

/** As recorded; by others; from and to nothing; each transfer's other account; each kind of liquidation. */
function shapes(e) {
  const d = e.context.data;
  const { mtoken } = MOONWELL_ETHEREUM_IDENTITY.market(d.market, d.marketSymbol);
  const move = (eventType, more) => as(e, { eventType, mTokensDelta: "12.5", counterparty: OTHER, ...more });
  const liquidated = { eventType: "liquidation", assetsDelta: "120.5", liquidator: OTHER, txFrom: BOT };
  return [
    e,
    as(e, { txFrom: OTHER, caller: BOT }),
    as(e, { mTokensAfter: "0", debtAfter: "0", debtBefore: "0" }),
    as(e, { routerProxied: true }),
    move("transfer_in"),
    move("transfer_out", { mTokensAfter: "3" }),
    move("transfer_out", { mTokensAfter: "0" }),
    move("transfer_out", { mTokensAfter: "3", caller: OTHER, txFrom: BOT }),
    move("transfer_out", { mTokensAfter: "3", counterparty: mtoken }),
    move("transfer_out", { mTokensAfter: "0", counterparty: mtoken }),
    as(e, { ...liquidated, seizeTokens: "44.25", collateralSymbol: "WETH" }),
    as(e, { ...liquidated, txFrom: OTHER, seizeTokens: "44.25", collateralSymbol: "WETH" }),
    as(e, { ...liquidated, seizeTokens: undefined, collateralSymbol: undefined }),
    as(e, { eventType: "accrue" }),
  ];
}

const rows = [];
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json")))
  for (const e of JSON.parse(readFileSync(DIR + f, "utf8")).timeline.events)
    for (const [i, event] of shapes(e).entries()) {
      const ctx = event.context.data;
      const { mtoken, mSymbol: marketLabel } = MOONWELL_ETHEREUM_IDENTITY.market(ctx.market, ctx.marketSymbol);
      const externalBy = externalActor({ txFrom: ctx.txFrom, poolCaller: ctx.caller }, event.wallet) ?? undefined;
      const { wallet, txHash, blockNumber } = event;
      const prose = moonwellEventProse({ ctx, externalBy, mtoken, marketLabel, wallet });
      const coords = { mtoken, marketLabel, chainId: 1, source: "api" };
      const teaser = isGroupedMoonwellExplanation(prose) ? null : h(MoonwellExplainerTeaser, { ctx, coords, prose });
      const said = tellMoonwellEvent(event, new Set());
      rows.push({
        id: `${f} ${event.id}, shape ${i}`,
        kind: ctx.eventType,
        page: drawnBullets(h(MoonwellEventExplainer, { ctx, txHash, blockNumber, wallet, externalBy }), teaser),
        words: said.sentences,
        title: said.title,
        event,
      });
    }

// The card's head names a transfer's other account, which its sentences leave out.
const moved = rows.filter((r) => /^transfer/.test(r.kind)).slice(0, 60);
const unnamed = moved.filter((r) => !headSays(h(MoonwellEventCard, { event: r.event }), r.title));
report(
  rows.map(({ event: _, ...r }) => r),
  { moved: moved.length, unnamed: unnamed.map((r) => r.title) },
);
