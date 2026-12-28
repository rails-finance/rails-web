// The sentences pwn-export-words.test.mjs compares: each fixture event's as
// its card draws them and as the copy words them, over every kind of event,
// what its terms may state and what else its transaction may hold. Run through
// tsx.
import { wordRows } from "./export-page.mjs";
import { as, drawnBullets, h, headSays, report } from "./export-words.mjs";

const { PwnEventCard } = await import("@/components/protocol/pwn/pwn-event-card");
const { PwnEventExplainer } = await import("@/components/protocol/pwn/pwn-event-explainer");
const { tellPwnEvent } = await import("@/lib/pwn/export-events");
const { pwnExplainerTeaser } = await import("@/lib/pwn/explainer-clauses");
const { groupEventsByTx } = await import("@/lib/shared/explainer-prose");

const accrual = (basis) => ({
  ...{ basis, principal: 0.42, interest: 0.0201, total: 0.4401, totalExact: "0.4401", fixedRaw: "0", apr: 12500 },
  ...{ principalRaw: "420000000000000000", interestRaw: "20100000000000000", totalRaw: "440100000000000000" },
  ...{ minutes: 20160, from: 1756590467, to: 1757800067 },
});
const back = {
  ...{ from: `0x${"9".repeat(40)}`, to: `0x${"7".repeat(40)}`, txHash: `0x${"a".repeat(64)}` },
  ...{ blockNumber: 1, timestamp: 1756590000, priorLoanId: "57" },
};
/** What the terms owe: a fixed total, one with no interest, a yearly rate, or neither read. */
const TERMS = [
  { creditAmount: "1380", loanRepayAmount: "1490.4", accruingInterestApr: undefined },
  { creditAmount: "1380", loanRepayAmount: "1380", accruingInterestApr: undefined },
  { loanRepayAmount: undefined, accruingInterestApr: 12500 },
  { loanRepayAmount: undefined, accruingInterestApr: undefined },
];
const COLLATERAL = [
  { collateralCategory: "ERC721", collateralSymbol: "PIRATE", collateralId: "5302", collateralAmount: "1" },
  { collateralCategory: "ERC1155", collateralSymbol: "PIRATE", collateralId: "5302", collateralAmount: "3" },
  { collateralCategory: "ERC20", collateralSymbol: "WBTC", collateralId: undefined, collateralAmount: "1.5" },
  { collateralSymbol: undefined },
];
const KINDS = (e) => ({
  created: [
    { dueKind: "expiration", dueValue: String(e.timestamp + 86400 * 30) },
    { dueKind: "duration", dueValue: "1209600" },
    { dueValue: undefined },
  ].flatMap((due) =>
    [
      {},
      { collateralReturn: "unknown" },
      { collateralReturn: back },
      { collateralReturn: { ...back, from: e.context.data.lender } },
      { finalDeadline: e.timestamp + 86400 * 60, extensionCount: 1, extensionsByLender: true },
      { finalDeadline: e.timestamp + 86400 * 60, extensionCount: 4, extensionsByLender: false },
    ].map((more) => ({ ...due, ...more })),
  ),
  minted: [{ version: null }],
  paid_back: [{}, { accrued: accrual("paid") }],
  claimed: [
    ...[{ defaulted: true }, { defaulted: true, accrued: accrual("at-deadline") }],
    ...[{ defaulted: false }, { defaulted: false, accrued: accrual("paid") }],
  ],
  extended: ["v11", "v12"].flatMap((version) =>
    [e.context.data.lender, back.from, undefined].flatMap((extendedBy) => [
      { version, extendedBy, originalDefaultTimestamp: "1708597271", extendedDefaultTimestamp: "1710930071" },
      { version, extendedBy, originalDefaultTimestamp: undefined, extendedDefaultTimestamp: undefined },
    ]),
  ),
  burned: [{ version: null }],
});
/** What else the transaction may hold. */
const BESIDE = [[], ["created"], ["paid_back"], ["claimed"], ["paid_back", "claimed", "burned"]];

const rows = [];
const heads = [];
const compare = (event, siblings, id) => {
  const ctx = event.context.data;
  const beside = siblings.get(event.txHash) ?? [event];
  const coords = { txHash: event.txHash, blockNumber: event.blockNumber, loanId: ctx.loanId, version: ctx.version };
  const said = tellPwnEvent(siblings)(event, new Set());
  const body = h(PwnEventExplainer, { ctx, event, siblings: beside, skipLead: true });
  const teaser = pwnExplainerTeaser(ctx, coords, beside, event);
  rows.push({ id, kind: ctx.eventType, page: drawnBullets(body, teaser), words: said.sentences });
  if (heads.length < 400) heads.push([said.title, h(PwnEventCard, { event, siblings: beside })]);
};

let saved = 0;
const tails = wordRows("pwn-export-tails.render.mjs", "--conditions=react-server");
for (const [name, { events }] of Object.entries(tails)) {
  const siblings = groupEventsByTx(events);
  saved += events.length;
  for (const e of events) {
    compare(e, siblings, `${name} ${e.id}`);
    for (const [eventType, facts] of Object.entries(KINDS(e)))
      for (const [i, data] of facts.entries())
        for (const [t, terms] of TERMS.entries())
          for (const [c, collateral] of COLLATERAL.entries())
            for (const [b, others] of BESIDE.entries()) {
              const self = as(e, { eventType, ...terms, ...collateral, ...data });
              const beside = others.map((kind) => ({ ...as(e, { eventType: kind }), id: `${kind}:beside` }));
              compare(self, new Map([[e.txHash, [self, ...beside]]]), `${name} ${e.id} ${eventType} ${i}${t}${c}${b}`);
            }
  }
}

report(rows, { saved, unnamed: heads.filter(([title, card]) => !headSays(card, title)).map(([title]) => title) });
