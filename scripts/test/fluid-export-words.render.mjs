// The sentences fluid-export-words.test.mjs compares: each fixture event's as
// its card draws them and as the copy words them, over every kind of event,
// what its row may leave out and each balance it may leave. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, h, headSays, report } from "./export-words.mjs";

const { FluidEventCard } = await import("@/components/protocol/fluid/fluid-event-card");
const { FluidEventExplainer } = await import("@/components/protocol/fluid/fluid-event-explainer");
const { tellFluidEvent } = await import("@/lib/fluid/export-events");
const { coordsFor, fluidExplainerTeaser } = await import("@/lib/fluid/explainer-clauses");
const { fluidRows } = await import("@/lib/fluid/rows");
const { groupEventsByTx } = await import("@/lib/shared/explainer-prose");

const DIR = "scripts/fixtures/fluid-position-page/";
const OTHER = `0x${"9".repeat(40)}`;
const HOLDER = `0x${"7".repeat(40)}`;
const price = { debtPerCol: 2000, liquidationPenaltyPct: 1, exact: "2000" };
/** Each kind's signed legs. */
const LEGS = {
  ...{ deposit: ["2", null], withdraw: ["-2", null], borrow: [null, "3"], payback: [null, "-3"] },
  ...{ deposit_borrow: ["2", "3"], withdraw_payback: ["-2", "-3"], deposit_payback: ["2", "-3"] },
  ...{ withdraw_borrow: ["-2", "3"], mint: [null, null], transfer: [null, null] },
};
const AFTER = ["0", "0.0000000001", "2", "7.5"];

/** The row as each kind, with each balance after it, sent by its owner and by another. */
const shapes = (e) => [
  ...Object.entries(LEGS).flatMap(([eventType, [colDelta, debtDelta]]) =>
    AFTER.flatMap((colAfter) =>
      AFTER.flatMap((debtAfter) =>
        [HOLDER, OTHER].map((who) =>
          as(e, {
            ...{ eventType, colDelta, debtDelta, colAfter, debtAfter, txFrom: who, initiator: who, ownerAt: HOLDER },
            ...{ transferFrom: eventType === "mint" ? null : HOLDER, transferTo: OTHER },
          }),
        ),
      ),
    ),
  ),
  ...["liquidated", "absorbed"].flatMap((eventType) =>
    [price, undefined].flatMap((oraclePriceAtBlock) =>
      [
        ["0", "0", true],
        ["4", "9000", false],
        ["9.9", "9000", false],
      ].flatMap(([liqSupplyAfter, liqBorrowAfter, fullyLiquidated]) =>
        [OTHER, undefined].map((liquidator) =>
          as(e, {
            ...{ eventType, oraclePriceAtBlock, liqSupplyAfter, liqBorrowAfter, fullyLiquidated, liquidator },
            ...{ liqSupplyBefore: "10", liqBorrowBefore: "10000" },
          }),
        ),
      ),
    ),
  ),
];

const rows = [];
const heads = [];
const compare = (event, siblings, mintOf, id) => {
  const [ctx, openedBy, beside] = [event.context.data, mintOf.get(event.id), siblings.get(event.txHash) ?? [event]];
  const said = tellFluidEvent(siblings, mintOf)(event, new Set());
  const body = h(FluidEventExplainer, {
    ...{ ctx, event, siblings: beside, openedBy, skipLead: true },
    ...{ txHash: event.txHash, blockNumber: event.blockNumber, wallet: event.wallet },
  });
  const teaser = fluidExplainerTeaser(ctx, coordsFor(event), beside, event, { openedBy });
  rows.push({ id, kind: ctx.eventType, page: drawnBullets(body, teaser), words: said.sentences });
  if (heads.length < 400) heads.push([said.title, h(FluidEventCard, { event, siblings: beside, openedBy })]);
};

let opened = 0;
let saved = 0;
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { events } = JSON.parse(readFileSync(DIR + f, "utf8"));
  const siblings = groupEventsByTx(events);
  const merged = fluidRows(events);
  opened += merged.mintOf.size;
  saved += events.length;
  // The rows the timeline draws, and the events that stand in another's.
  for (const e of merged.rows) compare(e, siblings, merged.mintOf, `${f} ${e.id}`);
  for (const e of events.filter((x) => merged.rowOf.has(x.id))) compare(e, siblings, new Map(), `${f} ${e.id} alone`);
  const mint = events.find((e) => e.context.data.eventType === "mint");
  for (const [i, e] of shapes(merged.rows.at(-1)).entries()) {
    compare(e, new Map(), new Map(), `${f}, shape ${i}`);
    if (/mint|transfer|liquidated|absorbed/.test(e.context.data.eventType)) continue;
    // An opening of each kind, and an operation between two moves of the NFT.
    const at = (kind, n, data) => ({
      ...as(mint, { eventType: kind, ...data }),
      ...{ id: `${kind}:x:${n}:1`, txHash: e.txHash },
    });
    const self = { ...as(e, { nftId: mint.context.data.nftId }), id: "operate:x:5:1" };
    const out = at("transfer", 4, { transferFrom: HOLDER, transferTo: OTHER });
    const back = at("transfer", 6, { transferFrom: OTHER, transferTo: HOLDER });
    const opening = at("mint", 1, { transferTo: OTHER });
    const tx = (...list) => new Map([[e.txHash, list]]);
    compare(self, tx(out, self, back), new Map(), `${f}, round trip ${i}`);
    compare(out, tx(out, self, back), new Map(), `${f}, hop ${i}`);
    compare(self, tx(opening, self, back), new Map([[self.id, opening]]), `${f}, opening ${i}`);
    compare(opening, tx(opening, self), new Map(), `${f}, mint ${i}`);
  }
}

report(rows, {
  opened,
  saved,
  unnamed: heads.filter(([title, card]) => !headSays(card, title)).map(([title]) => title),
  others: heads.filter(([title]) => / · by 0x/.test(title)).length,
});
