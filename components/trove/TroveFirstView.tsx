"use client";

// The Trove page's first view: Liquity V2's slots for the
// shared first view (components/shared/first-view/), each
// part reduced to a simpler view for a reader new to Liquity V2. Every value
// and heading explains itself in a tip. The full page (`?view=detail`) keeps
// the deeper parts until the layout settles.

import { type ReactNode } from "react";
import type { TroveSummary } from "@/types/api/trove";
import type { TroveStateData } from "@/types/api/troveState";
import type { OraclePricesData } from "@/types/api/oracle";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { liquityV2Mcr, fmtMaxLtv } from "@/lib/liquity/ltv";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { FirstView, FirstViewSummary } from "@/components/shared/first-view/first-view";
import { FirstViewMapRow, type FirstViewMapWords } from "@/components/shared/first-view/map-row";
import type { FirstViewSlots } from "@/components/shared/first-view/slots";
import { troveWords } from "@/lib/liquity/event-templates";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { positionName } from "@/lib/shared/position-name";
import { LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import { calculateEconomicsFromEvents, isLiquityMinimal, type MinimalEvent } from "@/lib/liquity/economics";
import { troveEndEvent, troveEndedAt } from "@/lib/liquity-v2/trove-ended-at";
import { formatDate } from "@/lib/date";
import type { AgainstHolding } from "@/lib/shared/against-holding";
import { AgainstHoldingLine } from "@/components/shared/against-holding-line";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import {
  debtUsdProv,
  liquityTroveFaceProv,
  troveLiquidationDropProv,
  trovePeakCollProv,
  trovePeakDebtProv,
  troveYearlyCostProv,
} from "@/lib/liquity/trove-card-provenance";
import {
  troveCollSeizedProv,
  troveInterestPaidProv,
  troveEndedProv,
  troveOpenForProv,
  troveRedemptionsProv,
} from "@/lib/liquity/economics-provenance";
import { rateAfterProv } from "@/lib/liquity/event-provenance";
import { liveFromTroveState, viewFromTroveSummary } from "@/lib/liquity/trove-card-view";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";
import { formatExact } from "@/lib/utils/format";

const usd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 0 : 2 })}`;
// "$" and the figure as two text nodes, as the headline drew them.
const usdCents = (v: number) => (
  <>${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>
);
const pct = (v: number, d = 1) => `${v.toFixed(d)}%`;
const amount = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 0 : 2 });

/** How long a Trove was open, on one scale: days to 90, months to two
 *  years, then years. */
function openFor(from: number, to: number): string {
  const days = Math.max(0, Math.round((to - from) / 86400));
  if (days < 90) return `${days} ${days === 1 ? "day" : "days"}`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `${months} months`;
  return `${(days / 365.25).toFixed(1)} years`;
}

/** The Trove's last event that carried a rate (a close sets it to zero),
 *  with the rate and the event's coordinates for its receipt. */
function lastRate(
  events: readonly MinimalEvent[],
): { rate: number; ctx: LiquityContext; txHash?: string; blockNumber?: number } | null {
  let at = -1;
  let last: { rate: number; ctx: LiquityContext; txHash?: string; blockNumber?: number } | null = null;
  for (const e of events) {
    if (!isLiquityMinimal(e) || e.timestamp < at) continue;
    const r = e.context.data.stateAfter?.annualInterestRate;
    if (r != null && r > 0) {
      at = e.timestamp;
      const { txHash, blockNumber } = e as { txHash?: string; blockNumber?: number };
      last = { rate: r, ctx: e.context.data, txHash, blockNumber };
    }
  }
  return last;
}

/** The Trove's words on the map row. */
export const TROVE_MAP_WORDS: FirstViewMapWords = {
  mapTip: troveWords("first_view_map_tip"),
  fullMap: troveWords("first_view_full_map"),
  // No map: the page holds no read of the Trove (`mapOne` unset).
  unread: troveWords("first_view_map_unread"),
};

export interface TroveFirstViewProps {
  trove: TroveSummary;
  liveState?: TroveStateData;
  prices?: OraclePricesData;
  /** The price strip's assets: the branch's collateral and BOLD. */
  priceAssets: LatestPriceAsset[];
  /** Why an asset has no price, for the strip. */
  priceReason?: string;
  /** The Trove against keeping its tokens (`useTroveAgainstHolding`),
   *  under the summary; null draws nothing. */
  againstHolding?: AgainstHolding | null;
  /** A closed Trove's prices are its closing row's, at this block. */
  pricesAt?: PricesAt;
  /** The Trove's ⋯ menu, after its ID: its status, copy and save, the
   *  share rows and the exports. */
  menu: ReactNode;
  flowTimeline: FlowTimeline | null;
  /** The block the page is read at, where the read names one. */
  readBlock: number | null;
  /** The Trove's events as the page holds them, and whether they are its
   *  whole history: a closed Trove's lifetime figures read them, and say
   *  nothing over part of a history. */
  events: readonly MinimalEvent[];
  whole: boolean;
  /** The map's row (`FirstViewMapRow`): the Trove's map and its side
   *  panel; null draws the row with no map. */
  map: ReactNode;
  /** The full map's address. */
  mapHref: string | null;
}

export function TroveFirstView({
  trove,
  liveState,
  prices,
  priceAssets,
  priceReason,
  pricesAt,
  againstHolding,
  menu,
  readBlock,
  map,
  mapHref,
  events,
  whole,
}: TroveFirstViewProps) {
  const branch = LIQUITY_V2_BRANCHES[trove.collateralType.toLowerCase()];
  const collSymbol = branch?.symbol ?? trove.collateralType;
  const debtSymbol = trove.assetType || "BOLD";
  const price = prices?.[trove.collateralType.toLowerCase() as keyof OraclePricesData] ?? null;
  const coll = liveState?.collateral.entire ?? trove.collateral.amount;
  const debt = liveState?.debt.entire ?? trove.debt.current;
  const rate = liveState?.rates.annualInterestRate ?? trove.metrics.interestRate;
  const open = trove.status === "open";
  const collUsd = price != null ? coll * price : null;
  // The debt at BOLD's $1 face, as the full page's card states it.
  const debtUsd = debt > 0 ? debt : null;
  const ltv = collUsd && collUsd > 0 && debt > 0 ? (debt / collUsd) * 100 : null;
  const mcr = liquityV2Mcr(trove.collateralType);
  const liqPrice = mcr != null && coll > 0 && debt > 0 ? (debt * mcr) / coll : null;
  const drop = liqPrice != null && price != null && price > 0 ? (1 - liqPrice / price) * 100 : null;
  const fee = trove.batch.isMember ? (trove.batch.managementFee ?? 0) : 0;
  const yearly = debt > 0 ? (debt * (rate + fee)) / 100 : null;
  const maxLtv = fmtMaxLtv(trove.collateralType);
  const collNow = coll.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const closed = closedSlots({ trove, events, whole, collSymbol, debtSymbol });
  const registry = useReceiptRegistry();
  // The card's receipts, built against the figures this view states.
  const fp = liquityTroveFaceProv({
    v: viewFromTroveSummary(trove, prices),
    live: liveFromTroveState(trove, liveState, prices),
    coll,
    debt,
    rate,
    priceUsd: price,
    collUsd,
    crPct: collUsd != null && debt > 0 ? (collUsd / debt) * 100 : null,
    liqPrice,
    mcrPct: mcr != null ? Math.round(mcr * 100) : undefined,
  });
  // Each figure's value as written, and as the summary says it (no receipt
  // in the sentence).
  const ltvText = ltv != null ? pct(ltv) : "—";
  const rateText = open ? pct(rate) : "—";

  const slots: FirstViewSlots = {
    hook: "trove-first-view",
    noun: POSITION_NOUN["liquity-v2"],
    heading: {
      protocol: {
        icon: "liquity",
        text: LIQUITY_V2_RAIL_CONFIG.protocol,
        label: LIQUITY_V2_RAIL_CONFIG.protocol,
        tip: troveWords("first_view_tip_protocol"),
      },
      market: {
        text: collSymbol,
        label: troveWords("first_view_branch_label", { coll_symbol: collSymbol }),
        tip: troveWords("first_view_tip_branch", { coll_symbol: collSymbol }),
      },
      id: {
        text: `${trove.id.slice(0, 6)}…`,
        label: troveWords("first_view_id_label"),
        tip: troveWords("first_view_tip_id", { trove_id: trove.id }),
      },
      // The position heading's segments, as the card names the Trove.
      name: positionName({ market: collSymbol, noun: POSITION_NOUN["liquity-v2"], id: trove.id }),
      // The menu's header states it (`TroveHeadingMenuRows`).
      status: null,
      menu,
    },
    // The eyeball (Miles, 14 Dec 2026): the collateral's value the whole
    // track, the debt on it, a mark at the branch's Max LTV.
    glance: {
      label: troveWords("first_view_glance"),
      tip: maxLtv ? troveWords("first_view_tip_glance_max", { max_ltv: maxLtv }) : troveWords("first_view_tip_glance"),
      share: collUsd != null && collUsd > 0 && debtUsd != null ? Math.min(1, Math.max(0, debtUsd / collUsd)) : null,
      mark: mcr != null && mcr > 0 ? 1 / mcr : null,
    },
    headlines: [
      {
        hook: "collateral",
        label: troveWords("first_view_collateral"),
        tip:
          price != null
            ? troveWords("first_view_tip_collateral_priced", {
                coll_now: collNow,
                coll_symbol: collSymbol,
                price_now: usd(price),
              })
            : troveWords("first_view_tip_collateral", { coll_now: collNow, coll_symbol: collSymbol }),
        value: (
          <Prov info={fp.coll} value={formatExact(coll)} symbol={collSymbol}>
            {formatHeadlineAmount(coll, collSymbol)}
          </Prov>
        ),
        said: `${formatHeadlineAmount(coll, collSymbol)} ${collSymbol}`,
        assets: <TokenChipIcon symbol={collSymbol} size={28} filterable={false} />,
        usd: collUsd != null ? <Prov info={fp.collUsd}>{usdCents(collUsd)}</Prov> : null,
      },
      {
        hook: "debt",
        label: troveWords("first_view_debt"),
        tip: troveWords("first_view_tip_debt", {
          debt_now: debt.toLocaleString("en-US", { maximumFractionDigits: 0 }),
          debt_symbol: debtSymbol,
        }),
        value: (
          <Prov info={fp.debt} value={formatExact(debt)} symbol={debtSymbol}>
            {formatHeadlineAmount(debt, debtSymbol)}
          </Prov>
        ),
        said: `${formatHeadlineAmount(debt, debtSymbol)} ${debtSymbol}`,
        assets: <TokenChipIcon symbol={debtSymbol} size={28} filterable={false} />,
        usd: debtUsd != null ? <Prov info={debtUsdProv(debtSymbol, debtUsd, fp.debt)}>{usdCents(debtUsd)}</Prov> : null,
      },
    ],
    figures: [
      {
        label: troveWords("first_view_ltv"),
        value: ltv != null ? <Prov info={fp.cr}>{ltvText}</Prov> : ltvText,
        tip: maxLtv ? troveWords("first_view_tip_ltv", { max_ltv: maxLtv }) : troveWords("first_view_tip_ltv_unknown"),
      },
      {
        label: troveWords("first_view_rate"),
        value: open ? (
          <Prov info={fp.rate} value={formatExact(rate)}>
            {rateText}
          </Prov>
        ) : (
          rateText
        ),
        tip: troveWords("first_view_tip_rate"),
      },
      {
        label: troveWords("first_view_drop"),
        value:
          drop != null && liqPrice != null && price != null ? (
            <Prov info={troveLiquidationDropProv(trove.collateralType, liqPrice, price)}>
              {pct(Math.max(0, drop), 0)}
            </Prov>
          ) : (
            "—"
          ),
        tip:
          liqPrice != null && price != null
            ? troveWords("first_view_tip_drop_priced", {
                coll_symbol: collSymbol,
                liq_price: usd(liqPrice),
                price_now: usd(price),
              })
            : troveWords("first_view_tip_drop", { coll_symbol: collSymbol }),
      },
      {
        label: troveWords("first_view_yearly"),
        value:
          yearly != null ? (
            <Prov
              info={troveYearlyCostProv(debt, rate, fee, liveState != null)}
              value={formatExact(yearly)}
              symbol={debtSymbol}
            >
              {Math.round(yearly).toLocaleString("en-US")} {debtSymbol}
            </Prov>
          ) : (
            "—"
          ),
        tip: troveWords(fee > 0 ? "first_view_tip_yearly_fee" : "first_view_tip_yearly"),
      },
    ],
    ...(closed ?? {}),
    note: againstHolding ? <AgainstHoldingLine result={againstHolding} className="!text-sm" /> : null,
    foot: {
      readBlock,
      prices: {
        assets: priceAssets,
        reason: priceReason,
        subject: POSITION_NOUN["liquity-v2"],
        ...(pricesAt ? { at: pricesAt } : {}),
      },
      counters: {
        lastActivityAt: trove.activity.lastActivityAt,
        eventCount: trove.activity.transactionCount - trove.activity.redemptionCount,
        redemptionCount: trove.activity.redemptionCount,
        order: "age-last",
      },
    },
    map: map ?? <FirstViewMapRow drawing={null} chosen={null} mapHref={mapHref} words={TROVE_MAP_WORDS} />,
  };

  // An open Trove's summary is the shared one, said over the figures
  // without their receipts: LTV and rate as plain text.
  if (!closed)
    slots.summary = (
      <FirstViewSummary
        slots={{
          ...slots,
          figures: [
            { label: slots.figures[0].label, value: ltvText },
            { label: slots.figures[1].label, value: rateText },
          ],
        }}
      />
    );

  return (
    // The figures carry their receipts; the inspector reads them here.
    <ProvReceiptsScope registry={registry} bounds={false}>
      <FirstView slots={slots} />
    </ProvReceiptsScope>
  );
}

/** A closed or liquidated Trove's slots (Miles, 17 Dec 2026): its outcome in
 *  the glance's place, its peaks as muted headlines, and four lifetime
 *  facts in the open figures' places (Open for for LTV, Last rate for the
 *  rate, Redemptions or Collateral seized for the drop, Interest paid for
 *  the yearly interest). Null for an open Trove. */
function closedSlots({
  trove,
  events,
  whole,
  collSymbol,
  debtSymbol,
}: {
  trove: TroveSummary;
  events: readonly MinimalEvent[];
  whole: boolean;
  collSymbol: string;
  debtSymbol: string;
}): Pick<FirstViewSlots, "glance" | "outcome" | "headlines" | "figures" | "summary"> | null {
  if (trove.status === "open") return null;
  const liquidated = trove.status === "liquidated";
  const econ = whole ? calculateEconomicsFromEvents([...events]) : null;
  const unread = troveWords("first_view_tip_unread_history");
  const opened = trove.activity.createdAt;
  const ended = troveEndedAt(trove, events.filter(isLiquityMinimal));
  const endEvent = troveEndEvent(trove, events.filter(isLiquityMinimal)) as {
    blockNumber?: number;
    txHash?: string;
  } | null;
  const collPeak = trove.collateral.peakAmount;
  const debtPeak = trove.debt.peak;
  const last = whole ? lastRate(events) : null;
  const rateP = last ? rateAfterProv(last.ctx, { txHash: last.txHash, blockNumber: last.blockNumber }) : undefined;
  const redemptions = trove.activity.redemptionCount;
  const cleared = econ?.redemption?.totalDebtCleared ?? null;
  const seized = econ?.liquidation?.totalCollateralSeized ?? null;
  const surplus = econ?.liquidation?.totalCollateralSurplus ?? 0;
  const interest = econ ? econ.costs.totalInterestPaid + econ.costs.totalUpfrontFees : null;
  return {
    glance: null,
    outcome: {
      label: troveWords("first_view_outcome"),
      word: troveWords(liquidated ? "first_view_outcome_liquidated" : "first_view_outcome_closed"),
      tip: troveWords(liquidated ? "first_view_tip_outcome_liquidated" : "first_view_tip_outcome_closed"),
      date: endEvent ? (
        <Prov info={troveEndedProv(endEvent.blockNumber, endEvent.txHash)}>{formatDate(ended)}</Prov>
      ) : (
        formatDate(ended)
      ),
      tone: liquidated ? "danger" : "muted",
    },
    headlines: [
      {
        hook: "peak-collateral",
        label: troveWords("first_view_peak_collateral"),
        tip: troveWords("first_view_tip_peak_collateral", { coll_peak: amount(collPeak), coll_symbol: collSymbol }),
        value: (
          <Prov info={trovePeakCollProv} value={formatExact(collPeak)} symbol={collSymbol}>
            {formatHeadlineAmount(collPeak, collSymbol)}
          </Prov>
        ),
        said: `${formatHeadlineAmount(collPeak, collSymbol)} ${collSymbol}`,
        assets: <TokenChipIcon symbol={collSymbol} size={28} filterable={false} />,
        muted: true,
      },
      {
        hook: "peak-debt",
        label: troveWords("first_view_peak_debt"),
        tip: troveWords("first_view_tip_peak_debt", { debt_peak: amount(debtPeak), debt_symbol: debtSymbol }),
        value: (
          <Prov info={trovePeakDebtProv} value={formatExact(debtPeak)} symbol={debtSymbol}>
            {formatHeadlineAmount(debtPeak, debtSymbol)}
          </Prov>
        ),
        said: `${formatHeadlineAmount(debtPeak, debtSymbol)} ${debtSymbol}`,
        assets: <TokenChipIcon symbol={debtSymbol} size={28} filterable={false} />,
        muted: true,
      },
    ],
    figures: [
      {
        label: troveWords("first_view_open_for"),
        value: <Prov info={troveOpenForProv(formatDate(opened), formatDate(ended))}>{openFor(opened, ended)}</Prov>,
        tip: troveWords("first_view_tip_open_for", { opened: formatDate(opened), closed: formatDate(ended) }),
      },
      {
        label: troveWords("first_view_last_rate"),
        value:
          last == null ? (
            "—"
          ) : rateP ? (
            <Prov info={rateP.info} value={rateP.value}>
              {pct(last.rate)}
            </Prov>
          ) : (
            pct(last.rate)
          ),
        tip: whole ? troveWords("first_view_tip_last_rate") : unread,
      },
      liquidated
        ? {
            label: troveWords("first_view_seized"),
            value:
              seized != null ? (
                <Prov info={troveCollSeizedProv} value={formatExact(seized)} symbol={collSymbol}>
                  {amount(seized)} {collSymbol}
                </Prov>
              ) : (
                "—"
              ),
            tip: !whole
              ? unread
              : surplus > 0
                ? troveWords("first_view_tip_seized_surplus", { surplus: amount(surplus), coll_symbol: collSymbol })
                : troveWords("first_view_tip_seized"),
          }
        : {
            label: troveWords("first_view_redemptions"),
            value:
              redemptions === 0 ? (
                <Prov info={troveRedemptionsProv} value="0">
                  {troveWords("first_view_redemptions_none")}
                </Prov>
              ) : cleared != null ? (
                <Prov info={troveRedemptionsProv}>
                  {redemptions} · {amount(cleared)} {debtSymbol}
                </Prov>
              ) : (
                <Prov info={troveRedemptionsProv} value={String(redemptions)}>
                  {redemptions}
                </Prov>
              ),
            tip: troveWords("first_view_tip_redemptions"),
          },
      {
        label: troveWords("first_view_interest_paid"),
        value:
          interest != null ? (
            <Prov info={troveInterestPaidProv} value={formatExact(interest)} symbol={debtSymbol}>
              {amount(interest)} {debtSymbol}
            </Prov>
          ) : (
            "—"
          ),
        tip: econ
          ? troveWords("first_view_tip_interest_paid", {
              upfront: amount(econ.costs.totalUpfrontFees),
              debt_symbol: debtSymbol,
            })
          : unread,
      },
    ],
    summary: liquidated
      ? troveWords("first_view_summary_liquidated", {
          coll_symbol: collSymbol,
          debt_symbol: debtSymbol,
          coll_peak: amount(collPeak),
          debt_peak: amount(debtPeak),
          opened: formatDate(opened),
          closed: formatDate(ended),
        })
      : troveWords("first_view_summary_closed", {
          coll_symbol: collSymbol,
          debt_symbol: debtSymbol,
          coll_peak: amount(collPeak),
          debt_peak: amount(debtPeak),
          opened: formatDate(opened),
          closed: formatDate(ended),
        }),
  };
}
