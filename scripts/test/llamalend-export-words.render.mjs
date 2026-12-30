// The sentences llamalend-export-words.test.mjs compares: each fixture event's
// as its card draws them and as the copy words them, over the variants the
// wording turns on, before its card's read is in and after. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, h, headSays, report } from "./export-words.mjs";

const { LlamalendEventExplainer } = await import("@/components/protocol/llamalend/llamalend-event-explainer");
const { LlamalendEventCard } = await import("@/components/protocol/llamalend/llamalend-event-card");
const { llamalendClauses, llamalendExplainerTeaser } = await import("@/lib/llamalend/explainer-clauses");
const { tellLlamalendEvent } = await import("@/lib/llamalend/export-events");
const { llamalendEventStateUrl, loadLlamalendEventState } = await import("@/lib/llamalend/use-event-state");
const { composeBullets, ProseExplainer, splitLead } = await import("@/lib/shared/explainer-prose");

const DIR = "scripts/fixtures/llamalend-position-page/";
const OTHER = `0x${"9".repeat(40)}`;
const DISCOUNT = 0.06;

/** Each kind of row, and each way a balance is left; a liquidation by each party, with and without converted token. */
function shapes(e) {
  const left = [
    { collateralAfter: "4", debtAfter: "900" },
    { collateralAfter: "0", debtAfter: "0" },
    { collateralAfter: undefined, debtAfter: undefined },
  ];
  const acts = ["borrow", "add_collateral", "repay", "remove_collateral"].flatMap((eventType) =>
    left.flatMap((after) =>
      ["2.5", "0"].flatMap((collateralDelta) =>
        [true, false].map((isOpen) =>
          as(e, { ...after, eventType, collateralDelta, isOpen, debtDelta: "1200.5", role: undefined }),
        ),
      ),
    ),
  );
  const parties = [
    { role: "borrower", selfLiquidation: false, liquidator: OTHER },
    { role: "borrower", selfLiquidation: false, liquidator: undefined },
    { role: "self", selfLiquidation: true, liquidator: e.wallet },
    { role: "liquidator", selfLiquidation: false, positionUser: OTHER },
  ];
  const takings = parties.flatMap((p) =>
    left.flatMap((after) =>
      ["0", "700", "1500", undefined].flatMap((convertedTaken) =>
        ["-2.5", "0"].map((collateralDelta) =>
          as(e, { ...p, ...after, convertedTaken, collateralDelta, eventType: "liquidation", debtDelta: "-1200.5" }),
        ),
      ),
    ),
  );
  return [e, ...acts, ...takings];
}

const E18 = (n) => BigInt(Math.round(n * 1e6)) * 10n ** 12n + "";
const at = (block, more) => ({
  ...{ block, hasLoan: true, collateralRaw: E18(4), convertedRaw: "0", debtRaw: E18(900) },
  ...{ n1: "10", n2: "19", healthRaw: E18(0.08), pUpRaw: E18(2000), pDownRaw: E18(1800) },
  ...{ liquidationDiscountRaw: E18(0.05), priceOracleRaw: E18(2400), basePriceRaw: E18(2500), ...more },
});
/** What the card's read answers: ordinary, inside the bands, liquidatable at its block's start, no loan before, none after. */
const STATES = [
  (b) => ({ before: at(b - 1, { healthRaw: E18(0.03), n1: "12", n2: "21" }), after: at(b) }),
  (b) => ({ before: at(b - 1, { convertedRaw: E18(300) }), after: at(b, { priceOracleRaw: E18(1900) }) }),
  (b) => ({
    before: at(b - 1, { healthRaw: E18(0.001) }),
    after: at(b, { convertedRaw: E18(50) }),
    start: { block: b, timestamp: 1, healthRaw: "-" + E18(0.002), priceOracleRaw: E18(2100) },
  }),
  (b) => ({ before: at(b - 1, { hasLoan: false }), after: at(b) }),
  (b) => ({ before: at(b - 1, { healthRaw: "-" + E18(0.01) }), after: at(b, { hasLoan: false }) }),
];
/** Holds `state` as an opened card's read would. */
const hold = (event, state) => {
  const url = llamalendEventStateUrl(event.context.data, event.blockNumber, event.wallet);
  if (!url) return null;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ controller: "", user: "", ...state(event.blockNumber) }));
  return loadLlamalendEventState(url);
};

const rows = [];
let block = 30_000_000;
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json")))
  for (const e of JSON.parse(readFileSync(DIR + f, "utf8")).timeline.events)
    for (const [i, shape] of shapes(e).entries()) {
      for (const [s, state] of [null, ...STATES].entries()) {
        // A block of its own, so each read is held for its row alone.
        const event = i === 0 && !state ? shape : { ...shape, blockNumber: (block += 10) };
        const ctx = event.context.data;
        const { txHash, blockNumber, wallet } = event;
        const coords = { txHash, blockNumber, controller: ctx.controller, user: wallet };
        const loanMark = i % 3 ? null : { loan: 2, loans: 1 + (i % 2), opens: i % 5 === 0, closes: false };
        const later = { ...e, blockNumber: blockNumber + 5 };
        const next = i % 4 ? null : { ...later, eventType: ["liquidation", "repay"][s % 2], closes: s % 3 === 0 };
        if (next) next.ctx = { ...as(later, { eventType: next.eventType, role: "borrower" }).context.data };
        const held = state ? await hold(event, state) : null;
        const nextHeld =
          held && next && s % 2 ? await hold({ ...later, context: { data: next.ctx } }, STATES[4]) : null;
        const maps = { loanMarks: new Map([[event.id, loanMark]]), next: new Map([[event.id, next]]) };
        // One shape in seven shares its block with another event.
        const place = i % 7 === 3 ? { events: 2, first: s % 2 === 0 } : null;
        const places = new Map(place ? [[event.id, place]] : []);
        const said = tellLlamalendEvent({ ...maps, places, marketDiscount: DISCOUNT })(event, new Set());
        const teaser = llamalendExplainerTeaser(ctx, coords, loanMark);
        const worded = { ctx, loanMark, marketDiscount: DISCOUNT, next, place };
        const body = held
          ? h(ProseExplainer, {
              items: composeBullets(
                splitLead(llamalendClauses({ ...worded, coords, state: held, nextState: nextHeld })).rest,
              ),
            })
          : h(LlamalendEventExplainer, { ...worded, txHash, blockNumber, wallet, skipLead: true });
        rows.push({
          id: `${f} ${event.id}, shape ${i}, read ${s}`,
          kind: `${ctx.eventType}${ctx.eventType === "liquidation" ? ` ${ctx.role}` : ""}`,
          page: drawnBullets(body, teaser),
          words: said.sentences,
          title: said.title,
          event,
          loanMark,
          read: held != null,
          notLoaded: said.notLoaded,
          reads: ctx.role !== "liquidator",
        });
      }
    }

const titled = rows.filter((_, i) => i % 23 === 0);
const card = (r) => h(LlamalendEventCard, { event: r.event, loanMark: r.loanMark });
report(
  rows.map(({ event: _, loanMark: __, ...r }) => r),
  {
    unnamed: titled.filter((r) => !headSays(card(r), r.title)).map((r) => r.title),
    by: rows.filter((r) => / · by 0x\w{4}…\w{4}$/.test(r.title)).length,
    unread: rows.filter((r) => !r.read && r.notLoaded !== r.reads).map((r) => r.id),
    inHand: rows.filter((r) => r.read && !r.notLoaded).length,
    // Read 2 has converted token in the AMM before the event.
    softSelf: rows
      .filter(
        ({ event: { context }, id }) =>
          context.data.role === "self" && (Number(context.data.convertedTaken) > 0 || id.endsWith("read 2")),
      )
      .map((r) => r.words.join(" ")),
    waits: rows.filter((r) => r.read && r.notLoaded).length,
  },
);
