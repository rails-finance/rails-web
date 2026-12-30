// The sentences aave-v3-export-words.test.mjs compares: each fixture event's as
// its card draws them and as the copy words them, over the variants the
// wording turns on and what the card's reads answer. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { as, drawnBullets, drawnText, h, headSays, report, text } from "./export-words.mjs";

const { AaveV3EventExplainer } = await import("@/components/protocol/aave-v3/aave-v3-event-explainer");
const { AaveV3CtEventCard } = await import("@/components/protocol/aave-v3/aave-v3-ct-event-card");
const { AaveFamilyEmodeSwitchCard } = await import("@/components/protocol/aave-v3/aave-family-emode-switch-card");
const { OnEventPage } = await import("./family-links.providers");
const { UnseenDebtProvider, unseenDebtOf } = await import("@/components/shared/unlisted-debt-context");
const { positionStateGroups } = await import("@/hooks/useAaveV3PositionState");
const { heldRouterSale } = await import("@/hooks/useRouterSale");
const { aaveV3Neighbours } = await import("@/lib/aave-v3/event-neighbours");
const { tellAaveV3Event } = await import("@/lib/aave-v3/export-events");
const { fixtureStates } = await import("@/lib/aave-v3/fixture-states");
const { readAaveV3PageFixture } = await import("@/lib/aave-v3/position-page-fixture");
const { fetchTxLegs } = await import("@/lib/api/fetch-tx-legs");
const { feeLiquidation } = await import("@/lib/aave-v3/liquidation-fee");
const { hfLabelV3 } = await import("@/lib/aave-v3/position-state");

const DIR = "scripts/fixtures/aave-v3-position-page/";
const OTHER = `0x${"9".repeat(40)}`;
/** Contracts the registry names (lib/shared/known-infrastructure.ts), one of each kind the wording turns on. */
const KNOWN = {
  settlement: "0x9008d19f58aabd9ed0d60971565aa8510560ab41",
  router: "0x66a9893cc07d91d95644aedd05d03f95e1dba8af",
  gateway: "0xd01607c3c5ecaba394d8be377a08590149325722",
  staking: "0xce6ced23118edeb23054e06118a702797b13fc2f",
  distributor: "0x32025e0b37a79fa023112ade129ff8e22d7f7a55",
  migration: "0xb748952c7bc638f31775245964707bcc5ddfabfc",
};
const TREASURY = "0x464c71f6c2f760dda6093dcb91c24c39e5d6e18c";
const wad = (hf) => (hf == null ? null : String(BigInt(Math.round(hf * 1e6)) * BigInt(10) ** BigInt(12)));

/** As recorded, by others and through contracts; each kind of row; each swap. */
function shapes(e) {
  const d = e.context.data;
  const swap = (kind, route, more = {}) =>
    as(e, {
      eventType: "swap",
      amount: "1000",
      swap: {
        ...{ kind, route, exact: true, givenEventKey: "a", receivedEventKey: "b" },
        ...{ givenAction: "transfer_out", receivedAction: "transfer_in" },
        ...{
          receivedSymbol: "DAI",
          receivedAmount: "998.5",
          raw: {},
          orderUid: `0x${"7".repeat(112)}`,
          tradeOwner: e.wallet,
        },
        ...more,
      },
    });
  const leftover = { action: "supply", amount: "3.25", symbol: "DAI", leftover: true };
  return [
    e,
    ...["supply", "borrow", "repay"].flatMap((t) => [
      as(e, { eventType: t, poolCaller: undefined }),
      as(e, { eventType: t, poolCaller: OTHER, txFrom: OTHER }),
      as(e, { eventType: t, poolCaller: KNOWN.gateway }),
      as(e, { eventType: t, poolCaller: KNOWN.gateway, txFrom: OTHER }),
      as(e, { eventType: t, poolCaller: KNOWN.migration }),
    ]),
    as(e, { eventType: "repay", debtAfter: "0" }),
    as(e, { eventType: "repay", debtAfter: "0", useATokens: true }),
    as(e, { eventType: "repay", debtAfter: "5", useATokens: true }),
    ...[undefined, OTHER, KNOWN.settlement].map((recipient) => as(e, { eventType: "withdraw", recipient })),
    ...["transfer_in", "transfer_out"].flatMap((t) =>
      [OTHER, ...Object.values(KNOWN)].map((counterparty) => as(e, { eventType: t, counterparty })),
    ),
    as(e, {
      eventType: "liquidation",
      ...{ debtToCover: "900", liquidatedCollateralAmount: "0.5", liquidator: OTHER },
      ...{ collateralSymbol: "WETH", debtPrice: { usd: 1 }, collateralPrice: { usd: 1890 } },
    }),
    as(e, { eventType: "bad_debt_written_off" }),
    ...["collateral_swap", "debt_swap", "repay_with_collateral", "withdraw_and_swap"].map((k) => swap(k, "paraswap")),
    ...["collateral_swap", "debt_swap", "withdraw_and_swap", "supply_from_swap"].map((k) => swap(k, "cow_permit")),
    swap("debt_swap", "paraswap", { events: [{ action: "borrow", amount: "1003.25", symbol: "DAI" }, leftover] }),
    swap("repay_with_collateral", "paraswap", {
      events: [{ action: "transfer_out", amount: "1003.25", symbol: "DAI" }, leftover],
    }),
    ...(d.eventType === "liquidation" ? [as(e, { liquidator: OTHER, debtPrice: undefined })] : []),
  ];
}

/** What the card's reads answer: nothing, then a health factor after the event and what the reserve's flag did. */
const READS = [
  null,
  [1.9, true, true],
  [1.12, false, true],
  [1.02, true, false],
  [0.98, false, false],
  [null, true, true],
];
const at = (pick) => pick;
const { keep } = positionStateGroups(at, () => null);
const hold = (e, market, state) =>
  keep({ wallet: e.wallet, market, block: e.blockNumber, txHash: e.txHash }, { ...state, txHash: e.txHash });

const leg = (symbol, raw, counterparty) => ({
  ...{ token: `0x${symbol.charCodeAt(0).toString(16).repeat(20)}`, symbol, decimals: 6, raw, counterparty },
  source: "log",
});
globalThis.fetch = async (url) => {
  const q = new URL(url, "http://x").searchParams;
  const via = q.get("via") ?? KNOWN.settlement;
  return Response.json({ sent: [leg("USDC", "500000000", via)], back: [leg("DAI", "499000000", via)], to: via });
};

const rows = [];
const heads = [];
let block = 40_000_000;
const DEBTS = [{ key: "", symbol: "USDC" }];
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { wallet, market } = JSON.parse(readFileSync(DIR + f, "utf8"));
  const { events, chain, flows } = await readAaveV3PageFixture(DIR + f, wallet, market);
  // An account with no live read makes none of its cards'.
  const states = chain ? fixtureStates(events, chain, flows ?? { prices: {} }, []) : {};
  for (const e of events)
    for (const [s, shape] of shapes(e).entries())
      for (const [i, read] of READS.entries()) {
        // Each its own transaction, so each read is its own answer.
        block += 10;
        const event = { ...shape, blockNumber: block, txHash: `0x${block.toString(16).padStart(64, "0")}` };
        const debts = i % 2 && s % 2 ? DEBTS : [];
        const ctx = event.context.data;
        const list = events.map((x) => (x === e ? event : x)).map((x) => ({ ...x, wallet: event.wallet }));
        const seen = list[events.indexOf(e)];
        // Each at its own place: the ones after it follow it.
        list.forEach((x, n) => n > events.indexOf(e) && (x.blockNumber = block + n));
        const neighbours = aaveV3Neighbours(list);
        const near = neighbours.get(seen.id);
        const state = states[e.txHash];
        if (read && state) {
          const [after, was, is] = read;
          const side = (hf) => ({ ...state.account.after, healthFactor: wad(hf) });
          hold(seen, market, {
            ...state,
            account: { before: side(1.4), after: side(after) },
            reserves: state.reserves.map((r) => ({ ...r, collateral: { before: was, after: is } })),
          });
          if (near.previous)
            hold({ ...near.previous, wallet: seen.wallet }, market, {
              ...state,
              account: { before: side(2), after: side(2) },
            });
        }
        const venue =
          ctx.eventType === "transfer_out" && i > 0 && [KNOWN.settlement, KNOWN.router].includes(ctx.counterparty);
        if (venue) await fetchTxLegs(1, seen.txHash, seen.wallet, ctx.counterparty);
        const sale = venue
          ? heldRouterSale({ chainId: 1, txHash: seen.txHash, wallet: seen.wallet, counterparty: ctx.counterparty })
              ?.sale
          : undefined;
        const said = tellAaveV3Event({
          market,
          neighbours,
          sharedBlocks: new Set(),
          readBefore: () => "tooLong",
          unlisted: unseenDebtOf(debts),
        })(seen, new Set());
        const pane = h(AaveV3EventExplainer, {
          ctx: sale ? { ...ctx, sale } : ctx,
          txHash: seen.txHash,
          blockNumber: seen.blockNumber,
          owner: seen.wallet,
          // The card passes no market for a liquidation's fee.
          market: feeLiquidation(ctx, near.siblings, 1) ? undefined : market,
          id: event.id,
          siblings: near.siblings,
          previous: near.previous,
          timestamp: seen.timestamp,
        });
        rows.push({
          id: `${f} ${e.id}, shape ${s}, read ${i}`,
          kind: ctx.swap?.kind ?? ctx.eventType,
          page: drawnBullets(h(UnseenDebtProvider, { debts }, pane)),
          words: said.sentences,
          title: said.title,
          read: read != null && state != null,
          sold: sale != null,
          notLoaded: said.notLoaded,
        });
        if (f === "liquidated-last.json" && i === 0)
          heads.push([
            said.title,
            h(AaveV3CtEventCard, { event: seen, siblings: near.siblings, previous: near.previous }),
          ]);
      }
}

// A liquidation's fee: the transfer to the treasury in its transaction.
const { events } = await readAaveV3PageFixture(
  `${DIR}liquidated-last.json`,
  ...(() => {
    const { wallet, market } = JSON.parse(readFileSync(`${DIR}liquidated-last.json`, "utf8"));
    return [wallet, market];
  })(),
);
const liq = events.find((e) => e.context.data.eventType === "liquidation");
const fee = {
  ...as(liq, {
    ...{ eventType: "transfer_out", counterparty: TREASURY, amount: "0.01", reserve: liq.context.data.collateralAsset },
    ...{ reserveSymbol: liq.context.data.collateralSymbol },
  }),
  id: `${liq.id}-fee`,
};
const tell = (over) =>
  tellAaveV3Event({
    ...{ market: "core", neighbours: aaveV3Neighbours([liq, fee]), sharedBlocks: new Set() },
    ...{ readBefore: () => "tooLong", unlisted: null, ...over },
  });
for (const e of [liq, fee])
  rows.push({
    ...{ id: e.id, kind: e === fee ? "fee" : "liquidation" },
    page: drawnBullets(
      h(AaveV3EventExplainer, { ctx: e.context.data, owner: e.wallet, siblings: [liq, fee], timestamp: e.timestamp }),
    ),
    words: tell()(e, new Set()).sentences,
  });

// An e-mode change, chosen and left, with and without its read.
const switches = [
  { fromId: 0, fromLabel: null, toId: 1, toLabel: "ETH correlated", ltvBps: 9300, liquidationThresholdBps: 9500 },
  { fromId: 0, fromLabel: null, toId: 2, toLabel: null, ltvBps: null, liquidationThresholdBps: null },
  { fromId: 1, fromLabel: "ETH correlated", toId: 0, toLabel: null, ltvBps: null, liquidationThresholdBps: null },
];
const emode = [];
for (const [s, sw] of switches.entries())
  for (const read of [false, true]) {
    const e = {
      ...as(events[0], { eventType: "emode", emodeSwitch: sw, amount: undefined }),
      ...{ blockNumber: ++block, txHash: `0x${block.toString(16).padStart(64, "0")}`, id: `emode-${s}-${read}` },
    };
    if (read) {
      const side = (hf) => ({
        healthFactor: wad(hf),
        totalCollateralBase: "100",
        totalDebtBase: "50",
        ltv: "1",
        liquidationThreshold: "1",
      });
      hold(e, "chain:core", {
        complete: true,
        reserves: [],
        emode: null,
        sources: {},
        notes: [],
        account: { before: side(1.05), after: side(1.6) },
      });
    }
    const said = tell()(e, new Set());
    const card = h(AaveFamilyEmodeSwitchCard, {
      ...{ event: e, sw, pool: { name: "Aave V3 Core Pool", address: OTHER }, persistPrefix: "aave-v3" },
      ...{ market: "chain:core", hfFormat: hfLabelV3 },
    });
    heads.push([said.title, card]);
    // The event page's card stands open.
    const open = h(OnEventPage, null, card);
    emode.push({
      read,
      notLoaded: said.notLoaded,
      words: said.sentences,
      drawn: drawnText(open).includes(text(said.sentences.join(" "))),
    });
  }

report(rows, {
  unnamed: heads.filter(([title, card]) => !headSays(card, title)).map(([title]) => title),
  marks: rows.filter((r) => r.kind === "supply").every((r) => r.notLoaded === !r.read),
  sold: rows.filter((r) => r.sold).length,
  emode,
  sentences: new Set(rows.flatMap((r) => r.words.map((w) => w.replace(/[\d.,%]+/g, "#")))).size,
  shared: tell({ sharedBlocks: new Set([liq.blockNumber]) })(liq, new Set()).notLoaded,
  before: tell({ readBefore: () => () => null, neighbours: new Map([[liq.id, { siblings: [liq], before: 4 }]]) })(
    liq,
    new Set(),
  ).notLoaded,
});
