// The states fx-last-loan.test.mjs reads: raw rows through the page's
// timeline builder, then the card, its Explanation, the share image's word and
// the export. Run through tsx, because the components import through `@/`.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { buildFxTimeline } = await import("@/lib/sources/api/fx-timeline");
const { fxLoans, fxLastLoan } = await import("@/lib/fx/loans");
const { fxShareCardModel } = await import("@/lib/fx/share-card");
const { fxPositionToMarkdown } = await import("@/lib/fx/position-to-markdown");
const { FxPositionCard } = await import("@/components/protocol/fx/fx-position-card");
const { FxOverview } = await import("@/components/protocol/fx/fx-first-view");

const draw = (el) =>
  renderToStaticMarkup(el)
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

const T0 = 1_750_000_000;
const WAD = "000000000000000000";
const hash = (n) => "0x" + String(n).padStart(64, "0");

/** One raw row at block `b`: the shares it leaves and what it moved. */
const row = (b, action, shares, more = {}) => ({
  action,
  block_number: String(b),
  block_timestamp: String(T0 + b * 12),
  tx_index: 1,
  log_index: 1,
  tx_hash: hash(b),
  tx_from: null,
  tx_gas_used: null,
  tx_gas_price: null,
  delta_colls: null,
  delta_debts: null,
  protocol_fees: null,
  liq_colls: null,
  liq_fxusd_debts: null,
  liq_stable_debts: null,
  snap_tick: "10",
  snap_coll_shares: shares,
  snap_debt_shares: shares,
  snap_price: null,
  is_open_event: b === 1,
  empties_position: shares === "0",
  implied_debt_after: "0",
  ...more,
});
const fund = (b) => row(b, "operate", "100", { delta_colls: `1${WAD}`, delta_debts: `1000${WAD}` });
const close = (b) => row(b, "operate", "0", { delta_colls: `-1${WAD}`, delta_debts: `-1000${WAD}` });
const seize = (b, left = "0") =>
  row(b, "liquidate", left, { delta_debts: `-900${WAD}`, liq_colls: `1${WAD}`, liq_fxusd_debts: `900${WAD}` });
/** A keeper's call that found nothing left to take. */
const nothing = (b, more = {}) => row(b, "liquidate", "0", { liq_colls: "0", liq_fxusd_debts: "0", ...more });

const UNREAD = { settled: true, value: null };
const read = (events, { closed = true, liquidations = 1, ...more } = {}) => {
  const { position, events: built } = buildFxTimeline({
    position: {
      pool_key: "wsteth",
      position: "7",
      n_operates: 2,
      n_liquidations: liquidations,
      ever_liquidated: liquidations > 0,
      implied_debt: "0",
      chain_raw_colls: closed ? "0" : `1${WAD}`,
      chain_raw_debts: closed ? "0" : `1000${WAD}`,
      chain_closed: closed,
      chain_block: "99",
    },
    events,
    totalEvents: events.length,
    ...more,
  });
  const loans = fxLoans(built);
  const lastLoan = fxLastLoan(loans, position.status);
  const view = { ...position, lastLoan };
  return {
    loans,
    lastLoan,
    image: fxShareCardModel(position, "wsteth-7", built).status,
    card: draw(React.createElement(FxPositionCard, { v: view, surface: "detail" })),
    says: draw(
      React.createElement(FxOverview, {
        v: position,
        events: built,
        historyComplete: !more.cutoffBlock,
        flowRows: null,
        flowsPending: false,
        priceAssets: [],
        menu: null,
        reads: { terms: UNREAD, prices: UNREAD },
      }),
    ),
    export: fxPositionToMarkdown({ view, events: built, moved: null, generatedAt: new Date(0) }),
  };
};

const pool = {
  kind: "liquidate",
  block_number: "2",
  block_timestamp: String(T0 + 24),
  log_index: 5,
  tx_hash: hash(2),
  tx_from: null,
  tick: null,
  position_tick: "10",
  moved_to_tick: "-32768",
  colls: `5${WAD}`,
  fx_usd_debts: `4000${WAD}`,
  stable_debts: "0",
};
const noSnapshot = { snap_coll_shares: null, empties_position: false };

process.stdout.write(
  JSON.stringify({
    reopenedClosed: read([fund(1), seize(2), fund(3), close(4)]),
    reopenedOpen: read([fund(1), seize(2), fund(3)], { closed: false }),
    liquidatedLast: read([fund(1), close(2), fund(3), seize(4)]),
    partThenClosed: read([fund(1), seize(2, "40"), close(3)]),
    poolWide: read([fund(1)], { socialized: [pool] }),
    poolWideThenClosed: read([fund(1), fund(3), close(4)], { socialized: [pool] }),
    keeperAfterClose: read([fund(1), close(2), nothing(3)], { liquidations: 0 }),
    keeperAfterCloseBare: read([fund(1), close(2), nothing(3, noSnapshot)], { liquidations: 0 }),
    keeperBetween: read([fund(1), seize(2), nothing(3), fund(4), close(5)]),
    keeperBetweenBare: read([fund(1), seize(2), nothing(3, noSnapshot), fund(4), close(5)]),
    windowed: read([fund(3), close(4)], { cutoffBlock: 3 }),
    severalEarlier: read([fund(1), seize(2), fund(3), seize(4), fund(5), close(6)], { liquidations: 2 }),
    // One block: the liquidation is in the earlier transaction, at the higher log.
    oneBlock: read([fund(1), { ...seize(2), log_index: 9 }, { ...fund(2), tx_index: 2, tx_hash: hash(22) }, close(3)]),
    // The same with a row whose transaction is not placed: the log order stands.
    oneBlockUnplaced: read([
      fund(1),
      { ...seize(2), log_index: 1, tx_index: null },
      { ...fund(2), log_index: 9, tx_hash: hash(22) },
      close(3),
    ]),
    // The row that emptied it has no snapshot: unknown, unless the pool was read there.
    emptyingUnread: read([fund(1), { ...seize(2), ...noSnapshot }, fund(3), close(4)]),
    emptyingUnreadThenKeeper: read([
      fund(1),
      { ...seize(2), ...noSnapshot },
      nothing(3, noSnapshot),
      fund(4),
      close(5),
    ]),
    emptyingRead: read([
      fund(1),
      { ...seize(2), ...noSnapshot, chain_colls_after: "0", chain_debts_after: "0" },
      fund(3),
      close(4),
    ]),
    closingUnread: read([fund(1), seize(2), fund(3), { ...close(4), ...noSnapshot }]),
    undated: read([fund(1), { ...seize(2), block_timestamp: null }, fund(3), close(4)]),
    reopeningUnlisted: read([fund(1), seize(2)], { closed: false }),
  }),
);
