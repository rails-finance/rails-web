// Run by scripts/test/unread-decimals-surfaces.test.mjs through tsx: what a
// closed position's explanation, the overview's figures, the PWN loan book and
// an event's browser title say with every token's decimals read, and with one
// token's not. Prints JSON. The loan book reads a stand-in api and chain.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const h = React.createElement;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
// The loader is a server module, and there is no request here to take an IP from.
const load = Module._load;
Module._load = (id, ...rest) => (id === "server-only" ? {} : load(id, ...rest));
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
const text = (el) =>
  renderToStaticMarkup(h(AppRouterContext.Provider, { value: {} }, el))
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
const { AmountUnread } = await import("@/components/shared/not-loaded");
const { decimalsUnreadFlag } = await import("@/lib/sources/chain/erc20-meta");
const unread = (label) => ({ decimalsUnread: [{ address: "0x1", label }] });

// ── Aave V3 ──
const { AaveV3ClosedPositionExplanation } = await import("@/components/protocol/aave-v3/aave-v3-position-explanation");
const reserve = (symbol, amount, more) => ({
  symbol,
  address: `0x${symbol}`,
  decimals: 18,
  amount,
  amountRaw: "1",
  ...more,
});
const aave = (more) =>
  text(
    h(AaveV3ClosedPositionExplanation, {
      v: {
        status: "closed",
        lastActivityAt: 1_700_000_000,
        liquidationCount: 0,
        txCount: 4,
        peakSupplies: [reserve("WETH", 12.5, more), reserve("DAI", 700)],
        peakBorrows: [reserve("USDC", 9000)],
      },
      events: [],
    }),
  );

// ── Compound V3 ──
const { CompoundClosedPositionExplanation } = await import(
  "@/components/protocol/compound/compound-position-explanation"
);
const { CompoundFirstView } = await import("@/components/protocol/compound/compound-first-view");
const V3 = await import("@/lib/compound/flows");
const { marketOf } = await import("@/lib/compound/asset-catalog");
const { rehydrateChainTimelineWire } = await import("@/lib/shared/timeline-wire");
const comet = json("scripts/verify/fixtures/compound-v3-flows.json").fixtures.find((x) => x.name === "usdc-absorbed");
const { events } = rehydrateChainTimelineWire({ events: comet.events, ...(comet.wire ? { wire: comet.wire } : {}) });
const m = marketOf(comet.market);
const prices = new Map(Object.entries(comet.prices).map(([b, p]) => [Number(b), p]));
const seizure = events.find((e) => e.context.data.eventType === "absorb_collateral");
const coll = { address: seizure.flows[0].token.toLowerCase(), symbol: seizure.context.data.assetSymbol };
const flagged = events.map((e) =>
  e.context.data.isBase ? e : { ...e, decimalsUnread: [{ address: coll.address, label: coll.symbol }] },
);
const replayOf = (rows) =>
  V3.compoundFlowReplay(V3.compoundFlowEvents(rows, m.baseToken, m.baseDecimals, prices), {
    ...m,
    now: 1_800_000_000,
    live: null,
  });
const { position } = json("scripts/fixtures/compound-v3-position-page/closed.json");
const closed = (more) => ({
  ...position,
  status: "liquidated",
  everLiquidated: true,
  liquidationCount: 1,
  dustLeft: [],
  peak: {
    borrowedBase: 5000,
    lentBase: 0,
    collateral: [{ symbol: coll.symbol, address: coll.address, decimals: 18, amount: 7.25, amountRaw: "1", ...more }],
  },
});
const figures = (v, replay) =>
  text(
    h(CompoundFirstView, {
      v,
      live: null,
      flows: { read: "done", replay },
      priceAssets: [],
      noun: "Position",
      wallet: comet.wallet ?? "0x1111111111111111111111111111111111111111",
      pagePath: "/x",
    }),
  );

// ── PWN ──
const { PwnFirstView } = await import("@/components/protocol/pwn/pwn-first-view");
const { viewFromSummary } = await import("@/lib/pwn/economics");
const loans = json("scripts/verify/fixtures/pwn-flows.json").fixtures;
const loan = loans.find((x) => x.name === "repaid-fixed-erc20").summary;
const pwn = (side) =>
  text(
    h(PwnFirstView, {
      v: viewFromSummary(side ? { ...loan, [side]: { ...loan[side], decimalsUnread: true } } : loan),
      viewer: loan.lender,
      closedAt: loan.closedAt,
      collected: true,
      priceAssets: [],
      menu: null,
    }),
  );

// ── The loan book, read from the api, its tokens from the chain ──
process.env.RAILS_API_URL = "https://api.example";
process.env.API_BEARER_TOKEN = "x";
const rowOf = (s) => ({
  ...s,
  collateralCategory: s.collateral.category,
  collateralAsset: s.collateral.address,
  collateralId: s.collateral.tokenId,
  collateralAmountRaw: s.collateral.amountRaw,
  creditCategory: "ERC20",
  creditAsset: s.credit.address,
  creditAmountRaw: s.credit.amountRaw,
  loanRepayAmountRaw: s.repayAmountRaw,
  fixedInterestAmountRaw: s.fixedInterestRaw,
});
const open = loans.find((x) => x.name === "lapsed-fixed").summary;
let chosen;
globalThis.fetch = async (input) => {
  const url = String(input);
  const body = url.includes("/api/pwn/positions")
    ? { rows: [rowOf(chosen.loan)], total: 1 }
    : {
        tokens: Object.fromEntries(
          [chosen.loan.credit, chosen.loan.collateral].map((t) => [
            t.address.toLowerCase(),
            { symbol: t.symbol, name: null, decimals: t === chosen.loan.credit ? chosen.decimals : t.decimals },
          ]),
        ),
        missing: [],
      };
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
};
const { loadPwnLoanBook } = await import("@/lib/pwn/loan-book");
const { PwnBookView } = await import("@/components/protocol/pwn/pwn-book-view");
/** The credit row alone. */
const creditRow = (book) =>
  renderToStaticMarkup(h(PwnBookView, { book }))
    .match(/<tr[^>]*data-pwn-credit[\s\S]*?<\/tr>/)[0]
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** A token's metadata is kept for the process, so each case has its token. */
const bookOf = async (address, decimals) => {
  chosen = { loan: { ...open, credit: { ...open.credit, address } }, decimals };
  return creditRow(await loadPwnLoanBook());
};

// ── Fluid: the builders over the api's rows, and what the page draws of them ──
const { buildFluidPositionRows } = await import("@/lib/sources/api/fluid-positions");
const { buildFluidTimeline } = await import("@/lib/sources/api/fluid-timeline");
const { fluidLifeOf } = await import("@/lib/fluid/life");
const { FluidFirstView } = await import("@/components/protocol/fluid/fluid-first-view");
const { FluidPositionCard } = await import("@/components/protocol/fluid/fluid-position-card");
const { fluidShareCardModel } = await import("@/lib/fluid/share-card");
const { fluidPositionToMarkdown } = await import("@/lib/fluid/position-to-markdown");
const { fluidEventHeading } = await import("@/lib/fluid/explorer");
const { vaultKindLabel } = await import("@/lib/fluid/asset-catalog");
const NFT = {
  nft_id: "7",
  vault: "0x" + "a".repeat(40),
  vault_id: "3",
  vault_type: 10000,
  supply_symbol: "WBTC",
  borrow_symbol: "USDC",
  supply_decimals: 8,
  borrow_decimals: 6,
};
const fluidRow = (o) => ({
  ...NFT,
  owner: "0x" + "b".repeat(40),
  col_net: "250000000",
  debt_net: "91234000000",
  status: "open",
  was_liquidated: false,
  fully_liquidated: false,
  event_count: 2,
  liq_count: 0,
  last_liq_ts: null,
  first_block: "1",
  first_ts: "1700000000",
  last_block: "2",
  last_ts: "1700086400",
  last_tx_hash: null,
  peak_col: "350000000",
  peak_debt: "91234000000",
  peak_basis: "chain",
  chain: { nft_id: "7", supply: "250000000", borrow: "91234000000", owner: null, updated_block: "2" },
  ...o,
});
const moves = (o, last) =>
  buildFluidTimeline(
    [
      {
        action: "deposit_borrow",
        col_amt: "350000000",
        debt_amt: "91234000000",
        c: ["0", "350000000"],
        d: ["0", "91234000000"],
      },
      last === "closed"
        ? {
            action: "withdraw_payback",
            col_amt: "-350000000",
            debt_amt: "-91234000000",
            c: ["350000000", "0"],
            d: ["91234000000", "0"],
          }
        : {
            action: "withdraw",
            col_amt: "-100000000",
            debt_amt: "0",
            c: ["350000000", "250000000"],
            d: ["91234000000", "91234000000"],
          },
    ].map(({ c, d, ...r }, i) => ({
      ...NFT,
      event_key: `e${i}`,
      block_number: String(i + 1),
      block_timestamp: String(1_700_000_000 + i * 86_400),
      tx_hash: "0x" + String(i + 1).padStart(64, "0"),
      log_index: 0,
      col_before: c[0],
      col_after: c[1],
      debt_before: d[0],
      debt_after: d[1],
      col_chain_before: c[0],
      col_chain_after: c[1],
      debt_chain_before: d[0],
      debt_chain_after: d[1],
      owner_at: "0x" + "b".repeat(40),
      ...r,
      ...o,
    })),
    "7",
  ).events;
const viewOf = (s) => ({ ...s, pair: "WBTC / USDC", vaultKindLabel: vaultKindLabel(s.vaultType) });
const fluid = (o, status = "open") => {
  const [s] = buildFluidPositionRows([fluidRow({ ...o, ...(status === "closed" ? CLOSED : {}) })]);
  const rows = moves(o, status);
  const v = viewOf(s);
  return {
    amounts: [s.settled.supply, s.settled.borrow, s.peakCol, s.peakDebt],
    named: rows.map((e) => (e.decimalsUnread ?? []).map((t) => t.label)),
    flagged: rows.map((e) => e.flows.map((f) => f.decimalsUnread === true)),
    life: (({ peakCollateral, peakDebt, unread }) => ({ peakCollateral, peakDebt, unread }))(
      fluidLifeOf(rows, true, status === "open").life,
    ),
    card: text(h(FluidPositionCard, { v, surface: "listing" })),
    first: text(
      h(FluidFirstView, {
        v,
        chain: null,
        chainPending: false,
        events: rows,
        historyComplete: true,
        priceAssets: [],
        menu: null,
      }),
    ),
    share: JSON.stringify(fluidShareCardModel(s, "7").stats),
    markdown: fluidPositionToMarkdown({ view: v, chain: null, events: rows, generatedAt: new Date(0) }),
    title: fluidEventHeading(rows[0]),
  };
};
const CLOSED = {
  status: "closed",
  col_net: "0",
  debt_net: "0",
  chain: { nft_id: "7", supply: "0", borrow: "0", owner: null, updated_block: "2" },
};
const noSupply = { supply_decimals: null };
const E18 = "2500000000000000000";
const poolRow = { vault_type: 20000, supply_symbol: null, supply_decimals: null };

// A position its liquidations emptied, its debt token's decimals not read.
const swept = json("scripts/verify/fixtures/fluid-flows.json").fixtures.find(
  (x) => x.status === "closed" && x.events.some((e) => e.context.data.eventType === "liquidated"),
);
const sweptView = {
  ...viewOf(buildFluidPositionRows([fluidRow(CLOSED)])[0]),
  supplySymbol: swept.collSymbol,
  borrowSymbol: swept.debtSymbol,
  wasLiquidated: true,
  lastLifeLiquidated: true,
};
const debtOf = [{ address: swept.debtSymbol, label: swept.debtSymbol }];
const sweptText = (events) =>
  text(
    h(FluidFirstView, {
      v: sweptView,
      chain: null,
      chainPending: false,
      events,
      historyComplete: true,
      priceAssets: [],
      menu: null,
    }),
  );

// ── Dolomite: a market the core's roster does not hold ──
const { buildDolomiteTimeline } = await import("@/lib/sources/api/dolomite-timeline");
const { dolomiteEventHeading } = await import("@/lib/dolomite/explorer");
const { dolomitePositionToMarkdown } = await import("@/lib/dolomite/position-to-markdown");
const dolomiteRow = {
  block_timestamp: "1700000000",
  block_number: "5",
  tx_index: 0,
  log_index: 1,
  tx_hash: "0x" + "5".repeat(64),
  tx_from: null,
  tx_gas_used: null,
  tx_gas_price: null,
  action: "deposit",
  leg: "self",
  leg_seq: 0,
  owner: "0x" + "b".repeat(40),
  account_number: "0",
  market_id: "9",
  delta_wei: "7250000000000000000",
  new_par: "7250000000000000000",
  par_before: null,
};
const dolomite = (roster) => {
  const { owner } = dolomiteRow;
  const [built] = buildDolomiteTimeline([dolomiteRow], owner, "0", roster).events;
  const e = {
    ...built,
    context: {
      ...built.context,
      data: {
        ...built.context.data,
        balanceAfter: "8500000000000000000",
        interestSincePrevious: "1250000000000000000",
      },
    },
  };
  const view = { status: "closed", supplies: [], borrows: [], peakSupplies: [], peakBorrows: [], txCount: 1 };
  const markdown = dolomitePositionToMarkdown({
    owner,
    accountNumber: "0",
    view,
    chain: null,
    events: [e],
    generatedAt: new Date(0),
  });
  return {
    title: dolomiteEventHeading(e),
    named: (e.decimalsUnread ?? []).length,
    row: markdown.split("\n").find((l) => l.startsWith("| 1 |")),
  };
};

// ── A vault holding ──
const { VaultPositionCard } = await import("@/components/vaults/vault-position-card");
const holding = (shareDecimals) =>
  text(
    h(VaultPositionCard, {
      row: {
        chainId: 1,
        vault: "0x" + "c".repeat(40),
        holder: "0x" + "d".repeat(40),
        family: "morpho",
        symbol: "stkGHO",
        shareDecimals,
        census: {
          block: 100,
          live: true,
          balance: "7250000000000000000",
          sharePpm: "500000",
          transferCount: 2,
          firstBlock: 1,
          lastBlock: 90,
          shape: null,
          shapeDetail: null,
          loadedAt: "2026-12-01T00:00:00Z",
        },
        live: null,
        asset: null,
        firstSeenAt: null,
        lastActivityAt: null,
        value: { usdE8: "731000000", pricedBlock: 100, assetSymbol: "GHO" },
      },
      lane: "census",
    }),
  );

// ── Browser titles ──
const { compoundEventTabWords } = await import("@/lib/compound/explorer");
const { morphoEventPageTitle } = await import("@/lib/morpho/explorer");
const { pwnEventHeading } = await import("@/lib/pwn/explorer");
const supply = events.find((e) => e.context.data.eventType === "supply_collateral");
const morpho = json("scripts/fixtures/morpho-position-page/sample.json").timeline.events.find(
  (e) => e.context.data.eventType === "borrow",
);
const made = loans
  .find((x) => x.name === "repaid-fixed-erc20")
  .events.find((e) => e.context.data.eventType === "created");
const title = (of, e, symbol) => ({ read: of(e), unread: of({ ...e, ...unread(symbol) }) });

// ── An Aave event's chart legs, and its side's ledger over them ──
const { aaveV3FocusEvents } = await import("@/lib/aave-v3/flows-timeline");
const { AaveFamilyLedgers } = await import("@/components/protocol/aave-v3/aave-family-cells");
const { EventLedgerContext } = await import("@/components/shared/event-ledger");
const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { createFlowFocusStore } = await import("@/lib/shared/flow-focus");
const { buildFlowModel, daysFromEvents } = await import("@/lib/shared/flows-timeline");
const { AAVE_V3_FLOW_BUCKETS, aaveV3FlowEvents } = await import("@/lib/aave-v3/flows-timeline");
const v3 = json("scripts/fixtures/aave-v3-position-page/sample.json").timeline.events;
const moved = v3.find((e) => e.context.data.eventType === "supply");
const reserveOf = { address: moved.flows[0].token.toLowerCase(), label: moved.flows[0].tokenSymbol };
const ones = v3.map((e) =>
  e.flows?.some((f) => f.token?.toLowerCase() === reserveOf.address) ? { ...e, decimalsUnread: [reserveOf] } : e,
);
/** Today's price of every token, $1. */
const ONE_EACH = Object.fromEntries(v3.flatMap((e) => (e.flows ?? []).map((f) => [f.token.toLowerCase(), 1])));
const legsOf = (rows) => aaveV3FocusEvents(rows, ONE_EACH).find((e) => e.id === moved.id).legs;
const Ledger = () => React.useContext(EventLedgerContext).render("collateral");
const ledger = (rows) => {
  const model = buildFlowModel({
    buckets: AAVE_V3_FLOW_BUCKETS,
    days: daysFromEvents(
      AAVE_V3_FLOW_BUCKETS.map((b) => b.key),
      aaveV3FlowEvents(v3, ONE_EACH).events,
    ),
    live: { collateralUsd: 0, debtUsd: 0, assets: [] },
    totalEvents: v3.length,
  });
  const state = { account: { before: {}, after: { totalCollateralBase: "100", totalDebtBase: "0" } }, reserves: [] };
  return text(
    h(
      FlowFocusContext.Provider,
      {
        value: {
          store: createFlowFocusStore(),
          model,
          days: null,
          events: aaveV3FocusEvents(rows, ONE_EACH),
          read: "done",
        },
      },
      h(AaveFamilyLedgers, { state, coords: {}, eventId: moved.id, eventTs: moved.timestamp }, h(Ledger)),
    ),
  );
};

process.stdout.write(
  JSON.stringify({
    coll: coll.symbol,
    legs: { token: reserveOf.label, read: legsOf(v3), unread: legsOf(ones) },
    ledger: ledger(ones),
    aave: { read: aave(), unread: aave({ decimalsUnread: true }) },
    fluid: {
      read: fluid({}),
      supply: fluid(noSupply),
      closed: { read: fluid({}, "closed"), unread: fluid(noSupply, "closed") },
      swept: {
        debt: swept.debtSymbol,
        read: sweptText(swept.events),
        unread: sweptText(swept.events.map((e) => ({ ...e, decimalsUnread: debtOf }))),
      },
      share: buildFluidPositionRows([
        fluidRow({
          ...poolRow,
          chain: { nft_id: "7", supply: E18, borrow: "1000000", owner: null, updated_block: "2" },
        }),
      ])[0].settled,
      shareEvents: moves(poolRow).map((e) => e.decimalsUnread ?? null),
      eth: moves({ supply_symbol: "ETH", supply_decimals: null })[0].decimalsUnread,
      unknownType: buildFluidPositionRows([
        fluidRow({
          ...poolRow,
          vault_type: 50000,
          chain: { nft_id: "7", supply: E18, borrow: "0", owner: null, updated_block: "2" },
        }),
      ])[0].settled,
    },
    dolomite: {
      read: dolomite(new Map([[9, { symbol: "WETH", decimals: 18 }]])),
      unread: dolomite(new Map()),
    },
    vault: { read: holding(18), unread: holding(null) },
    tips: [{ unresolved: true }, { unresolved: true, noDecimals: true }].map(
      (meta) => AmountUnread({ tokens: [{ symbol: "WETH", ...decimalsUnreadFlag(meta) }] }).props.children[0].props.tip,
    ),
    compound: {
      read: text(h(CompoundClosedPositionExplanation, { v: closed() })),
      unread: text(h(CompoundClosedPositionExplanation, { v: closed({ decimalsUnread: true }) })),
    },
    seized: {
      read: figures(closed(), replayOf(events)),
      unread: figures(closed({ decimalsUnread: true }), replayOf(flagged)),
    },
    pwn: { read: pwn(), collateral: pwn("collateral"), credit: pwn("credit") },
    book: {
      read: await bookOf("0x00000000000000000000000000000000000000a1", 6),
      unread: await bookOf("0x00000000000000000000000000000000000000a2", null),
    },
    titles: {
      compound: title((e) => compoundEventTabWords(e, "ethereum", events), supply, supply.context.data.assetSymbol),
      morpho: title((e) => morphoEventPageTitle(e, 1), morpho, morpho.context.data.loanSymbol),
      pwn: title((e) => pwnEventHeading(e), made, made.context.data.creditSymbol),
    },
  }),
);
