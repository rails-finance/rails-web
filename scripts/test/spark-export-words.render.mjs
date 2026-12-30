// The sentences spark-export-words.test.mjs compares: each fixture event's as
// its card draws them and as the copy words them, over the variants the wording
// turns on and what the card's reads answer. Run through tsx.
import { readdirSync } from "node:fs";
import { as, drawnBullets, drawnText, h, headSays, report, text } from "./export-words.mjs";

const { SparkEventExplainer } = await import("@/components/protocol/spark/spark-event-explainer");
const { SparkEventCard } = await import("@/components/protocol/spark/spark-event-card");
const { AaveFamilyEmodeSwitchCard } = await import("@/components/protocol/aave-v3/aave-family-emode-switch-card");
const { OnEventPage } = await import("./family-links.providers");
const { UnseenDebtProvider, unseenDebtOf } = await import("@/components/shared/unlisted-debt-context");
const { positionStateGroups } = await import("@/hooks/useAaveV3PositionState");
const { aaveV3Neighbours } = await import("@/lib/aave-v3/event-neighbours");
const { soleFlowAddress } = await import("@/lib/shared/format-event");
const { tellSparkEvent } = await import("@/lib/spark/export-events");
const { SPARK_TREASURY, SPARK_WETH_GATEWAY } = await import("@/lib/spark/flows-timeline");
const { sparkFeeLiquidation } = await import("@/lib/spark/liquidation-fee");
const { SPARK_POOL_IDENTITY } = await import("@/lib/spark/pool-identity");
const { readSparkPageFixture, sparkFixtureStates } = await import("@/lib/spark/position-page-fixture");
const { readFileSync } = await import("node:fs");

const DIR = "scripts/fixtures/spark-position-page/";
const OTHER = `0x${"9".repeat(40)}`;
const wad = (hf) => (hf == null ? null : String(BigInt(Math.round(hf * 1e6)) * BigInt(10) ** BigInt(12)));

/** As recorded, by others and through the gateway; each kind of row. */
function shapes(e) {
  return [
    e,
    ...["supply", "borrow", "repay"].flatMap((t) => [
      as(e, { eventType: t, poolCaller: undefined }),
      as(e, { eventType: t, poolCaller: OTHER, txFrom: OTHER }),
      as(e, { eventType: t, poolCaller: SPARK_WETH_GATEWAY }),
    ]),
    as(e, { eventType: "repay", debtAfter: "0" }),
    as(e, { eventType: "repay", debtAfter: "5" }),
    ...["0", "5"].flatMap((supplyAfter) =>
      [undefined, OTHER].map((recipient) => as(e, { eventType: "withdraw", supplyAfter, recipient })),
    ),
    as(e, { eventType: "transfer_in", counterparty: OTHER }),
    ...[OTHER, SPARK_WETH_GATEWAY, SPARK_TREASURY].map((counterparty) =>
      as(e, { eventType: "transfer_out", counterparty }),
    ),
    as(e, {
      ...{ eventType: "liquidation", debtToCover: "900", debtDelta: "-900", liquidatedCollateralAmount: "0.5" },
      ...{ collateralSymbol: "WETH", liquidator: OTHER, debtPrice: { usd: 1 }, collateralPrice: { usd: 1890 } },
    }),
    as(e, { eventType: "other" }),
  ];
}

/** What the card's reads answer: nothing, then a health factor after the event and what the reserve's switch did. */
const READS = [
  null,
  [1.9, true, true],
  [1.12, false, true],
  [1.02, true, false],
  [0.98, false, false],
  [null, true, true],
];
const { keep } = positionStateGroups(
  (pick) => pick,
  () => null,
);
const hold = (e, state) =>
  keep(
    { wallet: e.wallet, market: "spark", block: e.blockNumber, txHash: e.txHash },
    { ...state, complete: true, txHash: e.txHash },
  );
const hash = (block) => `0x${block.toString(16).padStart(64, "0")}`;

const rows = [];
const heads = [];
let block = 40_000_000;
const DEBTS = [{ key: "", symbol: "USDS" }];
const told = (over) =>
  tellSparkEvent({ sharedBlocks: new Set(), readBefore: () => "tooLong", unlisted: null, ...over });
const files = {};
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { wallet } = JSON.parse(readFileSync(DIR + f, "utf8"));
  const fixture = await readSparkPageFixture(DIR + f, wallet);
  const { events } = fixture;
  const states = sparkFixtureStates(fixture);
  files[f] = { events, states };
  for (const [at, e] of events.entries())
    for (const [s, shape] of shapes(e).entries())
      for (const [i, read] of READS.entries()) {
        // Each its own transaction, so each read is its own answer.
        block += 10;
        const event = { ...shape, blockNumber: block, txHash: hash(block) };
        const debts = i % 2 && s % 2 ? DEBTS : [];
        const ctx = event.context.data;
        // Each at its own place: the ones after it follow it.
        const list = events.map((x, n) => (n === at ? event : n > at ? { ...x, blockNumber: block + n } : x));
        const neighbours = aaveV3Neighbours(list);
        const near = neighbours.get(event.id);
        const state = states[e.txHash];
        if (read && state) {
          const [after, was, is] = read;
          const side = (hf) => ({ ...state.account.after, healthFactor: wad(hf) });
          hold(event, {
            ...state,
            account: { before: side(1.4), after: side(after) },
            reserves: state.reserves.map((r) => ({ ...r, collateral: { before: was, after: is } })),
          });
          if (near.previous)
            hold(
              { ...near.previous, wallet: event.wallet },
              { ...state, account: { before: side(2), after: side(2) } },
            );
        }
        const said = told({ neighbours, unlisted: unseenDebtOf(debts) })(event, new Set());
        const pane = h(SparkEventExplainer, {
          ...{ ctx, txHash: event.txHash, blockNumber: event.blockNumber, owner: event.wallet },
          // The card passes no market for a liquidation's fee.
          market: sparkFeeLiquidation(ctx, near.siblings) ? undefined : "spark",
          reserveAddress: soleFlowAddress(event.flows, ctx.reserveSymbol),
          ...{ id: event.id, siblings: near.siblings, previous: near.previous },
        });
        rows.push({
          id: `${f} ${e.id}, shape ${s}, read ${i}`,
          kind: ctx.eventType,
          page: drawnBullets(h(UnseenDebtProvider, { debts }, pane)),
          words: said.sentences,
          read: read != null && state != null,
          notLoaded: said.notLoaded,
        });
        if (f === "liquidated-last.json" && i === 0)
          heads.push([said.title, h(SparkEventCard, { event, siblings: near.siblings, previous: near.previous })]);
      }
}

// A liquidation's fee: the transfer to the treasury in its transaction.
const { events } = files["liquidated-last.json"];
const liq = events.find((e) => e.context.data.eventType === "liquidation");
const { collateralSymbol, collateralAsset } = liq.context.data;
const fee = {
  ...as(liq, {
    ...{
      eventType: "transfer_out",
      counterparty: SPARK_TREASURY,
      assetsDelta: "-0.01",
      reserveSymbol: collateralSymbol,
    },
    collateralAsset,
  }),
  id: `${liq.id}-fee`,
};
const pair = aaveV3Neighbours([liq, fee]);
for (const e of [liq, fee])
  rows.push({
    ...{ id: e.id, kind: e === fee ? "fee" : "liquidation" },
    page: drawnBullets(
      h(SparkEventExplainer, {
        ...{ ctx: e.context.data, owner: e.wallet, siblings: [liq, fee] },
        reserveAddress: soleFlowAddress(e.flows, e.context.data.reserveSymbol),
      }),
    ),
    words: told({ neighbours: pair })(e, new Set()).sentences,
  });

// An e-mode change, chosen and left, with and without its read.
const switches = [
  { fromId: 0, fromLabel: null, toId: 1, toLabel: "ETH", ltvBps: 9000, liquidationThresholdBps: 9300 },
  { fromId: 0, fromLabel: null, toId: 2, toLabel: null, ltvBps: null, liquidationThresholdBps: null },
  { fromId: 1, fromLabel: "ETH", toId: 0, toLabel: null, ltvBps: null, liquidationThresholdBps: null },
];
const emode = [];
for (const [s, sw] of switches.entries())
  for (const read of [false, true]) {
    block += 1;
    const e = {
      ...as(events[0], { eventType: "emode", emodeSwitch: sw }),
      ...{ blockNumber: block, txHash: hash(block), id: `emode-${s}-${read}` },
    };
    if (read) {
      const state = Object.values(files["sample.json"].states)[0];
      const side = (hf) => ({ ...state.account.after, healthFactor: wad(hf) });
      hold(e, { ...state, account: { before: side(1.05), after: side(1.6) } });
    }
    const said = told({ neighbours: new Map() })(e, new Set());
    const card = h(AaveFamilyEmodeSwitchCard, {
      ...{ event: e, sw, pool: SPARK_POOL_IDENTITY, persistPrefix: "spark", market: "spark" },
    });
    heads.push([said.title, card]);
    // The event page's card stands open.
    const open = h(OnEventPage, null, card);
    emode.push({
      ...{ read, notLoaded: said.notLoaded, words: said.sentences },
      drawn: drawnText(open).includes(text(said.sentences.join(" "))),
    });
  }

report(rows, {
  unnamed: heads.filter(([title, card]) => !headSays(card, title)).map(([title]) => title),
  marks: rows.filter((r) => r.kind === "supply").every((r) => r.notLoaded === !r.read),
  emode,
  sentences: new Set(rows.flatMap((r) => r.words.map((w) => w.replace(/[\d.,%]+/g, "#")))).size,
  shared: told({ neighbours: pair, sharedBlocks: new Set([liq.blockNumber]) })(liq, new Set()).notLoaded,
  before: told({ readBefore: () => () => null, neighbours: new Map([[liq.id, { siblings: [liq], before: 4 }]]) })(
    liq,
    new Set(),
  ).notLoaded,
});
