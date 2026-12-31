"use client";

// Compound V2 position card: a slot builder for the shared position card
// (components/shared/position-card.tsx). `useCompoundV2CardSlots` turns the
// account's view and the page's live Comptroller read into one
// `PositionCardSlots`: the listing's row, drawn by the shell, and the
// position page's figures, drawn by its overview (compound-v2-first-view.tsx).
//
// A Compound V2 account is cross-collateralised through the Comptroller: one
// wallet supplies and borrows across the twenty listed markets. The two sides
// carry DIFFERENT bases, and the provenance names each: supply is the exact
// cToken balance (slot-verified Transfer replay) × the market's exchange rate
// when the chain read landed — balanceOfUnderlying, interest included — else
// the replayed deposit principal; debt is the emitted accountBorrows at the
// last borrow/repay/liquidation event, UPGRADED to the live
// borrowBalanceStored on the detail page when its chain lane lands (each
// borrow row's `live` flag names the basis).
//
// STATUS IS TWO-AXIS. The lifecycle pill says open/closed/liquidated, where
// 'liquidated' names only a CLOSED account that was liquidated. An OPEN
// account that has been liquidated (close factor 0.5 → partial liquidations;
// borrowers commonly survive, ~4.5 liquidations each across 5,864 of them)
// stays an OPEN card — its liquidation history rides the meta cluster's
// count, never the lifecycle pill.
//
// USD: prices key by MARKET, not underlying address — two markets share
// WBTC's address and cETH has no underlying address at all. Three markets are
// priced by a constant stored in the oracle with NO feed behind it (cSAI at
// $14.4263): their lines carry the flag, and any USD headline they contribute
// to says so in its receipt.

import { COMPTROLLER_POSITION_NOTES } from "@/lib/comptroller/receipt-notes";
import { peakSince } from "@/lib/shared/peak-since";
import { mainAssetFigure, useClosedPeaks, withPeaks, type ClosedPeakFlows } from "@/components/shared/closed-peak";
import { pickMainAsset } from "@/lib/shared/main-asset";
import { listWords } from "@/lib/shared/flows-sum";
import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { headReadOf, serverReadOf, stampServerRead, type ServerRead } from "@/lib/shared/server-head-read";
import { TitleTip } from "@/components/shared/reveal-tip";
import type { ReactNode } from "react";
import {
  PositionCard,
  type PositionCardHead,
  type PositionCardOutcome,
  type PositionCardSlots,
  type PositionCardStatus,
  type PositionPanelRow,
  assetsHead,
} from "@/components/shared/position-card";
import { AssetAmount } from "@/components/shared/asset-amount";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import type { AssetBreakdown } from "@/components/shared/asset-donut";
import type { AssetMark } from "@/lib/shared/asset-mark";
import { WalletPill } from "@/components/shared/wallet-pill";
import { formatUnitsExact, formatUsdValue } from "@/lib/utils/format";
import { formatUsd } from "@/lib/shared/format-event";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { TipLabel } from "@/components/shared/tip-label";
import { DEPRECATED_TIP, isCompoundV2Deprecated } from "@/lib/compound-v2/deprecated-markets";
import {
  positionSupplyCurrentProv,
  positionSupplyPrincipalProv,
  positionDebtProv,
  fixedPriceLineProv,
  borrowRateProv,
  avgBorrowRateProv,
  peakSupplyProv,
  peakDebtProv,
} from "@/lib/compound-v2/event-provenance";
import {
  compoundV2DebtUnreadProv,
  compoundV2LiveDebtProv,
  compoundV2SupplyUnreadProv,
} from "@/lib/compound-v2/position-provenance";
import type { CompoundV2ChainResponse } from "@/lib/api/fetch-compound-v2-position";
import type { CompoundV2CardCaptions } from "@/lib/compound-v2/economics";
import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import { NATIVE } from "@/lib/shared/asset-roster";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";

/** The headline over every supplied market (ui-jobs 631, V4). */
const SUPPLIED = "Supplied";
import type {
  CompoundV2PositionSummary,
  CompoundV2SupplyAmount,
  CompoundV2BorrowAmount,
  CompoundV2PeakAmount,
} from "@/lib/sources/api/compound-v2-positions";
import { ExactSpan } from "@/components/shared/amount-text";
import type { LiquidationStory } from "@/lib/shared/ctoken-liquidation-story";
import { splitDust, useDustLines } from "@/components/shared/dust-reserves";
import {
  compoundV2LineRows,
  compoundV2LiveAnswer,
  compoundV2RiskHead,
  type CompoundV2LiveRead,
} from "./compound-v2-risk-slot";
import { formatCompact, formatCompactUsd } from "@/lib/shared/format-compact";
import { heldUsd, printedUsd } from "@/lib/shared/holder-usd-receipt";
import { compoundV2DebtDollars, compoundV2UsdReceipt } from "@/lib/compound-v2/usd-receipt";
import { compoundV2LastEventDebtNote, type CompoundV2Face } from "@/lib/compound-v2/price-notes";
import { printCount } from "@/lib/shared/plural";

export interface CompoundV2PositionView {
  wallet: string;
  status: "open" | "closed" | "liquidated";
  /** The orthogonal liquidation flag — true on open survivors too. */
  everLiquidated: boolean;
  supplies: CompoundV2SupplyAmount[];
  borrows: CompoundV2BorrowAmount[];
  /** Highest recorded per-market supply / debt (closed/liquidated cards). */
  peakSupplies: CompoundV2PeakAmount[];
  peakBorrows: CompoundV2PeakAmount[];
  /** The server withheld a plumbing wallet's peaks (rails-ops decision 0024). */
  peakWithheld?: true;
  liquidationCount: number;
  /** Non-liquidation transaction count (activity-meta). */
  txCount: number;
  /** Unix seconds of the most recent event (activity-meta). */
  lastActivityAt: number;
  /** On-chain oracle USD (getUnderlyingPrice, chain-derived) per market's
   *  underlying, keyed by MARKET key. Feeds the card's USD footnotes; a
   *  market the oracle didn't price is simply absent. */
  priceByMarket?: Record<string, number>;
  /** Markets whose price is a stored constant with NO feed (the oracle's own
   *  getConfig says so) — the flag every USD surface must carry. */
  priceFixedByMarket?: Record<string, boolean>;
  /** Per-block rates × 2,628,000 blocks per market key (from the same multicall). */
  ratesByMarket?: CompoundV2PositionSummary["ratesByMarket"];
  /** The block the exchange rates, prices and rates above were read at and
   *  who answered (`CompoundV2PositionSummary.marketRead`). */
  marketRead?: CompoundV2PositionSummary["marketRead"];
  /** Each liquidation as the rows tell it, where the page holds them. */
  liquidations?: LiquidationStory[];
  /** Every row of the history, beside the transaction count (the detail page). */
  eventTotal?: number;
  /** The block of each market's last borrow, repay or liquidation event,
   *  where the page holds its rows: the block an emitted debt stands at. */
  debtBlockByMarket?: Record<string, number>;
}

/** The figure a supply line asserts: the current value (interest included)
 *  when the chain read landed, the replayed principal otherwise. */
const supplyAmount = (r: CompoundV2SupplyAmount): number => r.current ?? r.principal;

/** A market's underlying token address, for its icon: the catalog's, and
 *  the native sentinel for cETH, which holds native ETH. */
const underlyingOf = (market: string): string | undefined => {
  const m = COMPOUND_V2_MARKET_BY_KEY[market];
  return m ? (m.underlying ?? NATIVE) : undefined;
};
const markOf = (r: { market: string; symbol: string }): AssetMark => ({
  symbol: r.symbol,
  address: underlyingOf(r.market) ?? null,
});

/** On-chain oracle USD for one line, the amount × the price as its receipt
 *  shows them (lib/compound-v2/usd-receipt.ts); null when Compound didn't
 *  price it. */
function lineUsd(v: CompoundV2PositionView, market: string, amount: number): number | null {
  const p = v.priceByMarket?.[market];
  return typeof p === "number" && p > 0 ? heldUsd(amount, p) : null;
}

/** Each line's oracle USD for the dust rule (components/shared/dust-reserves);
 *  null (held) where the oracle didn't price it. */
const supplyLineUsd = (v: CompoundV2PositionView) => (r: CompoundV2PositionView["supplies"][number]) =>
  r.unread ? null : lineUsd(v, r.market, supplyAmount(r));
const borrowLineUsd = (v: CompoundV2PositionView) => (r: CompoundV2PositionView["borrows"][number]) =>
  r.unread ? null : lineUsd(v, r.market, r.amount);

function isFixed(v: CompoundV2PositionView, market: string): boolean {
  return v.priceFixedByMarket?.[market] === true;
}

/** One side's lines as the dollar receipt reads them. */
type UsdLine = { market: string; symbol: string; cSymbol: string; amount: number; amountNote: string };
const supplyNote = (r: CompoundV2SupplyAmount) =>
  r.current != null
    ? `${r.cSymbol} balance × exchangeRateStored at the market-state read`
    : `Σ(mint − redeem) of the account's ${r.symbol} events`;
const debtNote = (v: CompoundV2PositionView, r: CompoundV2BorrowAmount) =>
  r.live
    ? `borrowBalanceStored(account) on ${r.cSymbol}, the live read`
    : compoundV2LastEventDebtNote(v.debtBlockByMarket?.[r.market]);

/** A side's dollars as the card prints them and the receipt that rebuilds them, with the STRICT
 *  guard: null the moment any contributing market is unpriced, so a partial
 *  total is never asserted (it degrades to no headline). A frozen oracle
 *  constant says so on its price row. */
function sideUsd(
  v: CompoundV2PositionView,
  what: string,
  side: "supply" | "debt",
  lines: UsdLine[],
  face: CompoundV2Face,
  marketBy: ServerRead | undefined,
): { usd: number; info: Provenance } | null {
  const r = compoundV2UsdReceipt({
    what,
    lines,
    prices: v.priceByMarket,
    fixed: v.priceFixedByMarket,
    read: v.marketRead,
    face,
    via: "chain balance × Comptroller oracle getUnderlyingPrice",
  });
  if (!r) return null;
  const words = side === "supply" ? COMPTROLLER_POSITION_NOTES.suppliedUsd : COMPTROLLER_POSITION_NOTES.owedUsd;
  return { usd: printedUsd(r.usd, r.exact), info: { ...stampServerRead(r.prov, marketBy), words } };
}

/** rails-server's read (live or stored) of the market state a view's
 *  exchange rates, prices and rates come from; undefined where the web read
 *  the chain, and the receipts keep "@ head". */
const marketReadBy = (v: CompoundV2PositionView): ServerRead | undefined =>
  v.marketRead ? headReadOf(v.marketRead.head, v.marketRead.blockNumber, v.marketRead.stored) : undefined;

const ctokenOf = (market: string) => COMPOUND_V2_MARKET_BY_KEY[market]?.ctoken;
const supplyProv = (r: CompoundV2SupplyAmount, marketBy?: ServerRead) =>
  r.unread
    ? compoundV2SupplyUnreadProv(r.symbol, r.cSymbol, ctokenOf(r.market), formatUnitsExact(r.cTokensRaw, 8))
    : r.current != null
      ? stampServerRead(positionSupplyCurrentProv(r.symbol, r.cSymbol, ctokenOf(r.market), r.cTokens), marketBy)
      : positionSupplyPrincipalProv(r.symbol, ctokenOf(r.market));

/** Debt-line provenance: the live borrowBalanceStored lane when the detail
 *  page's chain read upgraded this row, the emitted-accountBorrows lane
 *  otherwise. */
const borrowProv = (r: CompoundV2BorrowAmount, readBy?: ServerRead, debtBlock?: number) => {
  const m = COMPOUND_V2_MARKET_BY_KEY[r.market];
  if (r.unread)
    return compoundV2DebtUnreadProv(r.symbol, r.cSymbol, m?.ctoken, {
      amount: formatUnitsExact(r.amountRaw, r.decimals),
      block: debtBlock,
    });
  return r.live
    ? compoundV2LiveDebtProv(r.symbol, r.cSymbol, m?.ctoken, readBy)
    : positionDebtProv(r.symbol, debtBlock, m?.ctoken);
};

/** A supply's amount with its token, a dash where its exchange rate was not
 *  read. */
const supplyFigure = (r: CompoundV2SupplyAmount) =>
  r.unread ? (
    <span data-supply-unread="">— {r.symbol}</span>
  ) : (
    <AssetAmount
      value={supplyAmount(r)}
      symbol={r.symbol}
      address={underlyingOf(r.market)}
      exact={r.current != null ? formatUnitsExact(r.cTokensRaw, 8) : String(r.principal)}
      {...(r.current != null ? { exactUnit: r.cSymbol } : {})}
    />
  );

/** A debt's amount with its token, a dash where the live read left it out. */
const debtFigure = (r: CompoundV2BorrowAmount) =>
  r.unread ? (
    <span data-debt-unread="">— {r.symbol}</span>
  ) : (
    <AssetAmount
      value={r.amount}
      symbol={r.symbol}
      address={underlyingOf(r.market)}
      exact={formatUnitsExact(r.amountRaw, r.decimals)}
    />
  );

/** "price fixed, no feed" — the inline flag on a line whose oracle price is a
 *  stored constant (the markets view's wording, carried across surfaces). */
function FixedPriceFlag({
  v,
  r,
  marketBy,
}: {
  v: CompoundV2PositionView;
  r: { market: string; symbol: string; cSymbol: string };
  marketBy?: ServerRead;
}) {
  const info = fixedPriceLineProv(r.symbol, {
    cSymbol: r.cSymbol,
    price: v.priceByMarket?.[r.market],
    read: v.marketRead,
  });
  return (
    <span className="ml-1">
      · <Prov info={stampServerRead(info, marketBy)}>fixed price set by governance</Prov>
    </span>
  );
}

/** A debt line read from the last borrow, repay or liquidation event's
 *  accountBorrows, without the interest since. */
function StaleDebtNote({ block }: { block?: number }) {
  return (
    <span
      className="text-[10px] text-rb-500"
      title="The accountBorrows the market emitted at this account's last borrow, repay or liquidation event. Interest since then is not included."
    >
      {" "}
      at the last event{block != null ? `, block ${block.toLocaleString("en-US")}` : ""}
    </span>
  );
}

/** A borrow in a deprecated market can be repaid in full by any liquidator,
 *  however healthy the account (lib/compound-v2/deprecated-markets.ts). */
function DeprecatedBorrowNote({ v }: { v: CompoundV2PositionView }) {
  const hit = v.borrows.filter((b) => isCompoundV2Deprecated(b.market));
  if (hit.length === 0) return null;
  return (
    <div className="text-xs mb-3 text-amber-700 dark:text-amber-400" data-compound-v2-deprecated-borrow="">
      <TipLabel text={`${hit.map((b) => b.symbol).join(" and ")} market deprecated`} tip={DEPRECATED_TIP} />: this
      borrow can be liquidated in full at any time.
    </div>
  );
}

/** The unpriced side's token amounts, one under another, at most three: a
 *  partial USD total is never asserted, so the amounts stand in the headline
 *  and the panel lists them all. */
function TokenStack({ lines }: { lines: ReactNode[] }) {
  const shown = lines.slice(0, 3);
  return (
    <div className="flex flex-col gap-1">
      {shown}
      {lines.length > shown.length && <span className="text-xs text-rb-500">+{lines.length - shown.length} more</span>}
    </div>
  );
}

/** A USD figure, its cents on hover: `compact` for a side of several
 *  markets, `whole` in the breakdown. The line under a one-market head writes
 *  the cents (`formatUsdValue`). */
function UsdFigure({ usd, info, form }: { usd: number; info: Provenance; form: "compact" | "whole" }) {
  return (
    <TitleTip title={formatUsdValue(usd)}>
      <Prov info={info}>{form === "compact" ? formatCompactUsd(usd) : formatUsd(usd)}</Prov>
    </TitleTip>
  );
}

/** A market's highest-recorded receipt. */
const peakProvOf = (r: CompoundV2PeakAmount, side: "supply" | "debt", from: number | undefined): Provenance =>
  peakSince(
    side === "supply" ? peakSupplyProv(r.symbol, ctokenOf(r.market)) : peakDebtProv(r.symbol, ctokenOf(r.market)),
    from,
  );

/** One market's peak amounts (highest recorded), each traced to the lane's
 *  maximum (the supply balance at a row on supply, emitted accountBorrows on
 *  debt); no USD, the token amount only. Null where nothing was recorded. */
function peakValue(
  lines: CompoundV2PeakAmount[],
  side: "supply" | "debt",
  from: number | undefined,
  /** A line whose receipt differs (the face's main market, with its ranking). */
  receiptFor?: (r: CompoundV2PeakAmount) => Provenance | undefined,
): ReactNode | null {
  if (lines.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      {lines.map((r) => (
        <div key={r.market}>
          <Prov info={receiptFor?.(r) ?? peakProvOf(r, side, from)}>
            <AssetAmount
              value={r.amount}
              symbol={r.symbol}
              address={underlyingOf(r.market)}
              exact={formatUnitsExact(r.amountRaw, r.decimals)}
              iconSize={16}
            />
          </Prov>
        </div>
      ))}
    </div>
  );
}

/** What a Compound V2 page or listing hands the card. */
export interface CompoundV2PositionCardProps {
  /** The position page's figures or a listing row. */
  surface?: "listing" | "detail";
  v: CompoundV2PositionView;
  /** The detail page's live Comptroller read: null while it is out,
   *  "failed" where it ended with no answer. */
  chain?: CompoundV2LiveRead;
  /** Detail-page captions (the borrow rate), computed from the per-market chain
   *  read (computeCompoundV2CardCaptions). Listing cards omit them. */
  captions?: CompoundV2CardCaptions;
  /** The page's Lifetime flows timeline and its read: a closed card's peak
   *  value per side (components/shared/closed-peak.tsx). */
  flows?: ClosedPeakFlows;
  /** Unix seconds: where the peaks count from, the account's last opening. */
  peaksFrom?: number;
}

/** The Compound V2 slots for the shared position card. */
export function useCompoundV2CardSlots({
  v,
  surface = "listing",
  chain: live = null,
  captions,
  flows,
  peaksFrom,
}: CompoundV2PositionCardProps): PositionCardSlots {
  const detail = surface === "detail";
  const chain = compoundV2LiveAnswer(live);
  const peakOf = useClosedPeaks(flows, v.status !== "open", {
    collateral: v.peakSupplies.map((r) => ({ symbol: r.symbol, key: r.market })),
    debt: v.peakBorrows.map((r) => ({ symbol: r.symbol, key: r.market })),
  });
  const marketBy = marketReadBy(v);
  const supplyLine = (r: CompoundV2SupplyAmount): UsdLine => ({
    market: r.market,
    symbol: r.symbol,
    cSymbol: r.cSymbol,
    amount: supplyAmount(r),
    amountNote: supplyNote(r),
  });
  const borrowLine = (r: CompoundV2BorrowAmount): UsdLine => ({
    market: r.market,
    symbol: r.symbol,
    cSymbol: r.cSymbol,
    amount: r.amount,
    amountNote: debtNote(v, r),
  });
  const oneOrMany = (n: number): CompoundV2Face => (n === 1 ? "cents" : "compact");
  const supplyUnread = v.supplies.filter((r) => r.unread);
  const collUsd =
    supplyUnread.length > 0
      ? null
      : sideUsd(v, "Supplied in USD", "supply", v.supplies.map(supplyLine), oneOrMany(v.supplies.length), marketBy);
  // The position page states debt dollars only on the live read: without it a
  // debt stands at its last event, interest since then left out, and the
  // token amount says so. The listing reads no live debt and names that block.
  const debtUnread = !compoundV2DebtDollars(detail, v.borrows);
  // The live debt is priced at the live read's own oracle prices, so its
  // amount and its price stand on one block (chain.blockNumber).
  const debtView: CompoundV2PositionView =
    detail && chain
      ? {
          ...v,
          priceByMarket: Object.fromEntries(
            chain.markets.filter((m) => m.priceUsd != null).map((m) => [m.market, m.priceUsd as number]),
          ),
          priceFixedByMarket: Object.fromEntries(chain.markets.map((m) => [m.market, !m.priceHasFeed])),
          marketRead: { blockNumber: chain.blockNumber, ...(chain.oracle ? { oracle: chain.oracle } : {}) },
        }
      : v;
  const debtBy = detail && chain ? serverReadOf(chain) : marketBy;
  const debtUsd = debtUnread
    ? null
    : sideUsd(debtView, "Borrowed in USD", "debt", v.borrows.map(borrowLine), oneOrMany(v.borrows.length), debtBy);
  // Dust lines (under a cent) leave the icon cluster and the panel's list; the
  // panel puts them behind the "N dust reserves hidden" control.
  const suppliesShown = splitDust(v.supplies, supplyLineUsd(v)).shown;
  const borrowsShown = splitDust(v.borrows, borrowLineUsd(debtView)).shown;
  const supplyLines = useDustLines(v.supplies, supplyLineUsd(v));
  const borrowLines = useDustLines(v.borrows, borrowLineUsd(debtView));

  const status: PositionCardStatus | null =
    v.status === "liquidated"
      ? { word: "Liquidated", tone: "danger" }
      : v.status === "closed"
        ? { word: "Closed", tone: "muted" }
        : null;

  const counters = {
    lastActivityAt: v.lastActivityAt,
    eventCount: v.txCount,
    eventTotal: v.eventTotal,
    countNote: txCountNote(v.liquidationCount),
    liquidationCount: v.liquidationCount,
    // The foot strip reads transactions, warnings, then the age.
    ...(detail ? { order: "age-last" as const } : {}),
  };

  // The listing names the wallet; the detail page's wallet row does.
  const identity = detail ? undefined : (
    <WalletPill wallet={v.wallet} ensName={null} filterProtocol="compound-v2" bookmark />
  );

  const ended = v.status === "closed" || v.status === "liquidated";
  // The position's name: the wallet (lib/shared/position-name.ts).
  const name = positionName({ noun: POSITION_NOUN["compound-v2"], id: v.wallet });
  const common = { status, identity, counters, name };
  const detailCommon = {
    surface: "detail" as const,
    explainer: { body: null },
    learnMore: undefined,
    menu: null,
  };

  // Closed / liquidated: the wallet holds no open markets, so each side states
  // the assets it held, and the highest recorded per-market supply and debt
  // (replayed MAX over the wallet's life, per asset; no USD) open behind the
  // press under the peak label (C19). The
  // liquidated outcome appears only here: an open survivor never reaches this
  // branch, however many liquidations its counters show.
  if (ended) {
    // Each side leads with its main market at its highest recorded balance,
    // the same on the listing row and the position page (both read the
    // listing's prices, keyed by market, `pickMainAsset`, at the market
    // read's block).
    const peakHead = (
      id: string,
      label: string,
      peakLabel: string,
      lines: CompoundV2PeakAmount[],
      side: "supply" | "debt",
    ) => {
      const pick = pickMainAsset(
        lines.map((r) => ({ ...r, key: r.market })),
        v.priceByMarket,
      );
      const figure = pick
        ? mainAssetFigure({
            main: {
              ...markOf(pick.main),
              amount: pick.main.amount,
              exact: formatUnitsExact(pick.main.amountRaw, pick.main.decimals),
            },
            receipt: peakProvOf(pick.main, side, peaksFrom),
            block: v.marketRead?.blockNumber ?? null,
            skipped: pick.skipped,
            side,
          })
        : undefined;
      // The main market's line carries the ranking row its figure carries.
      const receiptFor = (r: CompoundV2PeakAmount) =>
        figure && pick && r.market === pick.main.market ? figure.info : undefined;
      return {
        id,
        label,
        value: null,
        ...(detail
          ? {
              labelTip: v.peakWithheld
                ? "Not shown: this account mostly supplies and withdraws within one transaction, so its highest balances are not amounts it held."
                : `The most the account ${side === "supply" ? "supplied to" : "owed"} each market, replayed from the account's events.`,
            }
          : {}),
        ...(lines.length > 0
          ? assetsHead(
              peakLabel,
              lines.map(markOf),
              <span className="text-sm font-semibold tabular-nums text-foreground">
                {peakValue(lines, side, peaksFrom, receiptFor)}
              </span>,
              figure,
            )
          : {}),
      };
    };
    const heads: PositionCardHead[] = withPeaks(
      [
        peakHead("peak-collateral", CARD_VOCAB.headSupplied, CARD_VOCAB.peakSupplied, v.peakSupplies, "supply"),
        peakHead("peak-debt", CARD_VOCAB.headDebt, CARD_VOCAB.peakDebt, v.peakBorrows, "debt"),
      ],
      peakOf,
      detail,
    );
    const outcome: PositionCardOutcome = {
      word: v.status === "liquidated" ? "Liquidated" : "Closed",
      dates: outcomeDates(v) ?? [{ at: v.lastActivityAt }],
    };
    if (!detail) return { ...common, heads, outcome, surface: "listing", menu: null };
    return {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
      ...common,
      ...detailCommon,
      heads,
      outcome,
    };
  }

  const supplyUnit = (r: CompoundV2SupplyAmount) => (
    <div key={r.market}>
      <Prov info={supplyProv(r, marketBy)}>{supplyFigure(r)}</Prov>
    </div>
  );
  const borrowUnit = (r: CompoundV2BorrowAmount) => (
    <div key={r.market}>
      <Prov info={borrowProv(r, serverReadOf(chain), v.debtBlockByMarket?.[r.market])}>{debtFigure(r)}</Prov>
    </div>
  );

  // ONE oracle-USD figure leads each side (the asset cluster carries the
  // identities). When any contributing market is unpriced the token amounts
  // stand in the headline: a partial USD total is never asserted.
  const heads: PositionCardHead[] = [
    {
      id: "collateral",
      // Every supplied market, entered or not: the docs' supplied balance.
      label: SUPPLIED,
      value:
        v.supplies.length === 0 ? null : collUsd != null ? (
          <UsdFigure usd={collUsd.usd} info={collUsd.info} form="compact" />
        ) : (
          <TokenStack lines={suppliesShown.map(supplyUnit)} />
        ),
      total: collUsd != null ? { usd: collUsd.usd, info: collUsd.info } : undefined,
      assets: v.supplies.length > 0 ? <InlineAssetCluster assets={suppliesShown.map(markOf)} /> : undefined,
    },
    {
      id: "debt",
      label: CARD_VOCAB.debt,
      value:
        v.borrows.length === 0 ? null : debtUsd != null ? (
          <UsdFigure usd={debtUsd.usd} info={debtUsd.info} form="compact" />
        ) : (
          <TokenStack lines={borrowsShown.map(borrowUnit)} />
        ),
      total: debtUsd != null ? { usd: debtUsd.usd, info: debtUsd.info } : undefined,
      assets: v.borrows.length > 0 ? <InlineAssetCluster assets={borrowsShown.map(markOf)} /> : undefined,
    },
  ];
  // One market on a side: its amount with its icon, the dollars beneath (the
  // Liquity V2 headline).
  if (v.supplies.length === 1) {
    const r = v.supplies[0];
    heads[0] = {
      ...heads[0],
      value: <Prov info={supplyProv(r, marketBy)}>{supplyFigure(r)}</Prov>,
      assets: undefined,
      usd:
        collUsd != null ? (
          <span className="font-bold text-green-400">
            <Prov info={collUsd.info}>{formatUsdValue(collUsd.usd)}</Prov>
          </span>
        ) : null,
    };
  }
  if (v.borrows.length === 1) {
    const r = v.borrows[0];
    heads[1] = {
      ...heads[1],
      value: <Prov info={borrowProv(r, serverReadOf(chain), v.debtBlockByMarket?.[r.market])}>{debtFigure(r)}</Prov>,
      assets: undefined,
      usd:
        debtUsd != null ? (
          <span className="font-bold text-green-400">
            <Prov info={debtUsd.info}>{formatUsdValue(debtUsd.usd)}</Prov>
          </span>
        ) : null,
    };
  }
  // The risk headline rides the detail page's live Comptroller read; the
  // listing snapshot carries none, so a listing card asserts no risk column.
  const risk = detail ? compoundV2RiskHead(live, v.borrows.length > 0) : null;
  if (risk) heads.push(risk);

  // A state the owner must act on stays in view; the position page's notice
  // states it there (compound-v2-account-notice.tsx).
  if (!detail)
    return {
      ...common,
      notice: v.borrows.some((b) => isCompoundV2Deprecated(b.market)) ? <DeprecatedBorrowNote v={v} /> : undefined,
      heads,
      surface: "listing",
      menu: null,
    };
  // The headlines' read-mores on a detail card. A supply the live read lacks
  // stands at its deposits, so the tip names those.
  const atDeposit = v.supplies.filter((r) => r.current == null && !r.unread);
  const HEAD_TIP = {
    collateral:
      supplyUnread.length > 0
        ? `What the account supplies to Compound's markets, entered or not. The exchange rate of ${listWords(supplyUnread.map((r) => r.symbol))} was not read, so there is no total.`
        : `What the account supplies to Compound's markets, entered or not, in dollars at Compound's oracle prices, ${
            atDeposit.length === 0
              ? "the interest earned included"
              : atDeposit.length === v.supplies.length
                ? "as deposited, without interest"
                : `the interest earned included, except ${listWords(atDeposit.map((r) => r.symbol))} as deposited, without interest`
          }. Only the markets entered as collateral back its borrowing.`,
    debt: v.borrows.some((r) => r.unread)
      ? `What the account owes Compound's markets. The live read left out ${listWords(v.borrows.filter((r) => r.unread).map((r) => r.symbol))}, so there is no total.`
      : debtUnread
        ? "What the account owes Compound's markets, as each stated it at the account's last borrow, repay or liquidation event. The interest since then is not included."
        : "What the account owes Compound's markets, in dollars at Compound's oracle prices, including the interest accrued at each market's borrow rate.",
  };
  const tipped = (h: PositionCardHead): PositionCardHead =>
    h.labelTip || !(h.id === "collateral" || h.id === "debt")
      ? h
      : { ...h, labelTip: h.id === "debt" ? HEAD_TIP.debt : HEAD_TIP.collateral };

  // Each side's market rows, and the panel: the liquidation line on the left;
  // the rate, the room to borrow and the drop on the right.
  const lineRows = detail ? compoundV2LineRows(live, v.borrows.length > 0) : { collateral: [], debt: [] };
  const usdCell = (line: UsdLine, what: string, debt = false) => {
    const r = debt
      ? sideUsd(debtView, what, "debt", [line], "dollars", debtBy)
      : sideUsd(v, what, "supply", [line], "dollars", marketBy);
    return r ? <UsdFigure usd={r.usd} info={r.info} form="whole" /> : undefined;
  };
  const supplyBreakdown: AssetBreakdown = {
    assets: supplyLines.lines.map((r) => {
      const usd = supplyLineUsd(v)(r);
      return {
        id: `supply-${r.market}`,
        ...markOf(r),
        usd,
        amount: (
          <>
            <Prov info={supplyProv(r, marketBy)}>
              {r.unread ? (
                <span data-supply-unread="">—</span>
              ) : (
                <ExactSpan
                  exact={r.current != null ? formatUnitsExact(r.cTokensRaw, 8) : String(r.principal)}
                  symbol={r.current != null ? r.cSymbol : r.symbol}
                >
                  {formatCompact(supplyAmount(r))}
                </ExactSpan>
              )}
            </Prov>
            {isFixed(v, r.market) && <FixedPriceFlag v={v} r={r} marketBy={marketBy} />}
          </>
        ),
        usdText: r.unread ? undefined : usdCell(supplyLine(r), `${r.symbol} supplied in USD`),
      };
    }),
    dust: supplyLines.control ?? undefined,
  };
  const borrowBreakdown: AssetBreakdown = {
    assets: borrowLines.lines.map((r) => {
      // No dollars on the position page for a debt the live read has not reached.
      const usd = detail && !r.live ? null : lineUsd(debtView, r.market, r.amount);
      return {
        id: `borrow-${r.market}`,
        ...markOf(r),
        usd,
        amount: (
          <>
            <Prov info={borrowProv(r, serverReadOf(chain), v.debtBlockByMarket?.[r.market])}>
              {r.unread ? (
                <span data-debt-unread="">—</span>
              ) : (
                <ExactSpan exact={formatUnitsExact(r.amountRaw, r.decimals)} symbol={r.symbol}>
                  {formatCompact(r.amount)}
                </ExactSpan>
              )}
            </Prov>
            {!r.live && !r.unread && <StaleDebtNote block={v.debtBlockByMarket?.[r.market]} />}
            {isFixed(debtView, r.market) && <FixedPriceFlag v={debtView} r={r} marketBy={debtBy} />}
          </>
        ),
        usdText: detail && !r.live ? undefined : usdCell(borrowLine(r), `${r.symbol} borrowed in USD`, true),
      };
    }),
    dust: borrowLines.control ?? undefined,
  };
  const rate = captions?.borrowRate;
  const rateRows: PositionPanelRow[] = rate
    ? [
        {
          id: "borrow-rate",
          label: rate.avg ? "Average borrow APY" : "Borrow APY",
          value: (
            <Prov
              info={stampServerRead(
                rate.avg
                  ? avgBorrowRateProv(rate.legs ?? [])
                  : borrowRateProv(rate.symbol, {
                      ...rate,
                      ctoken: ctokenOf(v.borrows.find((b) => b.symbol === rate.symbol)?.market ?? ""),
                    }),
                marketBy,
              )}
            >
              {rate.pct.toFixed(2)}%
            </Prov>
          ),
          tip: rate.avg
            ? "The borrowed markets' current variable APYs, averaged by each debt's dollar value at Compound's oracle prices."
            : `The ${rate.symbol ?? "market"} market's current variable borrow APY: its borrowRatePerBlock, read from the chain, by Compound's docs' formula, 7,200 blocks a day compounded daily.`,
        },
      ]
    : [];
  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    ...common,
    ...detailCommon,
    // Each side's markets open under its headline (the chevron by the icons);
    // the panel keeps the additive values.
    heads: heads
      .map(tipped)
      .map((h) =>
        h.id === "collateral" && v.supplies.length > 1
          ? { ...h, breakdown: supplyBreakdown }
          : h.id === "debt" && v.borrows.length > 1
            ? { ...h, breakdown: borrowBreakdown }
            : h,
      ),
    outcome: undefined,
    panel: [lineRows.collateral, [...rateRows, ...lineRows.debt]],
  };
}

/** The Compound V2 account card: its slots, drawn by the shared card. */
export function CompoundV2PositionCard(props: CompoundV2PositionCardProps) {
  return <PositionCard slots={useCompoundV2CardSlots(props)} />;
}

/** Why the transaction count and the event count differ. */
const txCountNote = (liquidations: number) =>
  liquidations > 0
    ? "the count leaves out each liquidation, which is the liquidator's transaction, and one transaction can hold several rows (a liquidation and its seizure, or a repayment and a withdrawal)"
    : "one transaction can hold several rows (a repayment and a withdrawal)";

/** A liquidated card's two dates: the last liquidation, then the closing,
 *  when they fall on different days. An account liquidated more than once
 *  says the date is the last of its count. */
function outcomeDates(v: CompoundV2PositionView): { label: string; at: number }[] | undefined {
  const last = v.liquidations?.at(-1)?.at;
  if (v.status !== "liquidated" || last == null) return undefined;
  if (Math.floor(last / 86400) === Math.floor(v.lastActivityAt / 86400)) return undefined;
  const n = Math.max(v.liquidationCount, v.liquidations?.length ?? 0);
  return [
    { label: n > 1 ? `Last of ${printCount(n)} liquidations` : "Liquidated", at: last },
    { label: "Closed", at: v.lastActivityAt },
  ];
}

/** Build a card view from the listing summary row. */
export function viewFromSummary(s: CompoundV2PositionSummary): CompoundV2PositionView {
  return {
    wallet: s.wallet,
    status: s.status,
    everLiquidated: s.everLiquidated,
    supplies: s.supplies,
    borrows: s.borrows,
    peakSupplies: s.peakSupplies,
    peakBorrows: s.peakBorrows,
    peakWithheld: s.peakWithheld,
    liquidationCount: s.liquidationCount,
    txCount: s.txCount,
    lastActivityAt: s.lastActivityAt,
    priceByMarket: s.priceByMarket,
    priceFixedByMarket: s.priceFixedByMarket,
    ratesByMarket: s.ratesByMarket,
    marketRead: s.marketRead,
  };
}
