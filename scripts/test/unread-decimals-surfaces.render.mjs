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
const text = (el) =>
  renderToStaticMarkup(el)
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
const { PwnPositionExplanation } = await import("@/components/protocol/pwn/pwn-position-explanation");
const { viewFromSummary } = await import("@/lib/pwn/economics");
const loans = json("scripts/verify/fixtures/pwn-flows.json").fixtures;
const loan = loans.find((x) => x.name === "repaid-fixed-erc20").summary;
const pwn = (side) =>
  text(
    h(PwnPositionExplanation, {
      v: viewFromSummary(side ? { ...loan, [side]: { ...loan[side], decimalsUnread: true } } : loan),
      wallet: loan.lender,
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
