// The sentences maple-export-words.test.mjs compares: each fixture event's as
// its card draws them and as the copy words them, over the variants the
// wording turns on. Run through tsx.
import { readFileSync } from "node:fs";
import { as, drawnBullets, h, headSays, report } from "./export-words.mjs";

const { buildMapleTimeline } = await import("@/lib/sources/api/maple-timeline");
const { MapleEventExplainer } = await import("@/components/protocol/maple/maple-event-explainer");
const { MapleEventCard } = await import("@/components/protocol/maple/maple-event-card");
const { mapleExplainerTeaser } = await import("@/lib/maple/explainer-clauses");
const { tellMapleEvent } = await import("@/lib/maple/export-events");

const FILE = "scripts/fixtures/maple-position-page/position.json";
const OTHER = `0x${"9".repeat(40)}`;
const ROUTER = "0x134ccaaa4f1e4552ec8aecb9e4a2360ddcf8df76";
const ESCROW = "0x20b79d39bd44deee4f89b1e9d0e3b945fde06491";
const POOL_MANAGER = "0x000000000004444c5dc75cb358380d2e3de08a90";
const MOVED = ["deposit", "withdraw"];
const QUEUE = ["request", "request_decrease", "request_cancel", "request_fill"];

/** What the position is left with: shares, shares in the queue, both, neither, not stated. */
const LEFT = [
  { sharesAfter: "120.5", escrowAfter: "0" },
  { sharesAfter: "0", escrowAfter: "40.25" },
  { sharesAfter: "120.5", escrowAfter: "40.25" },
  { sharesAfter: "0", escrowAfter: "0" },
  { sharesAfter: undefined, escrowAfter: undefined },
];

function shapes(e) {
  const self = { txFrom: e.wallet, caller: e.wallet };
  const by = [self, { txFrom: OTHER, caller: OTHER }];
  const amounts = { assetsDelta: "1500.25", sharesDelta: "1250.5", requestShares: "1250.5" };
  return [
    e,
    ...[...MOVED, ...QUEUE].flatMap((eventType) =>
      LEFT.flatMap((left) =>
        by.flatMap((who) => [
          as(e, { ...amounts, ...left, ...who, eventType, isOpen: false, counterparty: undefined }),
          as(e, { ...left, ...who, eventType, isOpen: true, assetsDelta: "0", counterparty: undefined }),
        ]),
      ),
    ),
    ...["transfer_in", "transfer_out"].flatMap((eventType) =>
      [undefined, OTHER, ROUTER, ESCROW, POOL_MANAGER].flatMap((counterparty) =>
        ["900.5", undefined].flatMap((transferValue) =>
          by.map((who) => as(e, { ...amounts, ...who, eventType, counterparty, transferValue })),
        ),
      ),
    ),
  ];
}

const { wallet, timeline } = JSON.parse(readFileSync(FILE, "utf8"));
const recorded = timeline.rows.flatMap((r) => (r.kind === "event" ? [r.event] : []));
const rows = buildMapleTimeline(recorded, wallet).events.flatMap((e) =>
  shapes(e).map((event, i) => {
    const ctx = event.context.data;
    const { txHash, blockNumber } = event;
    const said = tellMapleEvent(event, new Set());
    return {
      id: `${event.id}, shape ${i}`,
      kind: ctx.eventType,
      page: drawnBullets(
        h(MapleEventExplainer, { ctx, txHash, blockNumber, wallet: event.wallet, skipLead: true }),
        mapleExplainerTeaser(ctx, { txHash, blockNumber, pool: ctx.pool, account: event.wallet }),
      ),
      words: said.sentences,
      title: said.title,
      event,
    };
  }),
);

report(
  rows.map(({ event: _, ...r }) => r),
  {
    actors: rows.filter((r) => / · by 0x9999…9999$/.test(r.title)).length,
    unnamed: rows
      .slice(0, 400)
      .filter((r) => !headSays(h(MapleEventCard, { event: r.event }), r.title))
      .map((r) => r.title),
  },
);
