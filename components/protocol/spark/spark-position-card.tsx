"use client";

// SparkLend position card: a slot builder for the shared position card
// (components/shared/position-card.tsx, rails-ops TO-DO-position-card 322).
// `useSparkCardSlots` turns the account's view and the page's live Pool read
// into one `PositionCardSlots` object: the listing row draws it as a card, and
// the position page's overview (spark-first-view.tsx) reads its figures.
//
// A SparkLend account is cross-collateralised: one wallet supplies and borrows
// many reserves. Each reserve's supplied / borrowed balance is the index's
// scaled-balance reduction (0008/0011): the current rebased figure, interest
// included, equal to the spToken / variableDebtToken `balanceOf` at the
// indexed head. The headlines are each side's oracle-USD total with its asset
// cluster, and the panel lists the reserves one row each. A listing card
// carries no health factor (rails-ops decision 0018): the position page's
// Pool.getUserAccountData read is the only health factor the card shows.

import { AAVE_V3_CHANGED_SINCE_REFRESH } from "@/lib/aave-v3/listing-visibility";
import { fallText } from "@/lib/shared/price-fall";
import { RevealTip, TitleTip } from "@/components/shared/reveal-tip";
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
import { formatDate } from "@/lib/date";
import { HeadingTip } from "@/components/shared/tip-label";
import { AssetAmount } from "@/components/shared/asset-amount";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import { AssetBreakdownPanel, type AssetBreakdown } from "@/components/shared/asset-donut";
import { TokenAmountNotLoaded, loadedMarks } from "@/components/shared/not-loaded";
import { peakSince } from "@/lib/aave-family/last-life";
import { mainAssetFigure, useClosedPeaks, withPeaks, type ClosedPeakFlows } from "@/components/shared/closed-peak";
import { pickMainAsset, splitSupplied } from "@/lib/shared/main-asset";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { WalletPill } from "@/components/shared/wallet-pill";
import { formatUnitsExact, formatUsdValue } from "@/lib/utils/format";
import { Prov, type Provenance } from "@/components/shared/provenance";
import {
  positionSupplyProv,
  positionDebtProv,
  sparkUsdProvOnchain,
  sparkInterestCaptionProv,
  sparkPeakSupplyProv,
  sparkPeakBorrowProv,
  sparkLiqPriceProv,
  sparkLiqDropProv,
  type SparkPricedLeg,
} from "@/lib/spark/event-provenance";
import { accountDataProv, borrowApyProv, avgBorrowApyProv } from "@/lib/spark/position-provenance";
import { AAVE_FAMILY_TERMS } from "@/lib/aave-family/terms";
import type { PositionHeadStamp } from "@/lib/api/fetch-aave-v3-position";
import { BalanceDate } from "@/components/shared/balance-date";
import { laterEventNotice } from "@/components/protocol/aave-family/later-event-notice";
import { noCollateralLeft, noFigureWords } from "@/lib/aave-family/liquidation-read";
import { pastLiquidationLine } from "@/lib/shared/liquidation-next";
import { sparkLiquidationRead, type SparkCardCaptions } from "@/lib/spark/economics";
import { sparkPeakTip } from "@/lib/spark/ending";
import { sparkPositionModal } from "@/lib/spark/event-templates";
import { formatUsd } from "@/lib/shared/format-event";
import { fmtLiqPrice, hfLabelV4 } from "@/lib/aave-v4/format";
import { CARD_VOCAB, ratioLabel } from "@/lib/shared/card-vocab";
import { positionName } from "@/lib/shared/position-name";
import type { LagStated } from "@/lib/aave-family/index-lag";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { SparkPositionSummary, SparkReserveAmount } from "@/lib/sources/api/spark-positions";
import type { SparkPositionChainResponse } from "@/lib/api/fetch-spark-position";
import { ExactSpan } from "@/components/shared/amount-text";
import { splitDust, useDustLines } from "@/components/shared/dust-reserves";
import { formatCompact, formatCompactUsd } from "@/lib/shared/format-compact";
import { TokenFigure } from "@/components/shared/token-figure";
import { PanelFigure } from "@/components/shared/position-card-panel";

export interface SparkPositionView extends LagStated {
  wallet: string;
  status: "open" | "closed" | "liquidated";
  supplies: SparkReserveAmount[];
  borrows: SparkReserveAmount[];
  /** Highest recorded per-reserve supply / debt (closed/liquidated cards). */
  peakSupplies: SparkReserveAmount[];
  peakBorrows: SparkReserveAmount[];
  /** The peaks count from here (unix seconds), the account's last opening;
   *  absent, over its whole record. */
  peaksFrom?: number;
  liquidationCount: number;
  /** Unix seconds of its newest liquidation, where the index states it. */
  lastLiquidationAt?: number | null;
  /** Non-liquidation transaction count (activity-meta). */
  txCount: number;
  /** The position's events, where the page knows them: the count's tip gives both. */
  eventTotal?: number | null;
  /** Unix seconds of the most recent event (activity-meta). */
  lastActivityAt: number;
  /** On-chain oracle USD (IAaveOracle, chain-derived) per reserve, keyed by
   *  lowercased token address. A reserve the oracle didn't price is absent
   *  (the side's total then omits). */
  priceByAddress?: Record<string, number>;
  /** The block `priceByAddress` was read at, where the listing's read names
   *  one. */
  priceBlock?: number | null;
  /** The block each price merged in later was read at (null: the read named
   *  none), by lowercased address (ui-jobs 743). */
  priceBlockByAddress?: Record<string, number | null>;
  atBlock?: number;
  /** The index row's newest event: the block its balances count events to. */
  indexBlock?: number;
  /** rails-server's head read and the block it read at, where it answered the page's read. */
  readBy?: PositionHeadStamp & { block: number };
  /** The position page's live health factor (Pool.getUserAccountData, read on
   *  visit). Null = no debt when read; meaningless when `chainHfStale`. A
   *  listing view never carries one (0018). */
  healthFactor?: number | null;
  /** True when no live read stands behind `healthFactor`: every listing
   *  view, and the position page until its chain read lands. */
  chainHfStale?: boolean;
  /** Listing: the account's newest event, where it is after the row's. */
  changedAfterIndex?: number;
  /** The position page only, while `chainHfStale`: the live read is out
   *  ("reading") or failed ("unread"). */
  hfRead?: "reading" | "unread";
}

/** The count tip's reason for events outnumbering transactions. */
const LIQ_FEE_ROW_NOTE = "a liquidation's fee to the Spark treasury is a row of its own";

const COLLATERAL_TIP =
  "What the position supplies that backs its borrowing, valued at SparkLend's oracle prices (the price feed SparkLend liquidates with). A supply is held as spTokens, SparkLend's receipt token, whose balance grows as interest accrues.";

const DEBT_TIP =
  "What the position owes SparkLend, valued at SparkLend's oracle prices, including the interest accrued at each asset's borrow APY. A borrow is held as variable debt tokens, whose balance grows as interest accrues.";

const NOT_COLLATERAL_TIP =
  "Supplied and earning the supply APY, but backing no borrowing: its collateral switch is off, or SparkLend gives it a liquidation threshold of 0 (USDC, USDT, USDS and PYUSD).";

const PEAK_NOT_COLLATERAL_TIP =
  "Supplied and earning the supply APY, but never backing borrowing: the wallet never turned its collateral switch on (SparkLend gives USDC, USDT, USDS and PYUSD a liquidation threshold of 0).";

const HF_TIP =
  "The collateral, each asset counted up to its liquidation threshold, divided by the debt, at SparkLend's oracle prices. Below 1, anyone can liquidate the position.";

const SPARK_TERMS = AAVE_FAMILY_TERMS.spark;

/** Whether a reserve states no amount: its decimals did not load, or no index
 *  was read to accrue its scaled balance (lib/spark/scaled-accrual.ts). */
const noAmount = (r: SparkReserveAmount) => r.decimalsUnread === true || r.amountUnread === true;

/** The stand-in for a reserve's amount where no index was read to accrue its
 *  stored scaled balance: the wallet's "Not read" words, and the token. */
function TokenAmountNotRead({ label }: { label: string }) {
  return (
    <RevealTip
      tip={`SparkLend's ${label} index was not read on this visit. The amount shows once it is.`}
      className="text-rb-500"
    >
      <span data-spark-amount-not-read="">
        Not read <span className="font-mono text-sm font-normal">{label}</span>
      </span>
    </RevealTip>
  );
}

/** A reserve's stand-in where it states no amount. */
function NoAmount({ r }: { r: SparkReserveAmount }) {
  return r.amountUnread ? (
    <TokenAmountNotRead label={r.symbol} />
  ) : (
    <TokenAmountNotLoaded address={r.address} label={r.symbol} />
  );
}

/** On-chain oracle USD for one reserve; null when SparkLend didn't price it. */
function reserveUsd(v: SparkPositionView, address: string, amount: number): number | null {
  const p = v.priceByAddress?.[address.toLowerCase()];
  return typeof p === "number" && p > 0 ? amount * p : null;
}

/** The balances and prices a dollar figure over `reserves` multiplies. */
const pricedReserves = (v: SparkPositionView, reserves: readonly SparkReserveAmount[]): SparkPricedLeg[] =>
  reserves
    .filter((r) => !noAmount(r) && r.amount > 0)
    .map((r) => ({
      symbol: r.symbol,
      amount: formatUnitsExact(r.amountRaw, r.decimals),
      price: v.priceByAddress?.[r.address.toLowerCase()] ?? 0,
      ...(r.read ? { read: r.read } : {}),
    }));

const supplyProv = (r: SparkReserveAmount, atBlock?: number): Provenance =>
  r.read?.prov ?? positionSupplyProv(r.symbol, atBlock);
const debtProv = (r: SparkReserveAmount, atBlock?: number): Provenance =>
  r.read?.prov ?? positionDebtProv(r.symbol, atBlock);

/** Total USD across a set of reserves, null the moment any contributing
 *  reserve is unpriced, so a partial total is never asserted. */
function totalUsd(v: SparkPositionView, reserves: SparkReserveAmount[]): number | null {
  let sum = 0;
  let any = false;
  for (const r of reserves) {
    if (noAmount(r)) return null;
    if (r.amount <= 0) continue;
    const u = reserveUsd(v, r.address, r.amount);
    if (u == null) return null;
    sum += u;
    any = true;
  }
  return any ? sum : null;
}

/** Reserves sorted by oracle-USD value, largest first, so the capped icon
 *  cluster and the panel rows lead with worth. Keeps the incoming order the
 *  moment any reserve is unpriced: a rank the oracle can't back is never
 *  asserted. */
function rankByValue(v: SparkPositionView, reserves: SparkReserveAmount[]): SparkReserveAmount[] {
  const usd = new Map<string, number>();
  for (const r of reserves) {
    const u = noAmount(r) ? null : reserveUsd(v, r.address, r.amount);
    if (u == null) return reserves;
    usd.set(r.address, u);
  }
  return [...reserves].sort((a, b) => (usd.get(b.address) ?? 0) - (usd.get(a.address) ?? 0));
}

/** One reserve's oracle USD for the dust rule; null (held) when unpriced or
 *  its decimals were not read. */
const dustUsdOf =
  (v: SparkPositionView) =>
  (r: SparkReserveAmount): number | null =>
    noAmount(r) ? null : reserveUsd(v, r.address, r.amount);

/** One reserve's amount, traced to its balance read; `withIcon` puts the
 *  asset's icon after it (a panel row), where the breakdown's row draws its
 *  own. */
function ReserveAmountText({
  r,
  side,
  atBlock,
  withIcon = false,
}: {
  r: SparkReserveAmount;
  side: "supply" | "debt";
  atBlock?: number;
  withIcon?: boolean;
}) {
  if (noAmount(r)) return <NoAmount r={r} />;
  const exact = formatUnitsExact(r.amountRaw, r.decimals);
  const amount = (
    <Prov info={side === "supply" ? supplyProv(r, atBlock) : debtProv(r, atBlock)}>
      <ExactSpan exact={exact} symbol={r.symbol}>
        {formatCompact(r.amount)}
      </ExactSpan>
    </Prov>
  );
  return withIcon ? (
    <TokenFigure symbol={r.symbol} address={r.address} figure={`${exact} ${r.symbol}`}>
      {amount}
    </TokenFigure>
  ) : (
    amount
  );
}

/** A side's reserves as the headline, where the side's USD total cannot be
 *  stated (a reserve unpriced or unread). The detail card keeps the dust
 *  control; the listing row shows the lines alone. */
function TokenStack({
  reserves,
  side,
  atBlock,
  usdOf,
  inert,
}: {
  reserves: SparkReserveAmount[];
  side: "supply" | "debt";
  atBlock?: number;
  usdOf: (r: SparkReserveAmount) => number | null;
  inert: boolean;
}) {
  const dust = useDustLines(reserves, usdOf);
  const lines = inert ? splitDust(reserves, usdOf).shown : dust.lines;
  return (
    <span className="flex flex-col gap-1">
      {lines.map((r) => (
        <span key={r.address}>
          {noAmount(r) ? (
            <NoAmount r={r} />
          ) : (
            <Prov info={side === "supply" ? supplyProv(r, atBlock) : debtProv(r, atBlock)}>
              <AssetAmount
                value={r.amount}
                symbol={r.symbol}
                address={r.address}
                exact={formatUnitsExact(r.amountRaw, r.decimals)}
              />
            </Prov>
          )}
        </span>
      ))}
      {!inert && dust.control}
    </span>
  );
}

/** Per-reserve PEAK amounts (highest recorded), each traced to its receipt:
 *  the scaled-delta reducer's largest running claim, valued at the index of
 *  the moment it stood. No USD: the peaks are maxima at different moments, so
 *  pricing them at one block would assert a portfolio that never existed. */
function PeakLines({
  reserves,
  receiptFor,
}: {
  reserves: SparkReserveAmount[];
  receiptFor: (r: SparkReserveAmount) => Provenance;
}) {
  return (
    <span className="flex flex-col gap-1">
      {reserves.map((r) => (
        <span key={r.address}>
          <Prov info={receiptFor(r)}>
            {r.decimalsUnread ? (
              <TokenAmountNotLoaded address={r.address} label={r.symbol} />
            ) : (
              <AssetAmount
                value={r.amount}
                symbol={r.symbol}
                address={r.address}
                exact={formatUnitsExact(r.amountRaw, r.decimals)}
                iconSize={16}
              />
            )}
          </Prov>
        </span>
      ))}
    </span>
  );
}

/** A closed side the account never held: no supply backed borrowing, or
 *  nothing was borrowed. */
function PeakNone() {
  return (
    <span className="text-rb-400" data-spark-peak-none="">
      None
    </span>
  );
}

/** Neutral HF headline (Rails doesn't color-code risk): "∞" above 100, where
 *  the figure stops meaning anything as a ratio, else the family's format
 *  (four decimals below 1.1, as the event tiles and the prose). */
function hfLabel(hf: number): string {
  return hf >= 100 ? "∞" : hfLabelV4(hf);
}

/** "$12.34 since 12 Sep 2026, at today's price": the interest inside a side's balance, added
 *  since the balance last started from zero (computeSparkCardCaptions). Null
 *  below a cent. */
function interestRow(
  side: "supply" | "debt",
  usd: number | null | undefined,
  since: number | null | undefined,
): PositionPanelRow | null {
  if (usd == null || usd < 0.01) return null;
  return {
    id: side === "supply" ? "supply-interest" : "borrow-interest",
    label: side === "supply" ? "Interest earned" : "Interest charged",
    sub: since != null ? `since ${formatDate(since)}, at today's price` : "at today's price",
    value: <Prov info={sparkInterestCaptionProv(side)}>{formatCompactUsd(usd)}</Prov>,
    tip:
      side === "supply"
        ? "The interest inside the supplied balance, at today's price: what the balance holds beyond its deposits and withdrawals since it last started from zero."
        : "The interest inside the debt, at today's price: what the debt holds beyond its draws and repayments since it last started from zero.",
  };
}

/** What a SparkLend page or listing hands the card. */
export interface SparkPositionCardProps {
  v: SparkPositionView;
  /** `detail` for the position page's overview (receipts, panel); `listing` in a row. */
  surface: "detail" | "listing";
  /** Detail: the accrued interest per side and the borrow rate, from the
   *  event stream and the live Pool read (computeSparkCardCaptions). */
  captions?: SparkCardCaptions;
  /** Detail: the live Pool read, for the room left to borrow. */
  chain?: SparkPositionChainResponse | null;
  /** Lowercased reserves the account supplies (or, closed, supplied) that back
   *  no borrowing: the card lists them apart from the collateral. Unset until
   *  the page has read the switches. */
  notCollateral?: ReadonlySet<string> | null;
  /** A liquidated card's Outcome date: its last liquidation, where the page
   *  holds it. The last activity otherwise. */
  outcomeAt?: number;
  /** The page's Lifetime flows timeline and its read: a closed card's peak
   *  value per side (components/shared/closed-peak.tsx). */
  flows?: ClosedPeakFlows;
}

/** No supply of the open account backs borrowing: the overview's first head
 *  is what it supplies. False until the page has read the switches. */
export const sparkSuppliedOnly = (v: SparkPositionView, notCollateral?: ReadonlySet<string> | null): boolean =>
  v.status === "open" &&
  notCollateral != null &&
  v.supplies.length > 0 &&
  v.supplies.every((r) => notCollateral.has(r.address.toLowerCase()));

/** SparkLend's slots for the shared position card. */
export function useSparkCardSlots({
  v,
  surface,
  captions,
  chain,
  notCollateral,
  outcomeAt,
  flows,
}: SparkPositionCardProps): PositionCardSlots {
  const detail = surface === "detail";
  const isOther = (r: SparkReserveAmount) => notCollateral?.has(r.address.toLowerCase()) === true;
  const peakOf = useClosedPeaks(flows, v.status !== "open", {
    // The supply side's peak counts every supplied reserve, as the face does.
    collateral: v.peakSupplies.map((r) => ({ symbol: r.symbol, key: r.address })),
    debt: v.peakBorrows.map((r) => ({ symbol: r.symbol, key: r.address })),
  });
  const collSupplies = v.supplies.filter((r) => !isOther(r));
  const otherSupplies = v.supplies.filter(isOther);
  const collUsd = totalUsd(v, collSupplies);
  const otherUsd = totalUsd(v, otherSupplies);
  const debtUsd = totalUsd(v, v.borrows);
  const suppliedOnly = detail && sparkSuppliedOnly(v, notCollateral);
  const usdOf = dustUsdOf(v);
  const suppliesRanked = rankByValue(v, collSupplies);
  const borrowsRanked = rankByValue(v, v.borrows);
  const othersRanked = rankByValue(v, otherSupplies);
  // The panel's reserve rows under the dust rule: dust sits behind the
  // "Show dust" control, drawn as a "Dust" row.
  const supplyLines = useDustLines(suppliesRanked, usdOf);
  const debtLines = useDustLines(borrowsRanked, usdOf);
  const otherLines = useDustLines(othersRanked, usdOf);

  const counters = {
    lastActivityAt: v.lastActivityAt,
    eventCount: v.txCount,
    eventTotal: v.eventTotal,
    liquidationCount: v.liquidationCount,
    countNote: v.liquidationCount > 0 ? LIQ_FEE_ROW_NOTE : undefined,
    ...(detail ? { order: "age-last" as const } : {}),
    // The account moved after the row was refreshed, as on Aave V3's row.
    ...(!detail && v.changedAfterIndex != null
      ? {
          extra: (
            <span className="text-xs text-rb-500" data-row-changed-after={v.changedAfterIndex}>
              {AAVE_V3_CHANGED_SINCE_REFRESH}
            </span>
          ),
        }
      : {}),
  };
  // The protocol name is redundant inside the SparkLend explorer (one
  // market), so the listing row names the wallet; the position page names it
  // in the top row.
  const identity = detail ? undefined : <WalletPill wallet={v.wallet} ensName={null} filterProtocol="spark" bookmark />;
  const ended = v.status === "closed" || v.status === "liquidated";
  const status: PositionCardStatus | null =
    v.status === "liquidated"
      ? { word: "Liquidated", tone: "danger" }
      : v.status === "closed"
        ? { word: "Closed", tone: "muted" }
        : null;

  // The live read finds a debt and no collateral: its head says None, since
  // the index's balances can trail the read.
  const bare = !ended && !v.chainHfStale && noCollateralLeft(chain);

  let heads: PositionCardHead[];
  let outcome: PositionCardOutcome | undefined;
  if (ended) {
    // The wallet holds no open reserves, so each side states the assets it
    // held, and their peaks, each at a different moment, open behind the
    // press under the peak label (C19). Where the peaks are read, a side the
    // account never held reads "None". The face holds every supplied peak
    // under "Peak supplied", as the listing row does, so it never moves when the
    // collateral switches land; read, they order the supply dropdown: the
    // collateral peaks first, then the supplies that backed no borrowing
    // under "Supplied, not collateral".
    const peaksRead = v.peakSupplies.length + v.peakBorrows.length > 0;
    // Each side leads with its main asset at its highest recorded balance,
    // the same on the listing row and the position page (both read the
    // listing's prices, `pickMainAsset`, at the listing read's oracle block).
    const { first, others } = splitSupplied(v.peakSupplies, notCollateral != null ? isOther : undefined);
    const held = (reserves: SparkReserveAmount[], side: "supply" | "debt") => {
      if (reserves.length === 0) return {};
      const receiptOf = (symbol: string) =>
        peakSince(side === "supply" ? sparkPeakSupplyProv(symbol) : sparkPeakBorrowProv(symbol), v.peaksFrom);
      const pick = pickMainAsset(
        reserves.map((r) => ({ ...r, key: r.address })),
        v.priceByAddress,
      );
      const figure = pick
        ? mainAssetFigure({
            main: { ...pick.main, exact: formatUnitsExact(pick.main.amountRaw, pick.main.decimals) },
            receipt: receiptOf(pick.main.symbol),
            block: v.priceBlock,
            skipped: pick.skipped,
            side,
          })
        : undefined;
      // The main asset's line carries the ranking row its figure carries.
      const receiptFor = (r: SparkReserveAmount) =>
        figure && pick && r.address === pick.main.address ? figure.info : receiptOf(r.symbol);
      const panel =
        side === "debt" ? (
          <span className="text-sm font-semibold tabular-nums text-foreground">
            <PeakLines reserves={v.peakBorrows} receiptFor={receiptFor} />
          </span>
        ) : (
          <span className="flex flex-col gap-3 text-sm font-semibold tabular-nums text-foreground">
            {first.length > 0 && <PeakLines reserves={first} receiptFor={receiptFor} />}
            {others.length > 0 && (
              <span className="flex flex-col gap-1" data-spark-peak-breakdown="">
                <span className="text-xs font-medium text-rb-500">
                  <HeadingTip text="Supplied, not collateral" tip={PEAK_NOT_COLLATERAL_TIP} />
                </span>
                <PeakLines reserves={others} receiptFor={receiptFor} />
              </span>
            )}
          </span>
        );
      return {
        labelTip: detail ? sparkPeakTip(reserves.length, v.peaksFrom != null) : undefined,
        ...assetsHead(
          side === "debt" ? CARD_VOCAB.peakDebt : CARD_VOCAB.peakSupplied,
          reserves.map((r) => ({
            symbol: r.symbol,
            address: r.address,
            decimalsUnread: r.decimalsUnread,
            noDecimals: r.noDecimals,
          })),
          panel,
          figure,
        ),
      };
    };
    heads = withPeaks(
      [
        {
          id: "peak-supplied",
          label: CARD_VOCAB.headSupplied,
          value: peaksRead ? <PeakNone /> : null,
          ...held(v.peakSupplies, "supply"),
        },
        {
          id: "peak-debt",
          label: CARD_VOCAB.headDebt,
          value: peaksRead ? <PeakNone /> : null,
          ...held(v.peakBorrows, "debt"),
        },
      ],
      peakOf,
      detail,
    );
    outcome = {
      word: v.status === "liquidated" ? "Liquidated" : "Closed",
      dates: [{ at: v.status === "liquidated" && outcomeAt != null ? outcomeAt : v.lastActivityAt }],
    };
  } else {
    const side = (
      id: "collateral" | "debt",
      reserves: SparkReserveAmount[],
      ranked: SparkReserveAmount[],
      usd: number | null,
      { label, tip }: { label: string; tip: string },
    ): PositionCardHead => {
      // One reserve: its amount with its icon, the dollars beneath (the
      // Liquity V2 headline).
      const dated =
        detail && v.balancesAsOf && reserves.length > 0 ? { below: <BalanceDate asOf={v.balancesAsOf} /> } : {};
      const one = reserves.length === 1 && !noAmount(reserves[0]) ? reserves[0] : null;
      if (one)
        return {
          id,
          label,
          labelTip: detail ? tip : undefined,
          ...dated,
          value: (
            <Prov info={id === "collateral" ? supplyProv(one, v.atBlock) : debtProv(one, v.atBlock)}>
              <AssetAmount
                value={one.amount}
                symbol={one.symbol}
                address={one.address}
                exact={formatUnitsExact(one.amountRaw, one.decimals)}
              />
            </Prov>
          ),
          usd:
            usd != null ? (
              <Prov
                info={sparkUsdProvOnchain(id === "collateral" ? "Collateral" : "Borrowed", pricedReserves(v, reserves))}
              >
                <span className="font-bold text-green-400">{formatUsdValue(usd)}</span>
              </Prov>
            ) : null,
        };
      return {
        id,
        label,
        labelTip: detail ? tip : undefined,
        ...(v.figuresHeld ? { pending: true } : {}),
        ...dated,
        assets:
          reserves.length > 0 ? <InlineAssetCluster assets={loadedMarks(splitDust(ranked, usdOf).shown)} /> : undefined,
        total:
          usd != null
            ? {
                usd,
                info: sparkUsdProvOnchain(id === "collateral" ? "Collateral" : "Borrowed", pricedReserves(v, reserves)),
              }
            : undefined,
        // One oracle-USD figure leads each side; where a reserve is unpriced the
        // token amounts are the headline, so a partial total is never asserted.
        value:
          reserves.length === 0 ? null : usd != null ? (
            <TitleTip title={formatUsdValue(usd)}>
              <Prov
                info={sparkUsdProvOnchain(id === "collateral" ? "Collateral" : "Borrowed", pricedReserves(v, reserves))}
              >
                {formatCompactUsd(usd)}
              </Prov>
            </TitleTip>
          ) : (
            <TokenStack
              reserves={ranked}
              side={id === "collateral" ? "supply" : "debt"}
              atBlock={v.atBlock}
              usdOf={usdOf}
              inert={!detail}
            />
          ),
      };
    };
    heads = [
      suppliedOnly
        ? side("collateral", otherSupplies, othersRanked, otherUsd, { label: "Supplied", tip: NOT_COLLATERAL_TIP })
        : bare
          ? {
              id: "collateral",
              label: CARD_VOCAB.collateral,
              labelTip: detail ? COLLATERAL_TIP : undefined,
              tier: "amount" as const,
              value: "None",
            }
          : side("collateral", collSupplies, suppliesRanked, collUsd, {
              label: CARD_VOCAB.collateral,
              tip: COLLATERAL_TIP,
            }),
      side("debt", v.borrows, borrowsRanked, debtUsd, { label: CARD_VOCAB.debt, tip: DEBT_TIP }),
    ];
    // The live health factor: the position page's chain read. Absent on every
    // listing (0018); pending while the page's read is out.
    if (!v.chainHfStale || v.hfRead) {
      const reading = v.chainHfStale && v.hfRead === "reading";
      const noDebtRead = !v.chainHfStale && v.healthFactor == null && v.borrows.length > 0;
      heads.push({
        id: "health-factor",
        label: ratioLabel("pooled"),
        labelTip: HF_TIP,
        pending: reading,
        value: reading ? null : v.chainHfStale ? (
          <span className="text-sm font-normal text-rb-400" data-spark-hf={v.hfRead}>
            not read, reload to try again
          </span>
        ) : noDebtRead ? null : v.healthFactor == null ? (
          <span className="text-rb-400">No debt</span>
        ) : (
          <Prov info={accountDataProv("Health factor", "healthFactor", v.readBy)}>{hfLabel(v.healthFactor)}</Prov>
        ),
      });
    }
  }

  const common = { status, heads, identity, counters, outcome };
  if (!detail) return { ...common, surface: "listing", menu: null };

  const detailCommon = {
    ...common,
    surface: "detail" as const,
    // The Pool read failed, and the account has an event after its balances.
    notice: laterEventNotice(v),
    // The position heading reads it: no name, no heading and no ⋯.
    name: positionName({ noun: POSITION_NOUN.spark, id: v.wallet }),
    explainer: { body: null },
    learnMore: ended ? sparkPositionModal(v.status) : sparkPositionModal(v.status, v.borrows.length > 0),
    menu: null,
  };
  if (outcome)
    return {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
      ...detailCommon,
      outcome,
    };

  // ── Each side's reserve rows, and the panel: the supply side's values on
  //    the left, the debt's and its risk on the right. A side whose total is
  //    unpriced has its reserves as the headline and no reserve rows.

  // Each priced side's reserves open under its headline (the chevron by the
  // icons); the panel keeps the additive values.
  const breakdownOf = (
    lines: { lines: SparkReserveAmount[]; control: ReactNode },
    s: "supply" | "debt",
  ): AssetBreakdown => ({
    assets: lines.lines.map((r) => {
      const usd = noAmount(r) ? null : reserveUsd(v, r.address, r.amount);
      return {
        id: `${s}-${r.address.toLowerCase()}`,
        symbol: r.symbol,
        address: r.address,
        usd,
        amount: <ReserveAmountText r={r} side={s} atBlock={v.atBlock} />,
        usdText:
          usd != null ? (
            <Prov
              info={sparkUsdProvOnchain(
                `${r.symbol} ${s === "supply" ? "supplied" : "borrowed"}`,
                pricedReserves(v, [r]),
              )}
            >
              {formatUsd(usd)}
            </Prov>
          ) : undefined,
      };
    }),
    dust: lines.control ?? undefined,
  });
  const headsWithRows = heads.map((h) =>
    h.id === "collateral" && !bare && collUsd != null && v.supplies.length > 1
      ? { ...h, breakdown: breakdownOf(supplyLines, "supply") }
      : h.id === "debt" && debtUsd != null && v.borrows.length > 1
        ? { ...h, breakdown: breakdownOf(debtLines, "debt") }
        : h,
  );
  const left: PositionPanelRow[] = [];
  const supplyInterest = interestRow("supply", captions?.supplyInterestUsd, captions?.supplyInterestSince);
  if (supplyInterest) left.push(supplyInterest);
  if (suppliedOnly) {
    // The head states them.
  } else if (otherSupplies.length > 1 && otherUsd != null) {
    // Many assets, priced: the total and the icons open the breakdown, as the
    // headline's multi-asset side does.
    const total = {
      usd: otherUsd,
      info: sparkUsdProvOnchain("Supplied, not collateral", pricedReserves(v, otherSupplies)),
    };
    left.push({
      id: "not-collateral",
      label: "Supplied, not collateral",
      value: (
        <span data-spark-not-collateral="">
          <Prov info={total.info}>{formatCompactUsd(otherUsd)}</Prov>
        </span>
      ),
      breakdown: {
        assets: loadedMarks(splitDust(othersRanked, usdOf).shown),
        total,
        panel: (
          <AssetBreakdownPanel
            id="spark-not-collateral-breakdown"
            name="Supplied, not collateral"
            side="collateral"
            breakdown={breakdownOf(otherLines, "supply")}
          />
        ),
      },
      tip: NOT_COLLATERAL_TIP,
    });
  } else if (otherSupplies.length > 0) {
    left.push({
      id: "not-collateral",
      label: "Supplied, not collateral",
      value: (
        <span className="flex flex-col gap-0.5" data-spark-not-collateral="">
          {otherUsd != null && (
            <Prov info={sparkUsdProvOnchain("Supplied, not collateral", pricedReserves(v, otherSupplies))}>
              <PanelFigure>{formatCompactUsd(otherUsd)}</PanelFigure>
            </Prov>
          )}
          {othersRanked.map((r) => (
            <span key={r.address}>
              <ReserveAmountText r={r} side="supply" atBlock={v.atBlock} withIcon />
            </span>
          ))}
        </span>
      ),
      tip: NOT_COLLATERAL_TIP,
    });
  }

  const right: PositionPanelRow[] = [];
  const rate = captions?.borrowRate;
  if (rate) {
    right.push({
      id: "borrow-rate",
      label: rate.avg ? `Average ${SPARK_TERMS.borrowRateText}` : SPARK_TERMS.borrowRate,
      value: (
        <Prov
          info={
            rate.avg
              ? avgBorrowApyProv(rate.legs ?? [])
              : borrowApyProv(
                  rate.symbol,
                  chain?.reserves.find((r) => r.hasBorrow && r.symbol === rate.symbol)?.borrowApr ?? null,
                )
          }
        >
          {rate.pct.toFixed(2)}%
        </Prov>
      ),
      tip: rate.avg
        ? "The borrow APYs on the borrowed reserves now, weighted by each debt's oracle USD value."
        : `What borrowing ${rate.symbol ?? "the borrowed reserve"} costs a year with interest compounding, from the variable borrow rate SparkLend's Pool reads now.`,
    });
  }
  const borrowInterest = interestRow("debt", captions?.debtInterestUsd, captions?.debtInterestSince);
  if (borrowInterest) right.push(borrowInterest);
  if (chain && chain.totalDebtUsd > 0 && (chain.totalCollateralUsd > 0 || bare)) {
    right.push({
      id: "room-to-borrow",
      label: "Room to borrow",
      value: (
        <Prov info={accountDataProv("Available to borrow", "availableBorrowsBase", v.readBy)}>
          {formatCompactUsd(chain.availableBorrowsUsd)}
        </Prov>
      ),
      tip: "How much more, in USD, the position can borrow before it reaches its Max LTV, from the Pool's account read.",
    });
  }
  // The liquidation read, from the live health factor: one collateral reserve
  // carrying ≥99.5% of the priced collateral anchors a liquidation price
  // (oracle price ÷ HF); otherwise the 1 − 1/HF drop of the whole collateral.
  if (!v.chainHfStale) {
    const read = sparkLiquidationRead(v, notCollateral ?? null);
    if (read.sameAsset) {
      right.push({
        id: "liquidation",
        label: "Liquidation",
        value: (
          <span className="inline-flex items-center gap-1">
            <TokenChipIcon symbol={read.sameAsset.symbol} size={14} filterable={false} />
            on both sides: only interest moves it
          </span>
        ),
        tip: "One token is the collateral and the debt, so its price stands on both sides of the health factor and cancels; only the interest gap can bring the position to liquidation.",
      });
    } else if (read.single) {
      right.push({
        id: "liquidates-at",
        label: "Liquidates at",
        value: (
          <span className="inline-flex items-center gap-1">
            <TokenChipIcon symbol={read.single.symbol} size={14} filterable={false} />
            <Prov info={sparkLiqPriceProv(read.single.symbol, read.single.price, v.healthFactor as number)}>
              {fmtLiqPrice(read.single.liqPrice)}
            </Prov>
          </span>
        ),
        tip: `The ${read.single.symbol} price at which the health factor reaches 1, with the debt held as it is.`,
      });
    } else if (read.dropPct != null) {
      right.push({
        id: "liquidates-on-drop",
        label: "Liquidates on a drop of",
        value: <Prov info={sparkLiqDropProv(v.healthFactor as number)}>{fallText(read.dropPct / 100)}</Prov>,
        tip: "How far the collateral's value at SparkLend's oracle prices can fall before the health factor reaches 1.",
      });
    } else if (v.healthFactor != null && v.borrows.length > 0) {
      const words = noFigureWords(v.healthFactor, read, notCollateral ?? null, bare);
      right.push({
        id: "liquidation",
        label: "Liquidation",
        ...(pastLiquidationLine(v.healthFactor) ? { value: words } : { value: null, unavailable: words }),
      });
    }
  }

  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    ...detailCommon,
    heads: headsWithRows,
    outcome: undefined,
    panel: [left, right],
  };
}

/** The SparkLend position card: its slots, drawn by the shared card. */
export function SparkPositionCard(props: SparkPositionCardProps) {
  return <PositionCard slots={useSparkCardSlots(props)} />;
}

/** Build a card view from the listing summary row. The view carries no health
 *  factor: the position page merges its own live read over this (`chain`). */
export function viewFromSummary(s: SparkPositionSummary): SparkPositionView {
  return {
    wallet: s.wallet,
    status: s.status,
    supplies: s.supplies,
    borrows: s.borrows,
    peakSupplies: s.peakSupplies,
    peakBorrows: s.peakBorrows,
    liquidationCount: s.liquidationCount,
    lastLiquidationAt: s.lastLiquidationAt,
    txCount: s.txCount,
    lastActivityAt: s.lastActivityAt,
    priceByAddress: s.priceByAddress,
    priceBlock: s.priceBlock ?? null,
    indexBlock: s.lastBlockNumber,
    ...(s.latestEventBlock != null && s.latestEventBlock > s.lastBlockNumber
      ? { changedAfterIndex: s.latestEventBlock }
      : {}),
    // A listing view never carries a health factor (0018): the row's snapshot
    // HF is not read, and the position page's own live read is the only one
    // the card shows.
    healthFactor: null,
    chainHfStale: true,
  };
}
