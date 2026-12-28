// The sentences makerdao-export-words.test.mjs compares: each fixture event's as
// its card draws them and as the copy words them, over every kind of row, what
// it may leave out, and the page's reads in and out. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, h, headSays, report } from "./export-words.mjs";

const { MakerDAOEventCard } = await import("@/components/protocol/makerdao/makerdao-event-card");
const { MakerDAOEventExplainer } = await import("@/components/protocol/makerdao/makerdao-event-explainer");
const { tellMakerEvent } = await import("@/lib/makerdao/export-events");
const {
  MakerVaultHistoryProvider,
  makerDebtSplits,
  makerLeftoverLinks,
  makerMatSteps,
  makerOwnership,
  makerPreviousAt,
  makerTxRows,
  sortedMakerEvents,
} = await import("@/lib/makerdao/vault-history");

const DIR = "scripts/fixtures/makerdao-position-page/";
const OTHER = `0x${"9".repeat(40)}`;
const HOLDER = `0x${"7".repeat(40)}`;
const PROXY = `0x${"8".repeat(40)}`;
const cup = "1234";

/** The page's history over `events`, from the fixture's reads. */
const historyOf = (events, reads, txContext) => {
  const sorted = sortedMakerEvents(events);
  const ilkAt = new Map(Object.entries(reads.ilkAt ?? {}).map(([b, r]) => [Number(b), r]));
  const auctions = new Map((reads.auctions ?? []).map((a) => [a.txHash.toLowerCase(), a]));
  const ownership = makerOwnership(sorted, txContext);
  const matSteps = [...makerMatSteps(sorted, ilkAt).steps].map(([id, m]) => [id, { ...m, change: null }]);
  return {
    ...{ ilkAt, auctions, leftover: makerLeftoverLinks(sorted, auctions), debtSplit: makerDebtSplits(sorted, true) },
    ...{ previousAt: makerPreviousAt(sorted), ownership: ownership.steps, txRows: makerTxRows(sorted), txContext },
    ...{ matSteps: new Map(matSteps), owners: ownership.owners, owner: HOLDER },
  };
};

/** The row as each kind, moving and leaving each balance, its rate read or not, sent by its owner and by another. */
const shapes = (e) => {
  const by = [
    { txFrom: HOLDER, txTo: PROXY, ownerAt: HOLDER },
    { txFrom: OTHER, txTo: PROXY, ownerAt: HOLDER },
    { txFrom: undefined, txTo: undefined, ownerAt: HOLDER },
  ];
  const moves = ["2", "0", "-2"].flatMap((dink) => ["500", "0", "-500"].map((dart) => ({ dink, dart })));
  const afters = [
    { inkAfter: "0", artAfter: "0", debtAfter: "0" },
    { inkAfter: "40", artAfter: "0", debtAfter: "0" },
    { inkAfter: "40", artAfter: "900", debtAfter: "1000" },
    { inkAfter: undefined, artAfter: undefined, debtAfter: undefined },
  ];
  return [
    ...["frob", "grab", "fork-out", "fork-in", "give", "lse-kick", "lse-take", "lse-remove", "unknown"].flatMap(
      (eventType) =>
        moves.flatMap(({ dink, dart }) =>
          afters.flatMap((after) =>
            by.flatMap((who) =>
              [false, true].map((isOpen) =>
                as(e, {
                  ...{ eventType, dink, dart, ...after, ...who, isOpen: isOpen && eventType === "frob" },
                  ...{ debtChange: isOpen ? undefined : String(Number(dart) * 1.1) },
                  ...{ giveDst: PROXY, giveDstOwner: isOpen ? undefined : OTHER, giveCaller: HOLDER },
                }),
              ),
            ),
          ),
        ),
    ),
  ];
};

const rows = [];
const heads = [];
let saved = 0;
const compare = (event, history, id) => {
  const said = tellMakerEvent({ history, ilkAt: () => undefined, txContext: () => undefined })(event, new Set());
  const within = (node) => h(MakerVaultHistoryProvider, { value: history }, node);
  const card = { ctx: event.context.data, eventId: event.id, txHash: event.txHash, blockNumber: event.blockNumber };
  rows.push({
    ...{ id, kind: event.context.data.eventType, notLoaded: said.notLoaded, words: said.sentences },
    page: drawnBullets(within(h(MakerDAOEventExplainer, card))),
  });
  if (heads.length < 400) heads.push([said.title, within(h(MakerDAOEventCard, { event }))]);
};

for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { timeline, reads } = JSON.parse(readFileSync(DIR + f, "utf8"));
  const { events } = timeline;
  saved += events.length;
  const give = events.find((e) => e.context.data.eventType === "give") ?? events[1];
  // What a give's transaction did: each party it may name.
  const contexts = [
    new Map(),
    ...[
      { kind: "dsproxy", owner: OTHER },
      { kind: "instadapp-account", owner: OTHER },
    ].flatMap((party) =>
      [null, cup].map((migratedCup) => {
        const parties = Object.fromEntries(
          [give.context.data.giveDst, give.context.data.giveCaller, PROXY, HOLDER]
            .filter(Boolean)
            .map((a) => [a, party]),
        );
        const context = {
          parties,
          migratedCup,
          from: OTHER,
          to: PROXY,
          tools: [],
          recipe: null,
          flashLoan: null,
          tokensIn: [],
        };
        return new Map(events.map((e) => [e.txHash?.toLowerCase() ?? e.id.split(":")[1], context]));
      }),
    ),
  ];
  for (const [c, txContext] of contexts.entries())
    for (const [r, read] of [reads, {}].entries()) {
      const history = historyOf(events, read, txContext);
      for (const e of events) compare(e, history, `${f} ${e.id}, reads ${r}, context ${c}`);
      for (const at of [events.length - 1])
        for (const [i, e] of shapes(events[at]).entries()) {
          if (e.context.data.eventType === "give" || c === 0)
            compare(
              e,
              historyOf(events.with(at, e), read, txContext),
              `${f} at ${at}, reads ${r}, context ${c}, shape ${i}`,
            );
        }
    }
}

report(rows, {
  saved,
  unnamed: heads.filter(([title, card]) => !headSays(card, title)).map(([title]) => title),
  marked: [...new Set(rows.filter((r) => r.notLoaded).map((r) => r.kind))].sort(),
  sentences: new Set(rows.flatMap((r) => r.words.map((w) => w.replace(/[\d.,%]+/g, "#")))).size,
});
