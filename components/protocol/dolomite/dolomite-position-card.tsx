"use client";

// Dolomite position card: one Account.Info, as a slot builder for the shared
// position card (components/shared/position-card.tsx; rails-ops
// TO-DO-position-card 322).
//
// THE GRAIN IS THE PAIR: the card is one (owner, accountNumber), never an
// owner. Dolomite is cross-margin WITHIN an account number and isolated
// ACROSS them — one card per owner would assert a single collateralisation
// across accounts that are independently liquidated. The tag carries
// Dolomite's own vocabulary: account 0 is the owner's "Dolomite Balance";
// every other number is an isolated "Borrow Position".
//
// The two sides are ONE lane read two ways, and the provenance names each
// basis: par (the emitted absolute, = the getAccountPar slot) × the market's
// CURRENT index = the token amount including interest — rendered when the
// market-state read landed, the par figure otherwise (labeled par, never
// principal: par is a SCALED balance and interest lives in the index). A
// negative balance IS debt — the core has no Borrow action.
//
// STATUS IS TWO-AXIS. The tag says Closed or Liquidated, where 'liquidated'
// names only a CLOSED account; an OPEN account that has been liquidated stays
// an OPEN card with the counters' warning count.
//
// USD keys by MARKET ID (Dolomite's own key — symbols collide on this
// roster), priced by the core's own getMarketPrice.

import type { PricedLeg } from "@/lib/shared/leg-rows";
import { mainAssetFigure, useClosedPeaks, withPeaks, type ClosedPeakFlows } from "@/components/shared/closed-peak";
import { pickMainAsset } from "@/lib/shared/main-asset";
import { listingTagId, positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { ServerRead } from "@/lib/shared/server-head-read";
import { ListingTag } from "@/components/shared/listing-tag";
import {
  PositionCard,
  type PositionCardHead,
  type PositionCardOutcome,
  type PositionCardSlots,
  type PositionCardStatus,
  assetsHead,
} from "@/components/shared/position-card";
import { AssetAmount } from "@/components/shared/asset-amount";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import type { AssetBreakdown } from "@/components/shared/asset-donut";
import { TokenAmountNotLoaded, loadedMarks } from "@/components/shared/not-loaded";
import { WalletPill } from "@/components/shared/wallet-pill";
import { formatExact, formatUnitsExact, formatUsdValue } from "@/lib/utils/format";
import { Prov, type Provenance } from "@/components/shared/provenance";
import {
  positionCurrentProv,
  positionIndexUnreadProv,
  dolomiteUsdProv,
  dolomitePeakParProv,
  dolomitePeakTokenProv,
  borrowRateProv,
  avgBorrowRateProv,
} from "@/lib/dolomite/event-provenance";
import type { DolomiteCardCaptions } from "@/lib/dolomite/economics";
import type { LiquidationStory } from "@/lib/shared/ctoken-liquidation-story";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import type {
  DolomitePositionSummary,
  DolomiteBalanceAmount,
  DolomitePeakAmount,
} from "@/lib/sources/api/dolomite-positions";
import type { DolomiteChainResponse } from "@/lib/api/fetch-dolomite-position";
import { ExactSpan } from "@/components/shared/amount-text";
import { RevealTip } from "@/components/shared/reveal-tip";
import { accountNumberId, dolomiteNameParts } from "@/lib/dolomite/asset-catalog";
import { legUnread } from "@/lib/dolomite/leg-unread";
import { splitDust, useDustLines } from "@/components/shared/dust-reserves";
import {
  DolomiteMarginRatio,
  dolomiteHasRisk,
  dolomiteHeldRows,
  dolomiteRiskRows,
} from "@/components/protocol/dolomite/dolomite-risk-slot";
import { listWords } from "@/lib/shared/flows-sum";
import { formatCompact, formatCompactUsd, formatHeadlineAmount } from "@/lib/shared/format-compact";
import { printCount } from "@/lib/shared/plural";

export interface DolomitePositionView {
  owner: string;
  /** uint256 — canonical decimal STRING. */
  accountNumber: string;
  accountLabel: string;
  isDolomiteBalance: boolean;
  status: "open" | "closed" | "liquidated";
  /** The orthogonal liquidation flag — true on open survivors too. */
  everLiquidated: boolean;
  supplies: DolomiteBalanceAmount[];
  borrows: DolomiteBalanceAmount[];
  /** Highest recorded per-market par (closed/liquidated cards). */
  peakSupplies: DolomitePeakAmount[];
  peakBorrows: DolomitePeakAmount[];
  liquidationCount: number;
  /** The owner's transactions (the index leaves out each liquidation, which is
   *  the liquidator's transaction). */
  txCount: number;
  /** The account's rows on the timeline, when the page knows the whole
   *  history: the count's tip gives both figures. */
  eventTotal?: number;
  lastActivityAt: number;
  /** The core's own oracle USD per whole token, keyed by MARKET ID string. */
  priceByMarket?: Record<string, number>;
  /** Live APRs per market id (percent). */
  ratesByMarket?: Record<string, { borrowAprPct: number | null; supplyAprPct: number | null }>;
  /** rails-server's read of the prices and rates, when it answered every read. */
  marketReadBy?: ServerRead;
  /** What each liquidation did, read from the rows (a page holding the whole
   *  history only). */
  liquidations?: LiquidationStory[];
}

/** The figure a line asserts: the current token amount (par × current index,
 *  interest included) when the market-state read landed; the par otherwise. */
const legAmount = (r: DolomiteBalanceAmount): number => r.current ?? r.par;

/** The core's oracle USD for one line; null when unpriced. */
function lineUsd(v: DolomitePositionView, marketId: number, amount: number): number | null {
  const p = v.priceByMarket?.[String(marketId)];
  return typeof p === "number" && p > 0 ? amount * p : null;
}

/** A side's markets as its dollar receipt lists them. */
const pricedOf = (v: DolomitePositionView, lines: readonly DolomiteBalanceAmount[]): PricedLeg[] =>
  lines
    .filter((l) => !legUnread(l) && legAmount(l) > 0)
    .map((l) => ({ symbol: l.symbol, amount: legAmount(l), price: v.priceByMarket?.[String(l.marketId)] ?? 0 }));

/** A line's oracle USD for the dust rule (components/shared/dust-reserves);
 *  null (held) where unpriced or its amount was not read. */
const dustUsdOf =
  (v: DolomitePositionView) =>
  (r: DolomiteBalanceAmount): number | null =>
    legUnread(r) ? null : lineUsd(v, r.marketId, legAmount(r));

/** Total USD across one side, with the STRICT guard: null the moment any
 *  contributing market is unpriced, so a partial total is never asserted. */
function totalUsd(v: DolomitePositionView, lines: DolomiteBalanceAmount[]): number | null {
  let sum = 0;
  let any = false;
  for (const l of lines) {
    if (legUnread(l)) return null;
    const amount = legAmount(l);
    if (amount <= 0) continue;
    const u = lineUsd(v, l.marketId, amount);
    if (u == null) return null;
    sum += u;
    any = true;
  }
  return any ? sum : null;
}

const legProv = (r: DolomiteBalanceAmount, side: "supply" | "debt") =>
  r.indexUnread
    ? positionIndexUnreadProv(r.symbol, side, formatExact(Math.abs(r.par)))
    : positionCurrentProv(r.symbol, side, r.readBy);

/** The exact hover figure — the lane the line's provenance asserts. */
const legExact = (r: DolomiteBalanceAmount): string =>
  r.current != null && r.currentRaw != null
    ? formatUnitsExact(r.currentRaw, r.decimals)
    : `${formatUnitsExact(r.parRaw.replace("-", ""), r.decimals)} (par)`;

/** An unread amount with its token; the dash never ends a line on its own. */
const unreadWords = (symbol: string) => `—\u00a0${symbol}`;

/** A line's amount with its token, a dash where the market's index was not read:
 *  smaller below 360px, where the longest one-word symbol would reach the debt. */
const legFigure = (r: DolomiteBalanceAmount) =>
  r.indexUnread ? (
    <span className="max-[359px]:text-[0.8em]" data-index-unread="">
      {unreadWords(r.symbol)}
    </span>
  ) : (
    <AssetAmount value={legAmount(r)} symbol={r.symbol} exact={legExact(r)} address={r.token} />
  );

/** One side's balances as lines in the figure type, each traced, for a head whose
 *  USD total is not stated (a market on the side is unpriced). Keyed by MARKET ID
 *  (symbols collide on this roster: rUSD/srUSD/wsrUSD/cUSD/stcUSD). */
function LegLines({ lines, side }: { lines: DolomiteBalanceAmount[]; side: "supply" | "debt" }) {
  return (
    <span className="flex flex-col gap-1">
      {lines.map((r) => (
        <Prov key={r.marketId} info={legProv(r, side)}>
          {r.decimalsUnread ? <TokenAmountNotLoaded label={r.symbol} /> : legFigure(r)}
        </Prov>
      ))}
    </span>
  );
}

/** The lines `LegLines` stacks, as the overview's summary says them: in words,
 *  in one run. The headline carries the receipts. */
export function dolomiteSaidLines(v: DolomitePositionView, lines: DolomiteBalanceAmount[]): string | null {
  const stacked = lines.length > 1 || lines[0]?.decimalsUnread;
  if (!stacked || totalUsd(v, lines) != null) return null;
  return listWords(
    splitDust(lines, dustUsdOf(v)).shown.map((r) =>
      r.indexUnread || r.decimalsUnread
        ? unreadWords(r.symbol)
        : `${formatHeadlineAmount(legAmount(r), r.symbol)} ${r.symbol}`,
    ),
  );
}

/** A closed card's per-market PEAK amounts (in tokens, or the highest
 *  recorded PAR labeled so on hover), each traced; no USD (the oracle prices
 *  only the present). */
function PeakLines({ lines, side }: { lines: DolomitePeakAmount[]; side: "supply" | "debt" }) {
  return (
    <span className="flex flex-col gap-1">
      {lines.map((r) => (
        <Prov
          key={r.marketId}
          info={r.tokens ? dolomitePeakTokenProv(r.symbol, side) : dolomitePeakParProv(r.symbol, side)}
        >
          {r.decimalsUnread ? (
            <TokenAmountNotLoaded label={r.symbol} />
          ) : (
            <AssetAmount
              value={r.amount}
              symbol={r.symbol}
              address={r.token}
              exact={
                r.tokens
                  ? formatUnitsExact(r.amountRaw, r.decimals)
                  : `${formatUnitsExact(r.amountRaw, r.decimals)} (par: multiply by the market's interest index for tokens)`
              }
              iconSize={16}
            />
          )}
        </Prov>
      ))}
    </span>
  );
}

/** The oracle-USD figure that leads a side of several markets, in compact
 *  dollars with the cents on hover. */
function UsdFigure({ usd, info }: { usd: number; info: Provenance }) {
  return (
    <RevealTip tip={formatUsdValue(usd)}>
      <Prov info={info}>{formatCompactUsd(usd)}</Prov>
    </RevealTip>
  );
}

/** The account-grain identity on a listing: the owner's wallet. The position
 *  page's heading names it. */
function AccountIdentity({ v }: { v: DolomitePositionView }) {
  return <WalletPill wallet={v.owner} ensName={null} filterProtocol="dolomite" bookmark />;
}

export interface DolomitePositionCardProps {
  v: DolomitePositionView;
  /** The position page's figures (`detail`) or a listing row. */
  surface: "detail" | "listing";
  /** The page's live core read. Its margin ratio is the third headline, and its
   *  liquidation line and drop are panel rows. */
  chain?: DolomiteChainResponse | null;
  /** The core read is still in flight: the margin ratio waits behind a pulsing bar. */
  chainPending?: boolean;
  /** With no answer to that read, the liquidation rows of an account with debt
   *  hold their places: a bar while it is out, a dash where it failed. */
  holdsRisk?: boolean;
  /** Detail-page captions (borrow rate), from the market-state read. */
  captions?: DolomiteCardCaptions;
  /** The page's Lifetime flows timeline and its read: a closed card's peak
   *  value per side (components/shared/closed-peak.tsx). */
  flows?: ClosedPeakFlows;
}

/** The Dolomite account's slots for the shared position card: the three
 *  headlines, the panel, the tag, the ⋮ and the counters, from the account's
 *  view and the page's live read. */
export function useDolomiteCardSlots({
  v,
  surface,
  chain,
  chainPending = false,
  holdsRisk = false,
  captions,
  flows,
}: DolomitePositionCardProps): PositionCardSlots {
  const detail = surface === "detail";
  const peakOf = useClosedPeaks(flows, v.status !== "open", {
    collateral: v.peakSupplies.map((r) => ({ symbol: r.symbol, key: String(r.marketId) })),
    debt: v.peakBorrows.map((r) => ({ symbol: r.symbol, key: String(r.marketId) })),
  });
  const usdOf = dustUsdOf(v);
  // Dust lines (under a cent) leave the icon stack and its "+N"; the panel puts
  // them behind the "N dust reserves hidden" control.
  const supplyLines = useDustLines(v.supplies, usdOf);
  const borrowLines = useDustLines(v.borrows, usdOf);
  const collUsd = totalUsd(v, v.supplies);
  const debtUsd = totalUsd(v, v.borrows);
  const suppliesShown = splitDust(v.supplies, usdOf).shown;
  const borrowsShown = splitDust(v.borrows, usdOf).shown;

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
    countNote: dolomiteCountNote(v.liquidationCount),
    liquidationCount: v.liquidationCount,
    // The foot strip reads transactions, warnings, then the age (ui-jobs 270).
    ...(detail ? { order: "age-last" as const } : {}),
  };
  // The WLFI frontend's shared account reads by its frontend alone.
  const wlfi = /\(WLFI frontend account\)/.test(v.accountLabel);
  // The position's name: "Account #0", or a "Borrow position" (the WLFI
  // frontend under market WLFI). The tab title reads the same parts.
  const nameParts = dolomiteNameParts(v.accountNumber);
  const name = positionName({
    market: nameParts.market,
    noun: nameParts.noun ?? POSITION_NOUN.dolomite,
    id: accountNumberId(v.accountNumber),
  });
  const borrowId = /^Borrow Position #(.+)$/.test(v.accountLabel) ? accountNumberId(v.accountNumber) : undefined;
  // The account as the tag (ui-jobs 807): a borrow position's number, else
  // the account's name.
  const tagText = borrowId ? listingTagId(borrowId) : wlfi ? "WLFI" : v.accountLabel;
  const tag = borrowId ? <ListingTag id={tagText} /> : <ListingTag market={tagText} />;
  const common = { status, identity: detail ? undefined : <AccountIdentity v={v} />, tag, counters, name };

  // Closed / liquidated: every par is back at zero, so each side states the
  // markets it held, and what each market lane held at its height (in tokens
  // where the route states them, else the highest recorded par) opens behind
  // the press under the peak label (C19). The LIQUIDATED
  // outcome appears only here: an open survivor never reaches this branch,
  // however many liquidations its meta cluster counts.
  let heads: PositionCardHead[];
  let outcome: PositionCardOutcome | undefined;
  if (v.status !== "open") {
    const held = (lines: DolomitePeakAmount[], side: "supply" | "debt") => {
      if (lines.length === 0) return {};
      // The face states the largest market's peak where it is in tokens; a
      // par peak stays behind the press (C19).
      const inTokens = lines.filter((r) => r.tokens);
      const pick = pickMainAsset(
        inTokens.map((r) => ({ ...r, key: String(r.marketId) })),
        v.priceByMarket,
      );
      const figure = pick
        ? mainAssetFigure({
            main: {
              symbol: pick.main.symbol,
              address: pick.main.token ?? null,
              amount: pick.main.amount,
              exact: formatUnitsExact(pick.main.amountRaw, pick.main.decimals),
            },
            receipt: dolomitePeakTokenProv(pick.main.symbol, side),
            block: v.marketReadBy?.block ?? null,
            // Par peaks are passed over with the unpriced ones.
            skipped: lines.length - inTokens.length + pick.skipped,
            side: side === "supply" ? "collateral" : "debt",
            ranked: lines.length > 1,
          })
        : undefined;
      return assetsHead(
        side === "supply" ? CARD_VOCAB.peakCollateral : CARD_VOCAB.peakDebt,
        lines.map((r) => ({ symbol: r.symbol, address: r.token ?? null, decimalsUnread: r.decimalsUnread })),
        <span className="text-sm font-semibold tabular-nums text-foreground">
          <PeakLines lines={lines} side={side} />
        </span>,
        figure,
      );
    };
    heads = withPeaks(
      [
        {
          id: "peak-collateral",
          label: CARD_VOCAB.headCollateral,
          value: null,
          ...held(v.peakSupplies, "supply"),
        },
        {
          id: "peak-debt",
          label: CARD_VOCAB.headDebt,
          value: null,
          ...held(v.peakBorrows, "debt"),
        },
      ],
      peakOf,
      detail,
    );
    outcome = {
      word: v.status === "liquidated" ? "Liquidated" : "Closed",
      dates: outcomeDates(v) ?? (v.lastActivityAt ? [{ at: v.lastActivityAt }] : undefined),
    };
  } else {
    // ONE oracle-USD figure leads each side; the per-market token amounts are
    // panel rows. When any contributing market is unpriced the token lines stay
    // the headline: a partial USD total is never asserted.
    heads = [
      {
        id: "collateral",
        label: CARD_VOCAB.collateral,
        value:
          collUsd != null ? (
            <UsdFigure
              usd={collUsd}
              info={dolomiteUsdProv("Collateral", false, pricedOf(v, v.supplies), v.marketReadBy)}
            />
          ) : v.supplies.length > 0 ? (
            <LegLines lines={supplyLines.lines} side="supply" />
          ) : null,
        total:
          collUsd != null
            ? { usd: collUsd, info: dolomiteUsdProv("Collateral", false, pricedOf(v, v.supplies), v.marketReadBy) }
            : undefined,
        assets:
          v.supplies.length > 0 ? (
            <InlineAssetCluster assets={loadedMarks(suppliesShown.map(withAddress))} />
          ) : undefined,
      },
      {
        id: "debt",
        label: CARD_VOCAB.debt,
        value:
          debtUsd != null ? (
            <UsdFigure usd={debtUsd} info={dolomiteUsdProv("Borrowed", true, pricedOf(v, v.borrows), v.marketReadBy)} />
          ) : v.borrows.length > 0 ? (
            <LegLines lines={borrowLines.lines} side="debt" />
          ) : null,
        total:
          debtUsd != null
            ? { usd: debtUsd, info: dolomiteUsdProv("Borrowed", true, pricedOf(v, v.borrows), v.marketReadBy) }
            : undefined,
        assets:
          v.borrows.length > 0 ? <InlineAssetCluster assets={loadedMarks(borrowsShown.map(withAddress))} /> : undefined,
      },
    ];
    // One market on a side: its amount with its icon, the dollars beneath
    // (the Liquity V2 headline).
    const single = (i: 0 | 1, list: DolomiteBalanceAmount[], side: "supply" | "debt", usd: number | null) => {
      const r = list.length === 1 && !list[0].decimalsUnread ? list[0] : null;
      if (!r) return;
      heads[i] = {
        ...heads[i],
        value: <Prov info={legProv(r, side)}>{legFigure(r)}</Prov>,
        assets: undefined,
        usd:
          usd != null ? (
            <Prov
              info={dolomiteUsdProv(
                side === "supply" ? "Collateral" : "Borrowed",
                side === "debt",
                pricedOf(v, [r]),
                v.marketReadBy,
              )}
            >
              <span className="font-bold text-green-400">{formatUsdValue(usd)}</span>
            </Prov>
          ) : null,
      };
    };
    single(0, v.supplies, "supply", collUsd);
    single(1, v.borrows, "debt", debtUsd);
    // The margin ratio rides the detail page's live core read; the listing
    // snapshot carries none, so a listing card has two headlines.
    if (detail) {
      heads.push({
        id: "margin-ratio",
        label: "Margin ratio",
        labelTip:
          "The account's adjusted supply value divided by its adjusted borrow value, both read from the Dolomite core. Below the account's liquidation line it can be liquidated.",
        value: chain ? (
          dolomiteHasRisk(chain) ? (
            <DolomiteMarginRatio chain={chain} />
          ) : !chain.chainStale && v.borrows.length === 0 ? (
            <span className="text-rb-400">No debt</span>
          ) : null
        ) : null,
        pending: chainPending && !chain,
      });
    }
  }

  if (!detail) return { ...common, heads, surface: "listing", menu: null, outcome };

  const detailCommon = {
    ...common,
    heads,
    surface: "detail" as const,
    explainer: { body: null },
    learnMore: undefined,
    menu: null,
  };
  if (outcome)
    return {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
      ...detailCommon,
      outcome,
    };

  const rate = captions?.borrowRate;
  // Each side's markets open under its headline (the chevron by the icons);
  // the panel keeps the rate and the risk.
  const supplyBreakdown = marketBreakdown(v, "supply", supplyLines);
  const debtBreakdown = marketBreakdown(v, "debt", borrowLines);
  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    ...detailCommon,
    heads: detailCommon.heads.map((h) =>
      h.id === "collateral" && v.supplies.length > 1
        ? { ...h, breakdown: supplyBreakdown }
        : h.id === "debt" && v.borrows.length > 1
          ? { ...h, breakdown: debtBreakdown }
          : h,
    ),
    outcome: undefined,
    panel: [
      [],
      [
        ...(rate
          ? [
              {
                id: "borrow-rate",
                label: rate.avg ? "Average borrow rate" : "Borrow rate",
                value: (
                  <Prov
                    info={
                      rate.avg
                        ? avgBorrowRateProv(rate.legs ?? [], v.marketReadBy)
                        : borrowRateProv(rate.symbol, v.marketReadBy)
                    }
                  >
                    {rate.pct.toFixed(2)}%
                  </Prov>
                ),
                tip: rate.avg
                  ? `The borrow rates of the markets this account owes in, averaged and weighted by each debt's oracle value: ${borrowRatesWords(v)}. Each is read from the Dolomite core and annualised.`
                  : `The current borrow rate on the ${rate.symbol} market, read from the Dolomite core and annualised.`,
              },
            ]
          : []),
        ...(chain
          ? v.status === "open" && dolomiteHasRisk(chain)
            ? dolomiteRiskRows(chain)
            : []
          : holdsRisk && v.borrows.length > 0
            ? dolomiteHeldRows(chainPending)
            : []),
      ],
    ],
  };
}

/** A market row with its token's address for the icon (AssetMark): null
 *  where the page did not resolve the token. */
const withAddress = (r: DolomiteBalanceAmount) => ({ ...r, address: r.token ?? null });

/** One side's markets for the donut's breakdown (asset-donut.tsx), with the
 *  dust control where lines are hidden. */
function marketBreakdown(
  v: DolomitePositionView,
  side: "supply" | "debt",
  { lines, control }: { lines: DolomiteBalanceAmount[]; control: React.ReactNode },
): AssetBreakdown {
  const usdOf = dustUsdOf(v);
  return {
    assets: lines.map((r) => {
      const usd = usdOf(r);
      return {
        id: `${side}-${r.marketId}`,
        symbol: r.symbol,
        address: r.token ?? null,
        usd,
        amount: r.decimalsUnread ? (
          <TokenAmountNotLoaded label={r.symbol} />
        ) : (
          <Prov info={legProv(r, side)}>
            {r.indexUnread ? (
              <span data-index-unread="">—</span>
            ) : (
              <ExactSpan exact={legExact(r)} symbol={r.symbol}>
                {formatCompact(legAmount(r))}
              </ExactSpan>
            )}
          </Prov>
        ),
        usdText:
          usd != null ? (
            <Prov
              info={dolomiteUsdProv(
                `${r.symbol} ${side === "supply" ? "supplied" : "borrowed"}`,
                side === "debt",
                pricedOf(v, [r]),
                v.marketReadBy,
              )}
            >
              {formatUsdValue(usd)}
            </Prov>
          ) : undefined,
      };
    }),
    dust: control ?? undefined,
  };
}

/** The Dolomite account card: its slots, drawn by the shared card. */
export function DolomitePositionCard(props: DolomitePositionCardProps) {
  return <PositionCard slots={useDolomiteCardSlots(props)} />;
}

/** Each borrowed market's rate, "USDC 5.10%, USD1 3.20%". */
const borrowRatesWords = (v: DolomitePositionView): string =>
  v.borrows
    .flatMap((r) => {
      const pct = v.ratesByMarket?.[String(r.marketId)]?.borrowAprPct;
      return pct != null ? [`${r.symbol} ${pct.toFixed(2)}%`] : [];
    })
    .join(", ");

/** Why the transaction count and the event count differ. The index counts
 *  the account's transactions with its liquidations left out (each is the
 *  liquidator's transaction; the triangle counts them). */
function dolomiteCountNote(liquidations: number): string {
  if (liquidations === 1)
    return "the count leaves out the liquidation (the triangle counts it), which writes two rows here";
  return liquidations > 1
    ? `the count leaves out the ${printCount(liquidations)} liquidations (the triangle counts them), and each writes two rows here`
    : "one transaction can write a row per market it moves";
}

/** A liquidated card's two dates: the last liquidation, then the closing,
 *  when they fall on different days. */
function outcomeDates(v: DolomitePositionView): { label: string; at: number }[] | undefined {
  const last = v.liquidations?.at(-1)?.at;
  if (v.status !== "liquidated" || last == null) return undefined;
  if (Math.floor(last / 86400) === Math.floor(v.lastActivityAt / 86400)) return undefined;
  return [
    { label: "Liquidated", at: last },
    { label: "Closed", at: v.lastActivityAt },
  ];
}

/** Build a card view from the listing summary row. */
export function viewFromSummary(s: DolomitePositionSummary): DolomitePositionView {
  return {
    owner: s.owner,
    accountNumber: s.accountNumber,
    accountLabel: s.accountLabel,
    isDolomiteBalance: s.isDolomiteBalance,
    status: s.status,
    everLiquidated: s.everLiquidated,
    supplies: s.supplies,
    borrows: s.borrows,
    peakSupplies: s.peakSupplies,
    peakBorrows: s.peakBorrows,
    liquidationCount: s.liquidationCount,
    txCount: s.txCount,
    lastActivityAt: s.lastActivityAt,
    priceByMarket: s.priceByMarket,
    ratesByMarket: s.ratesByMarket,
    marketReadBy: s.marketReadBy,
  };
}
