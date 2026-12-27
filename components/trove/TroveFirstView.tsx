"use client";

// The Trove page's first view: Liquity V2's slots for the
// shared first view (components/shared/first-view/), each
// part reduced to a simpler view for a reader new to Liquity V2. Every value
// and heading explains itself in a tip. The full page (`?view=detail`) keeps
// the deeper parts until the layout settles.

import { fallText } from "@/lib/shared/price-fall";
import { branchMcrProvOf } from "@/lib/liquity/branch-mcr-provenance";
import { type ReactNode } from "react";
import type { TroveSummary } from "@/types/api/trove";
import type { TroveStateData } from "@/types/api/troveState";
import type { OraclePricesData } from "@/types/api/oracle";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { formatCompact, formatHeadlineAmount } from "@/lib/shared/format-compact";
import { liquityV2Mcr, fmtMaxLtv, liquityFamilyTerms } from "@/lib/liquity/ltv";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { FirstView, FirstViewSummary } from "@/components/shared/first-view/first-view";
import { DelegateDeprecationNotice } from "@/components/protocol/liquity-family/delegate-deprecation";
import { NO_FIGURE_WHY } from "@/components/shared/first-view/card-extras";
import { getBatchManagerByAddress, getBatchManagerDeprecation } from "@/lib/services/batch-manager-service";
import { unavailableWords } from "@/components/shared/position-card-panel";
import { FirstViewMapRow, type FirstViewMapWords } from "@/components/shared/first-view/map-row";
import {
  GLANCE_NOT_READ,
  NOT_READ,
  glanceShare,
  type FirstViewFigure,
  type FirstViewHistoryFact,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import { troveWords } from "@/lib/liquity/event-templates";
import { troveNodes } from "@/lib/liquity/trove-nodes";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { positionName } from "@/lib/shared/position-name";
import { LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import { calculateEconomicsFromEvents, isLiquityMinimal, type MinimalEvent } from "@/lib/liquity/economics";
import { troveEndEvent, troveEndedAt } from "@/lib/liquity-v2/trove-ended-at";
import { troveHistory, type TroveHistory } from "@/lib/liquity-v2/trove-history";
import { formatDate } from "@/lib/date";
import type { AgainstHolding } from "@/lib/shared/against-holding";
import { AgainstHoldingLine, useAgainstHolding } from "@/components/shared/against-holding-line";
import {
  Prov,
  ProvReceiptsScope,
  useReceiptRegistry,
  type Provenance,
  type ProvInput,
} from "@/components/shared/provenance";
import {
  debtUsdProv,
  liquityTroveFaceProv,
  troveLiquidationDropProv,
  trovePeakCollProv,
  trovePeakDebtProv,
  troveYearlyCostProv,
} from "@/lib/liquity/trove-card-provenance";
import {
  type InterestTerms,
  debtLiquidatedProv,
  troveCollSeizedProv,
  troveDelegateJoinsProv,
  troveInterestPaidProv,
  troveInterestToDateProv,
  troveEndedProv,
  troveOpenedProv,
  troveOpenForProv,
  troveRateChangesProv,
  holdsRedemptions,
  troveRedemptionCountProv,
  troveRedemptionDebtProvFor,
  troveRedemptionsProvFor,
} from "@/lib/liquity/economics-provenance";
import { collChangeProv, debtChangeProv, liquidationSurplusProv, rateAfterProv } from "@/lib/liquity/event-provenance";
import { liveFromTroveState, viewFromTroveSummary } from "@/lib/liquity/trove-card-view";
import { troveCardTips } from "@/lib/liquity/trove-card-tips";
import {
  troveDebtInFrontProv,
  troveQueueShareProv,
  troveRedemptionProv,
  troveTrovesAheadProv,
} from "@/lib/liquity/trove-queue-provenance";
import { RateDelegate } from "@/components/protocol/liquity-family/rate-delegate";
import { pct as sharePct } from "@/components/shared/ratio-bar";
import type { TroveQueue } from "@/hooks/useDebtInFront";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";
import { type DecimalSum, formatExact } from "@/lib/utils/format";
import { figureReceipt } from "@/lib/shared/figure-receipt";
import type { TroveLifeDigits } from "@/lib/liquity-v2/life-digits";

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

/** Why a dotted third party's line lists nothing on the Trove's map (its
 *  sheet's "not counted"), by the party's id before its branch. */
export const TROVE_UNREAD_LINE_WORDS: Record<string, string> = {
  "rate-delegate": troveWords("first_view_line_unread_delegate"),
  "batch-manager": troveWords("first_view_line_unread_batch"),
};

/** The Trove's place in its branch's redemption queue, the figures' third
 *  row. A dormant Trove is outside the sorted queue: a redemption takes it
 *  first when it is the branch's last dormant Trove, and never otherwise. */
function queueFigures(
  queue: TroveQueue,
  {
    trove,
    debt,
    live,
    collSymbol,
    debtSymbol,
  }: { trove: TroveSummary; debt: number; live: boolean; collSymbol: string; debtSymbol: string },
): FirstViewFigure[] {
  // Only a redemption empties an open Trove's debt, and leaves it dormant. The
  // listing's debt can lag a borrow, so the live read's alone says so.
  if (trove.isZombie || (live && debt <= 0)) {
    const last = queue.lastZombieTroveId;
    // No redemption reaches a Trove the live read finds with no debt.
    const first = live && debt <= 0 ? false : last == null ? null : last === BigInt(trove.id).toString();
    const label = troveWords("first_view_redemption");
    const tip = troveWords("first_view_tip_redemption");
    if (first == null)
      return [
        queue.loading
          ? { label, tip, value: null, pending: true }
          : { label, tip: `${tip} ${troveWords("first_view_queue_unread")}`, value: "—" },
      ];
    const info = troveRedemptionProv(collSymbol, !(live && debt <= 0));
    return [
      {
        label,
        tip,
        value: (
          <Prov info={info}>{troveWords(first ? "first_view_redemption_first" : "first_view_redemption_none")}</Prov>
        ),
      },
    ];
  }
  const tips = troveCardTips(collSymbol, debtSymbol, liquityFamilyTerms("liquity-v2")).rows;
  const figure = (id: string, label: string, value: ReactNode | null): FirstViewFigure =>
    queue.loading
      ? { label, tip: tips[id], value: null, pending: true }
      : value == null
        ? { label, tip: `${tips[id]} ${troveWords("first_view_queue_unread")}`, value: "—" }
        : { label, tip: tips[id], value };
  const { debtInFront, trovesAhead, queueDebtTotal: total } = queue;
  const share =
    debtInFront != null && total != null && total > 0
      ? {
          label: troveWords("first_view_queue_share"),
          value: sharePct(Math.min(1, debtInFront / total)),
          info: troveQueueShareProv(collSymbol, { debtInFront, total }),
        }
      : null;
  return [
    {
      ...figure(
        "debt-in-front",
        troveWords("first_view_debt_in_front"),
        debtInFront == null ? null : (
          <Prov
            info={troveDebtInFrontProv(collSymbol, trovesAhead)}
            value={formatExact(debtInFront)}
            symbol={debtSymbol}
          >
            {debtInFront === 0 ? "0" : formatCompact(debtInFront)} {debtSymbol}
          </Prov>
        ),
      ),
      ...(share ? { tipFigures: [share] } : {}),
    },
    figure(
      "troves-in-front",
      troveWords("first_view_troves_in_front"),
      trovesAhead == null ? null : (
        <Prov info={troveTrovesAheadProv(collSymbol, trovesAhead)} value={String(trovesAhead)}>
          {trovesAhead.toLocaleString("en-US")}
        </Prov>
      ),
    ),
  ];
}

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
  /** The Trove's place in the redemption queue (`useDebtInFront`); null
   *  draws no row: a shut-down branch, or a caller with no read of it. */
  queue?: TroveQueue | null;
  /** The branch is shut down: interest and the delegate's fee have stopped, so
   *  no yearly cost stands. The Trove can still be liquidated
   *  (`liquidatesAfterShutdown`). */
  shutDown?: boolean;
  /** The price's receipt row where `prices` holds the contract's price, on a
   *  shut-down branch. */
  priceRow?: ProvInput;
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
  queue = null,
  shutDown = false,
  priceRow,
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
  // Why an open Trove's figures that need the price have none: the read gave
  // no answer, or answered without the branch's price.
  const priceless = open && price == null ? unavailableWords(prices ? true : NOT_READ) : null;
  // The debt at BOLD's $1 face, as the full page's card states it.
  const debtUsd = debt > 0 ? debt : null;
  const ltv = collUsd && collUsd > 0 && debt > 0 ? (debt / collUsd) * 100 : null;
  const mcr = liquityV2Mcr(trove.collateralType);
  const liqPrice = mcr != null && coll > 0 && debt > 0 ? (debt * mcr) / coll : null;
  const drop = liqPrice != null && price != null && price > 0 ? fallText(1 - liqPrice / price) : null;
  const fee = trove.batch.isMember ? (trove.batch.managementFee ?? 0) : 0;
  const yearly = debt > 0 ? (debt * (rate + fee)) / 100 : null;
  const maxLtv = fmtMaxLtv(trove.collateralType);
  const mcrInfo = branchMcrProvOf("liquity-v2", trove.collateralType);
  const collNow = coll.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const econ = whole ? calculateEconomicsFromEvents([...events]) : null;
  const closed = closedSlots({ trove, events, whole, econ, collSymbol, debtSymbol });
  const history = troveHistory({
    events: events.filter(isLiquityMinimal),
    econ,
    peak: { coll: trove.collateral.peakAmount, debt: trove.debt.peak },
    redemptionCount: trove.activity.redemptionCount,
    debtNow: open ? debt : 0,
    now: open ? { coll, debt } : null,
    printsSame: (a, b) => formatHeadlineAmount(a) === formatHeadlineAmount(b),
  });
  const registry = useReceiptRegistry();
  const holding = useAgainstHolding(againstHolding);
  // The card's receipts, built against the figures this view states.
  const fp = liquityTroveFaceProv({
    v: viewFromTroveSummary(trove, prices),
    live: liveFromTroveState(trove, liveState, prices),
    coll,
    debt,
    rate,
    priceUsd: price,
    priceRow,
    collUsd,
    crPct: collUsd != null && debt > 0 ? (collUsd / debt) * 100 : null,
    liqPrice,
    mcrPct: mcr != null ? Math.round(mcr * 100) : undefined,
  });
  // Each figure's value as written; the summary says it with an echo of
  // its receipt.
  const ltvText = ltv != null ? pct(ltv) : "—";
  // A redemption can take an open Trove's whole debt: nothing to weigh, cost
  // or liquidate.
  const noDebt = open && debt <= 0 ? { value: NO_FIGURE_WHY.noDebt, unavailable: true as const } : null;
  const stopped = noDebt ?? (open && shutDown ? { value: NO_FIGURE_WHY.shutDown, unavailable: true as const } : null);
  const deprecation = open ? getBatchManagerDeprecation(trove.batch.manager) : null;
  const rateText = open ? pct(rate) : "—";

  const contractPriced =
    shutDown && price != null ? ` ${troveWords("first_view_tip_contract_price", { coll_symbol: collSymbol })}` : "";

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
      ...(!prices && debt > 0 ? GLANCE_NOT_READ : glanceShare(collUsd, debt)),
      mark: mcr != null && mcr > 0 ? 1 / mcr : null,
      ...(maxLtv && mcrInfo
        ? { tipFigures: [{ label: liquityFamilyTerms("liquity-v2").limit, value: maxLtv, info: mcrInfo }] }
        : {}),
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
        said: (
          <Prov info={fp.coll} value={formatExact(coll)} symbol={collSymbol} echo>
            {formatHeadlineAmount(coll, collSymbol)} {collSymbol}
          </Prov>
        ),
        none: coll <= 0,
        assets: <TokenChipIcon symbol={collSymbol} size={28} filterable={false} />,
        usd:
          collUsd != null ? (
            <Prov info={fp.collUsd}>{usdCents(collUsd)}</Prov>
          ) : priceless && coll > 0 ? (
            <span className="text-rb-500">{priceless}</span>
          ) : null,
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
        said: (
          <Prov info={fp.debt} value={formatExact(debt)} symbol={debtSymbol} echo>
            {formatHeadlineAmount(debt, debtSymbol)} {debtSymbol}
          </Prov>
        ),
        none: debt <= 0,
        assets: <TokenChipIcon symbol={debtSymbol} size={28} filterable={false} />,
        usd: debtUsd != null ? <Prov info={debtUsdProv(debtSymbol, debtUsd, fp.debt)}>{usdCents(debtUsd)}</Prov> : null,
      },
    ],
    ...(deprecation
      ? {
          notice: (
            <DelegateDeprecationNotice
              protocol="liquity-v2"
              batch={{ managerName: getBatchManagerByAddress(trove.batch.manager)?.name ?? null, deprecation }}
            />
          ),
        }
      : {}),
    figures: [
      {
        label: troveWords("first_view_ltv"),
        ...(priceless && debt > 0 && coll > 0
          ? { value: priceless, unavailable: true as const }
          : (noDebt ?? {
              value: ltv != null ? <Prov info={fp.cr}>{ltvText}</Prov> : ltvText,
              said:
                ltv != null ? (
                  <Prov info={fp.cr} echo>
                    {ltvText}
                  </Prov>
                ) : (
                  ltvText
                ),
            })),
        tip: `${maxLtv ? troveWords("first_view_tip_ltv", { max_ltv: maxLtv }) : troveWords("first_view_tip_ltv_unknown")}${contractPriced}`,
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
        said: open ? (
          <Prov info={fp.rate} value={formatExact(rate)} echo>
            {rateText}
          </Prov>
        ) : (
          rateText
        ),
        tip:
          open && shutDown
            ? troveWords("card_tip_rate_shutdown")
            : open && trove.batch.isMember
              ? `${troveWords("first_view_tip_rate_delegate")} ${troveWords("first_view_tip_delegate_fee")}`
              : troveWords("first_view_tip_rate"),
        ...(open && trove.batch.isMember
          ? {
              under: (
                <RateDelegate
                  name={getBatchManagerByAddress(trove.batch.manager)?.name ?? null}
                  address={trove.batch.manager || null}
                  fee={
                    shutDown ? undefined : trove.batch.managementFee == null ? null : { pct: trove.batch.managementFee }
                  }
                />
              ),
            }
          : {}),
      },
      {
        label: troveWords("first_view_drop"),
        value:
          drop != null && liqPrice != null && price != null ? (
            <Prov info={troveLiquidationDropProv(trove.collateralType, liqPrice, price, priceRow)}>{drop}</Prov>
          ) : liqPrice != null && priceless ? (
            priceless
          ) : (
            "—"
          ),
        ...(liqPrice != null && priceless ? { unavailable: true as const } : noDebt),
        tip:
          liqPrice != null && price != null
            ? `${troveWords("first_view_tip_drop_priced", {
                coll_symbol: collSymbol,
                liq_price: usd(liqPrice),
                price_now: usd(price),
              })}${contractPriced}`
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
        ...stopped,
        tip: troveWords(fee > 0 ? "first_view_tip_yearly_fee" : "first_view_tip_yearly"),
      },
      ...(open && queue ? queueFigures(queue, { trove, debt, live: liveState != null, collSymbol, debtSymbol }) : []),
    ],
    ...(closed?.slots ?? {}),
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

  // The summary tells the Trove's history where the page holds it, ending
  // on today's values or on how the Trove ended; else an open Trove's
  // summary is the shared one, a closed Trove's its own.
  // "Against holding" is the history's last sentence, in place of the note
  // under it; in a token unit it stays the note.
  if (history && (!closed || closed.ending)) {
    const holdingSaid =
      holding && !againstHolding?.unit ? (
        <>
          {" "}
          {holdingNodes(
            holding.dollars,
            open,
            <Prov info={holding.prov} value={holding.text}>
              ${Math.abs(holding.dollars).toLocaleString("en-US")}
            </Prov>,
          )}
        </>
      ) : null;
    slots.history = {
      facts: historyFacts(history, {
        collSymbol,
        debtSymbol,
        open,
        digits: econ!.digits,
        terms: interestTerms(econ!),
        debtNow: debt,
      }),
      close: (
        <>
          {closed ? closed.ending : <FirstViewSummary slots={slots} following />}
          {holdingSaid}
        </>
      ),
    };
    if (holdingSaid) slots.note = null;
  }

  return (
    // The figures carry their receipts; the inspector reads them here.
    <ProvReceiptsScope registry={registry} bounds={false}>
      <FirstView slots={slots} />
    </ProvReceiptsScope>
  );
}

/** The history's "Against holding" sentence, by the figure's sign and
 *  whether the Trove is open. */
function holdingNodes(dollars: number, open: boolean, amount: ReactNode): ReactNode {
  if (dollars < 0)
    return open
      ? troveNodes("first_view_history_holding_behind", { amount })
      : troveNodes("first_view_history_holding_behind_closed", { amount });
  if (dollars > 0)
    return open
      ? troveNodes("first_view_history_holding_ahead", { amount })
      : troveNodes("first_view_history_holding_ahead_closed", { amount });
  return open
    ? troveNodes("first_view_history_holding_level", {})
    : troveNodes("first_view_history_holding_level_closed", {});
}

type Econ = ReturnType<typeof calculateEconomicsFromEvents>;

/** The coordinates of an event the page holds, for its receipts. */
const coordsOf = (e: MinimalEvent) => {
  const { txHash, blockNumber } = e as { txHash?: string; blockNumber?: number };
  return { txHash, blockNumber };
};

/** "once", "twice", "5 times". */
const times = (n: number) =>
  troveWords(
    n === 1 ? "first_view_history_times_one" : n === 2 ? "first_view_history_times_two" : "first_view_history_times",
    { count: n },
  );

/** What the lifetime interest is worked from (`interestByDifference`). */
const interestTerms = (econ: NonNullable<Econ>): InterestTerms => ({
  repaid: econ.position.totalRepaid,
  redeemed: econ.redemption?.totalDebtCleared ?? 0,
  liquidated: econ.liquidation?.totalDebtCleared ?? 0,
  borrowed: econ.position.totalBorrowed,
});

/** The Trove's history as the summary's facts, each figure with its
 *  receipt: an echo where the figure stands beside the summary too. */
function historyFacts(
  h: TroveHistory<MinimalEvent>,
  {
    collSymbol,
    debtSymbol,
    open,
    digits,
    terms,
    debtNow,
  }: {
    collSymbol: string;
    debtSymbol: string;
    open: boolean;
    digits: TroveLifeDigits;
    terms: InterestTerms;
    debtNow: number;
  },
): FirstViewHistoryFact[] {
  const redeemedDebt = h.redeemed.debtCleared;
  const ctx = isLiquityMinimal(h.opened.event) ? h.opened.event.context.data : null;
  const coords = coordsOf(h.opened.event);
  const collOpen = ctx ? collChangeProv(ctx, coords) : undefined;
  const debtOpen = ctx ? debtChangeProv(ctx, coords) : undefined;
  // The amounts as the headlines and today's values state them.
  const sum = (v: number, symbol: string) => `${formatHeadlineAmount(v, symbol)} ${symbol}`;
  const timesNode = (n: number, info: Provenance) => (
    <Prov info={info} value={String(n)}>
      {times(n)}
    </Prov>
  );
  const rateTimes = timesNode(h.rateChanges.count, troveRateChangesProv(h.rateChanges.times));
  const joinTimes = timesNode(h.delegateJoins.count, troveDelegateJoinsProv(h.delegateJoins.times));
  const interestNode = open ? (
    <Prov {...figureReceipt(troveInterestToDateProv(terms, debtNow), h.interest.amount)} symbol={debtSymbol}>
      {sum(h.interest.amount, debtSymbol)}
    </Prov>
  ) : (
    <Prov {...figureReceipt(troveInterestPaidProv(terms), h.interest.amount)} symbol={debtSymbol} echo>
      {sum(h.interest.amount, debtSymbol)}
    </Prov>
  );
  return [
    {
      kind: "opened",
      present: true,
      said: troveNodes("first_view_history_opened", {
        coll_symbol: collSymbol,
        opened: <Prov info={troveOpenedProv(coords.blockNumber, coords.txHash)}>{formatDate(h.opened.at)}</Prov>,
        coll_open: collOpen ? (
          <Prov info={collOpen.info} value={collOpen.value} symbol={collSymbol}>
            {sum(h.opened.coll, collSymbol)}
          </Prov>
        ) : (
          sum(h.opened.coll, collSymbol)
        ),
        debt_open: debtOpen ? (
          <Prov info={debtOpen.info} value={debtOpen.value} symbol={debtSymbol}>
            {sum(h.opened.debt, debtSymbol)}
          </Prov>
        ) : (
          sum(h.opened.debt, debtSymbol)
        ),
      }),
    },
    {
      kind: "peak",
      present: h.peak.present,
      // A closed Trove's peaks are its headlines.
      said: troveNodes("first_view_history_peak", {
        coll_peak: (
          <Prov {...figureReceipt(trovePeakCollProv, h.peak.coll)} symbol={collSymbol} echo={!open}>
            {sum(h.peak.coll, collSymbol)}
          </Prov>
        ),
        debt_peak: (
          <Prov {...figureReceipt(trovePeakDebtProv, h.peak.debt)} symbol={debtSymbol} echo={!open}>
            {sum(h.peak.debt, debtSymbol)}
          </Prov>
        ),
      }),
    },
    {
      kind: "redeemed",
      present: h.redeemed.present,
      said: troveNodes("first_view_history_redeemed", {
        times: timesNode(h.redeemed.count, troveRedemptionCountProv(h.redeemed.count, h.redeemed.times)),
        debt_cleared: !holdsRedemptions(h.redeemed.count, h.redeemed.times) ? (
          <Prov info={troveRedemptionDebtProvFor(debtSymbol, h.redeemed.count, h.redeemed.times)}>—</Prov>
        ) : (
          <Prov
            {...figureReceipt(
              troveRedemptionDebtProvFor(debtSymbol, h.redeemed.count, h.redeemed.times),
              redeemedDebt,
              digits.redeemed,
            )}
            symbol={debtSymbol}
          >
            {sum(redeemedDebt, debtSymbol)}
          </Prov>
        ),
      }),
    },
    // A Liquity V2 liquidation ends the Trove: the close tells it.
    {
      kind: "interest",
      present: h.interest.present,
      said: open
        ? troveNodes("first_view_history_interest_open", { interest: interestNode })
        : troveNodes("first_view_history_interest_closed", { interest: interestNode }),
    },
    {
      kind: "rate-changes",
      present: h.rateChanges.present,
      said: troveNodes("first_view_history_rate_changes", { times: rateTimes }),
      joined: troveNodes("first_view_history_rate_changes_joined", { times: rateTimes }),
    },
    {
      kind: "delegate-joins",
      present: h.delegateJoins.present,
      said: troveNodes("first_view_history_delegate_joins", { times: joinTimes }),
      joined: troveNodes("first_view_history_delegate_joins_joined", { times: joinTimes }),
    },
  ];
}

/** A closed or liquidated Trove's slots (Miles, 17 Dec 2026): its outcome in
 *  the glance's place, its peaks as headlines their labels name, and four lifetime
 *  facts in the open figures' places (Open for for LTV, Last rate for the
 *  rate, Redemptions or Collateral seized for the drop, Interest and fees
 *  paid for the yearly interest); and `ending`, how and when it ended, which
 *  closes its history. Null for an open Trove. */
function closedSlots({
  trove,
  events,
  whole,
  econ,
  collSymbol,
  debtSymbol,
}: {
  trove: TroveSummary;
  events: readonly MinimalEvent[];
  whole: boolean;
  econ: Econ;
  collSymbol: string;
  debtSymbol: string;
}): {
  slots: Pick<FirstViewSlots, "glance" | "outcome" | "headlines" | "figures" | "summary">;
  ending: ReactNode;
} | null {
  if (trove.status === "open") return null;
  const liquidated = trove.status === "liquidated";
  const unread = troveWords("first_view_tip_unread_history");
  const opened = trove.activity.createdAt;
  const ended = troveEndedAt(trove, events.filter(isLiquityMinimal));
  const endEvent = troveEndEvent(trove, events.filter(isLiquityMinimal));
  const endCoords = endEvent ? coordsOf(endEvent) : null;
  const collPeak = trove.collateral.peakAmount;
  const debtPeak = trove.debt.peak;
  const last = whole ? lastRate(events) : null;
  const rateP = last ? rateAfterProv(last.ctx, { txHash: last.txHash, blockNumber: last.blockNumber }) : undefined;
  const redemptions = trove.activity.redemptionCount;
  const digits = econ?.digits ?? {};
  const timesOf = (operation: string) =>
    whole
      ? events.filter((e) => isLiquityMinimal(e) && e.context.data.operation === operation).map((e) => e.timestamp)
      : [];
  const cleared = holdsRedemptions(redemptions, timesOf("redeemCollateral"))
    ? (econ?.redemption?.totalDebtCleared ?? null)
    : null;
  const seized = econ?.liquidation?.totalCollateralSeized ?? null;
  const liquidatedDebt = econ?.liquidation?.totalDebtCleared ?? 0;
  const surplus = econ?.liquidation?.totalCollateralSurplus ?? 0;
  const interest = econ ? econ.costs.totalInterestPaid + econ.costs.totalUpfrontFees : null;
  const closedOn = endCoords ? (
    <Prov info={troveEndedProv(endCoords.blockNumber, endCoords.txHash)} echo>
      {formatDate(ended)}
    </Prov>
  ) : (
    formatDate(ended)
  );
  const liquidation = econ?.liquidation;
  const liqDebt = liquidation && (
    <Prov
      {...figureReceipt(debtLiquidatedProv(timesOf("liquidate")), liquidatedDebt, digits.liquidated)}
      symbol={debtSymbol}
    >
      {formatHeadlineAmount(liquidatedDebt, debtSymbol)} {debtSymbol}
    </Prov>
  );
  const liqSeized = seized != null && (
    <Prov {...figureReceipt(troveCollSeizedProv(digits), seized, digits.seized)} symbol={collSymbol} echo>
      {formatHeadlineAmount(seized, collSymbol)} {collSymbol}
    </Prov>
  );
  // Null where the page holds no liquidation to tell: the history then
  // gives way to the summary below.
  const ending = !liquidated
    ? troveNodes("first_view_history_closed", { closed: closedOn })
    : !liquidation
      ? null
      : surplus > 0 && endEvent
        ? troveNodes("first_view_history_liquidated_surplus", {
            closed: closedOn,
            debt_cleared: liqDebt,
            coll_seized: liqSeized,
            surplus: (
              <Prov
                {...figureReceipt(
                  liquidationSurplusProv(endEvent.context.data, endCoords ?? undefined),
                  surplus,
                  digits.surplus,
                )}
                symbol={collSymbol}
              >
                {formatHeadlineAmount(surplus, collSymbol)} {collSymbol}
              </Prov>
            ),
          })
        : troveNodes("first_view_history_liquidated", {
            closed: closedOn,
            debt_cleared: liqDebt,
            coll_seized: liqSeized,
          });
  const slots: Pick<FirstViewSlots, "glance" | "outcome" | "headlines" | "figures" | "summary"> = {
    glance: null,
    outcome: {
      label: troveWords("first_view_outcome"),
      word: troveWords(liquidated ? "first_view_outcome_liquidated" : "first_view_outcome_closed"),
      tip: troveWords(liquidated ? "first_view_tip_outcome_liquidated" : "first_view_tip_outcome_closed"),
      date: endCoords ? (
        <Prov info={troveEndedProv(endCoords.blockNumber, endCoords.txHash)}>{formatDate(ended)}</Prov>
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
          <Prov {...figureReceipt(trovePeakCollProv, collPeak)} symbol={collSymbol}>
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
          <Prov {...figureReceipt(trovePeakDebtProv, debtPeak)} symbol={debtSymbol}>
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
                <Prov {...figureReceipt(troveCollSeizedProv(digits), seized, digits.seized)} symbol={collSymbol}>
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
                <Prov info={troveRedemptionCountProv(0, [])} value="0">
                  {troveWords("first_view_redemptions_none")}
                </Prov>
              ) : cleared != null ? (
                <Prov info={troveRedemptionsProvFor(debtSymbol, redemptions, timesOf("redeemCollateral"))}>
                  {redemptions} · {amount(cleared)} {debtSymbol}
                </Prov>
              ) : (
                <Prov
                  info={troveRedemptionCountProv(redemptions, timesOf("redeemCollateral"))}
                  value={String(redemptions)}
                >
                  {redemptions}
                </Prov>
              ),
            tip: troveWords("first_view_tip_redemptions"),
          },
      {
        label: troveWords("first_view_interest_paid"),
        value:
          interest != null ? (
            <Prov {...figureReceipt(troveInterestPaidProv(interestTerms(econ!)), interest)} symbol={debtSymbol}>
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
  return { slots, ending };
}
