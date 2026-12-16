// The browser entry receipt-keys.test.mjs bundles: one opened event card per path a figure's repeat registers
// through, each with a head figure the opened card states again. The stat cells (chain-truth-cells.tsx), the
// stat cells Compound and Moonwell use (chain-truth-stat-cell.tsx), the balance sheet (event-sheet.tsx), a
// CoW trade's cells (cow-trade-card.tsx), and an Aave V3 withdrawal of 0.099768069981042666 WETH through its
// head and body builders, a MakerDAO deposit of 1234.567890123456789 WETH and a Frankencoin mint of 1000.5 ZCHF
// through theirs. A card with no event (a run's summary) holds two events' figures and keys them strictly. `probe.arm()` arms the page inspector; after a pick,
// `probe.receipts()` answers the picked card registry's entries (label, value, symbol, echo) and the key each
// is known by, so the test can count the receipts one figure registers.
import { createElement as h, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import { reconstructTransition, type ChainTruthRowSpec } from "@/components/shared/chain-truth-event";
import { useChainTruthCells } from "@/components/shared/chain-truth-cells";
import { useStatCells } from "@/components/shared/chain-truth-stat-cell";
import type { EventSheet } from "@/components/shared/event-sheet";
import { CowTradeCard } from "@/components/protocol/cow/cow-trade-card";
import { useAaveV3HeadSpec } from "@/components/protocol/aave-v3/aave-v3-ct-event-header";
import { useAaveV3EventBody } from "@/components/protocol/aave-v3/aave-v3-ct-event-detail";
import type { AaveV3Context } from "@/lib/shared/types/protocols/aave-v3";
import { useMakerHeadSpec } from "@/components/protocol/makerdao/makerdao-event-header";
import { useMakerCells } from "@/components/protocol/makerdao/makerdao-cells";
import { useFrankencoinHeadSpec } from "@/components/protocol/frankencoin/frankencoin-event-header";
import { useFrankencoinCells } from "@/components/protocol/frankencoin/frankencoin-cells";
import type { FrankencoinContext, MakerDAOContext } from "@/lib/shared/types/event-shape";
import { Prov, provInspector, receiptKeyIn, receiptLabel, type Provenance } from "@/components/shared/provenance";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };

const prov = (summary: string): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  summary,
  contract: { name: "Test market" },
  verify: { kind: "none", text: "a test figure" },
});

const OFF = { off: "Not on this test card.", standard: "S129" } as const;
const SAME_BLOCK = { off: "No same-block place on a test card.", standard: "S104" } as const;

/** The shell's slots around a head and its cells or sheet. */
function slots(id: string, head: ChainTruthRowSpec, body: Pick<EventCardSlots, "cells" | "sheet">): EventCardSlots {
  return {
    event: { id, family: "test", txHash: `0x${"ab".repeat(32)}`, blockNumber: 20_000_000, timestamp: 1_750_000_000 },
    spine: { icon: "no-change", isLast: true },
    head,
    caption: head.label,
    ledgers: OFF,
    explainer: { body: null },
    learnMore: OFF,
    ...body,
  };
}

/** chain-truth-cells.tsx: a repay's signed change in the head, and the Borrowed cell's before → change → after. */
function StatCellsCard() {
  const change = prov("Amount repaid — the change the Repay log states.");
  const cells = useChainTruthCells([
    {
      key: "borrowed",
      label: "Borrowed",
      value: "8765.5",
      symbol: "USDC",
      prov: prov("Borrowed after — the debt the pool states after the event."),
      transition: reconstructTransition({
        after: "8765.5",
        change: "-1234.5",
        changeProv: change,
        beforeProv: prov("Borrowed before — after less the change."),
      }),
    },
  ]);
  const head: ChainTruthRowSpec = {
    sameBlock: SAME_BLOCK,
    label: "Repay",
    deltas: [{ value: -1234.5, symbol: "USDC", prov: change }],
  };
  return h(EventCard, { slots: slots("stat-cells", head, { cells }), avatar: null, detailOpen: true });
}

/** chain-truth-stat-cell.tsx (Compound, Moonwell): a borrow's labelled amount in the head, bare, and the Borrowed
 *  cell's signed change. */
function StatCellCard() {
  const change = prov("Amount borrowed — the Borrow log's amount.");
  const cells = useStatCells([
    {
      label: "Borrowed",
      value: "1000.25",
      symbol: "DAI",
      prov: prov("Borrowed after — accountBorrows from the Borrow log."),
      transition: reconstructTransition({
        after: "1000.25",
        change: "250.25",
        changeProv: change,
        beforeProv: prov("Borrowed before — after less the amount."),
      }),
    },
  ]);
  const head: ChainTruthRowSpec = {
    sameBlock: SAME_BLOCK,
    label: "Borrow",
    deltas: [{ value: 250.25, symbol: "DAI", prov: change, label: "Borrow", axisVerb: true }],
  };
  return h(EventCard, { slots: slots("stat-cell", head, { cells }), avatar: null, detailOpen: true });
}

/** event-sheet.tsx: a deposit's signed amount in the head, and the sheet's Deposited row. */
function SheetCard() {
  const change = prov("Collateral deposited — the AddColl log's amount.");
  const after = prov("Collateral after — the position's collateral after the event.");
  const sheet: EventSheet = {
    sides: [
      {
        side: "collateral",
        icons: ["WETH"],
        carry: [],
        rows: [
          { key: "deposited", label: "Deposited", amount: { text: "2.5", info: change, value: "2.5", symbol: "WETH" } },
        ],
        total: { none: "" },
        totalAmount: { text: "12.5", info: after, value: "12.5", symbol: "WETH" },
      },
    ],
    panels: [],
  };
  const head: ChainTruthRowSpec = {
    sameBlock: SAME_BLOCK,
    label: "Deposit",
    deltas: [{ value: 2.5, symbol: "WETH", prov: change }],
  };
  return h(EventCard, { slots: slots("sheet", head, { cells: { none: "" }, sheet }), avatar: null, detailOpen: true });
}

/** cow-trade-card.tsx: a trade's Sold and Bought in the head and in its cells. Bought carries 19 significant
 *  digits, more than a float holds. */
function CowCard() {
  const sell = { address: "0x23878914efe38d27c4d67ab83ed1b93a74d4086a", symbol: "USDC", decimals: 6 };
  const buy = { address: "0xa700b4eb416be35b2911fd5dee80678ff64ff6c9", symbol: "WETH", decimals: 18 };
  return h(CowTradeCard, {
    trade: {
      id: "26295013-12-4",
      blockNumber: 26295013,
      timestamp: 1_750_000_000,
      txHash: `0x${"cd".repeat(32)}`,
      txIndex: 12,
      logIndex: 4,
      txFrom: "0x0000000000000000000000000000000000000001",
      sellToken: sell.address,
      buyToken: buy.address,
      sellAmount: "1234500000",
      buyAmount: "7459620113031672183",
      feeAmount: "0",
      orderUid: "0x00",
      validTo: null,
      settlementTrades: 1,
    },
    sell,
    buy,
    isLast: true,
  });
}

/** aave-v3-ct-event-header.tsx and -detail.tsx: a withdrawal of 18 significant digits, the head's figure and the
 *  Supplied cell's change from the same decimal string. */
function AaveCard() {
  const ctx: AaveV3Context = {
    eventType: "withdraw",
    amount: "0.099768069981042666",
    reserveSymbol: "WETH",
    reserve: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
    supplyBefore: "1.599768069981042666",
    supplyAfter: "1.5",
  };
  const txHash = `0x${"ef".repeat(32)}`;
  const head = useAaveV3HeadSpec({ ctx, txHash, blockNumber: 20_000_001 });
  const body = useAaveV3EventBody({ ctx, txHash, blockNumber: 20_000_001 });
  return h(EventCard, {
    slots: slots("aave", head, { cells: body.cells, sheet: body.sheet ?? undefined }),
    avatar: null,
    detailOpen: true,
  });
}

/** makerdao-event-header.tsx and -cells.tsx: a deposit of 19 significant digits, the head's figure and the
 *  Collateral cell's change from the same `dink` string. */
function MakerCard() {
  const ctx: MakerDAOContext = {
    eventType: "frob",
    ilk: "ETH-A",
    collateralSymbol: "WETH",
    urn: "0x0000000000000000000000000000000000000002",
    dink: "1234.567890123456789",
    dart: "0",
    inkAfter: "2234.567890123456789",
  } as MakerDAOContext;
  const txHash = `0x${"12".repeat(32)}`;
  const coords = { txHash, blockNumber: 20_000_002, urn: ctx.urn, ilk: ctx.ilk };
  const head = useMakerHeadSpec({
    actionLabel: "Deposit",
    ctx,
    timestamp: 1_750_000_000,
    txHash,
    blockNumber: 20_000_002,
  });
  const cells = useMakerCells(ctx, coords, "maker-1");
  return h(EventCard, { slots: slots("maker", head, { cells }), avatar: null, detailOpen: true });
}

/** frankencoin-event-header.tsx and -cells.tsx: a mint of 1000.5 ZCHF, which the Debt cell's face prints to two
 *  decimals (1,000.50) and its change receipt keys on the decimal string. */
function FrankencoinCard() {
  const ctx = {
    eventType: "mint",
    hub: "v2",
    position: "0x0000000000000000000000000000000000000003",
    collateralToken: "0x0000000000000000000000000000000000000004",
    collateralSymbol: "WETH",
    collateralDecimals: 18,
    minted: "1500.5",
    mintedBefore: "500",
  } as FrankencoinContext;
  const head = useFrankencoinHeadSpec({ actionLabel: "Mint", ctx, timestamp: 1_750_000_000, blockNumber: 20_000_003 });
  const body = useFrankencoinCells({ ctx, blockNumber: 20_000_003, eventId: "fc-1", timestamp: 1_750_000_000 });
  return h(EventCard, {
    slots: slots("frankencoin", head, { cells: body.cells, sheet: body.sheet }),
    avatar: null,
    detailOpen: true,
  });
}

/** A run's summary (timeline-run-card.tsx): a card with no event, its head a +100 and a −100 USDC from two
 *  events under one receipt label. */
function RunCard() {
  const moved = prov("USDC moved — a member event's amount.");
  const row = h(
    "div",
    null,
    h(Prov, { info: moved, value: "+100", symbol: "USDC", children: "+100" }),
    " ",
    h(Prov, { info: moved, value: "−100", symbol: "USDC", children: "−100" }),
  );
  return h(EventCard, {
    slots: {
      spine: { icon: "no-change", isLast: true },
      head: { row },
      caption: "Run",
      cells: { none: "A run's figures are its members'." },
      ledgers: OFF,
      explainer: { body: null },
      learnMore: OFF,
    },
    avatar: null,
    detailOpen: true,
    group: "summary",
    nameKey: "run",
  });
}

const cards: Record<string, () => ReactNode> = {
  "stat-cells": StatCellsCard,
  "stat-cell": StatCellCard,
  sheet: SheetCard,
  cow: CowCard,
  aave: AaveCard,
  maker: MakerCard,
  frankencoin: FrankencoinCard,
  run: RunCard,
};

const root = createRoot(document.getElementById("root")!);
flushSync(() =>
  root.render(
    h(
      AppRouterContext.Provider,
      { value: router as never },
      h(
        PathnameContext.Provider,
        { value: "/test" },
        h(
          SearchParamsContext.Provider,
          { value: new URLSearchParams() as never },
          h(
            PathParamsContext.Provider,
            { value: {} },
            ...Object.entries(cards).map(([key, Card]) =>
              h("section", { key, "data-receipt-card": key }, h(Card as () => ReactNode)),
            ),
          ),
        ),
      ),
    ),
  ),
);

(window as unknown as { probe: unknown }).probe = {
  arm() {
    provInspector.setArmed(true);
  },
  receipts() {
    const pin = provInspector.getPin();
    if (!pin) return null;
    return pin.registry.getEntries().map((e) => ({
      label: receiptLabel(e.info),
      value: e.value,
      symbol: e.symbol,
      echo: !!e.echo,
      key: receiptKeyIn(pin.registry, e),
    }));
  },
};
