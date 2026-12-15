"use client";

// The Trove page's first view (ui-jobs 1028): the position card's elements,
// each reduced to a simpler view for a reader new to Liquity V2, on the page
// background with no raised card. Top to bottom: the heading (chain,
// protocol, branch, Trove, the ⋮), the headline (lifetime-flows bars, four
// figures, the card's foot row), a short summary, and the Trove's map with a
// side panel listing its events by line. Every value and heading explains itself in a tip. The
// full page (`?view=detail`) keeps the deeper parts until the layout settles.

import { HOVER_ROW } from "@/lib/shared/ui-grammar";
import { FloatingShare } from "@/components/shared/floating-share";
import Link from "next/link";
import { useRef, type ReactNode, type RefObject } from "react";
import { Box, Maximize } from "lucide-react";
import type { TroveSummary } from "@/types/api/trove";
import type { TroveStateData } from "@/types/api/troveState";
import type { OraclePricesData } from "@/types/api/oracle";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { liquityV2Mcr, fmtMaxLtv } from "@/lib/liquity/ltv";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import { LatestPrices, type LatestPriceAsset } from "@/components/shared/latest-prices";
import { PositionCardMeta } from "@/components/shared/position-card-meta";
import { RevealTip } from "@/components/shared/reveal-tip";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { ChainGlyph } from "@/components/icons/chain-glyphs";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { PlainSectionsContext } from "@/components/shared/position-card-edge";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "the Trove page's first view, a layout sketch in a design round (ui-jobs 1028): its figures take their receipts once the layout settles";

const SUMMARY_PLACEHOLDER =
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.";

const usd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 0 : 2 })}`;
const pct = (v: number, d = 1) => `${v.toFixed(d)}%`;

/** A value or heading that explains itself: a press opens the tip. */
function Tipped({
  tip,
  label,
  children,
  className,
}: {
  tip: string;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <RevealTip
      tip={tip}
      label={`${label}. ${tip}`}
      wrap
      focusable
      className={`rounded-sm focus-ring ${className ?? ""}`}
    >
      <span className="cursor-help decoration-rb-600 decoration-dotted underline-offset-4 hover:underline">
        {children}
      </span>
    </RevealTip>
  );
}

/** The eyeball (Miles, 14 Dec 2026): the collateral's value and the debt
 *  as two bars on one scale, the collateral's the whole track, and a mark
 *  on the debt's row at the branch's Max LTV, where liquidation begins. */
function Eyeball({
  collUsd,
  debtUsd,
  maxLtv,
  tip,
}: {
  collUsd: number | null;
  debtUsd: number | null;
  /** The branch's Max LTV as a fraction (1 ÷ MCR). */
  maxLtv: number | null;
  tip: string;
}) {
  const share = collUsd != null && collUsd > 0 && debtUsd != null ? Math.min(1, Math.max(0, debtUsd / collUsd)) : null;
  return (
    <div className="col-span-2 shrink-0" data-first-view-eyeball="">
      <div className="text-sm text-rb-500">
        <Tipped tip={tip} label="At a glance">
          At a glance
        </Tipped>
      </div>
      <div className="mt-3 w-36 space-y-1.5" aria-hidden>
        <div className="h-3 rounded-sm bg-blue-500" style={{ opacity: share == null ? 0.3 : 1 }} />
        <div className="relative h-3 rounded-sm bg-rb-100 dark:bg-rb-800/60">
          {share != null && (
            <div className="h-full rounded-sm bg-green-500 dark:bg-green-400" style={{ width: `${share * 100}%` }} />
          )}
          {maxLtv != null && (
            <div
              className="absolute -inset-y-1 w-0.5 rounded-full bg-orange-500 dark:bg-orange-400"
              style={{ left: `calc(${maxLtv * 100}% - 1px)` }}
              data-first-view-eyeball-max=""
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** A headline figure (Miles, 14 Dec 2026): the amount large with its
 *  token, its dollar value under it. */
function Headline({
  label,
  amount,
  symbol,
  usdValue,
  tone,
  tip,
}: {
  label: string;
  amount: number;
  symbol: string;
  usdValue: number | null;
  tone: "collateral" | "debt";
  tip: string;
}) {
  return (
    <div className="min-w-0" data-first-view-headline={tone}>
      <div className="text-sm text-rb-500">
        <Tipped tip={tip} label={label}>
          {label}
        </Tipped>
      </div>
      <div className="mt-1 flex items-center gap-2.5">
        <span className="text-3xl font-bold tabular-nums text-foreground/90 sm:text-4xl">
          {formatHeadlineAmount(amount, symbol)}
        </span>
        <TokenChipIcon symbol={symbol} size={28} filterable={false} />
      </div>
      {usdValue != null && (
        <div className="mt-1 text-sm font-semibold tabular-nums text-green-600 dark:text-green-400">
          ${usdValue.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </div>
      )}
    </div>
  );
}

function Figure({ label, value, tip }: { label: string; value: string; tip: string }) {
  return (
    <div className="min-w-0" data-first-view-figure={label}>
      <div className="text-xs text-rb-500">
        <Tipped tip={tip} label={label}>
          {label}
        </Tipped>
      </div>
      <div className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">{value}</div>
    </div>
  );
}

export interface TroveFirstViewProps {
  trove: TroveSummary;
  liveState?: TroveStateData;
  prices?: OraclePricesData;
  /** The price strip's assets: the branch's collateral and BOLD. */
  priceAssets: LatestPriceAsset[];
  /** Why an asset has no price, for the strip. */
  priceReason?: string;
  /** The position's share menu, at the heading row's right. */
  menu: ReactNode;
  /** Beside the Trove's ID, on hover: copy and save (`TroveIdTools`). */
  idTools: ReactNode;
  /** The menu again, floating at the window's foot on a touch screen once
   *  the heading's has scrolled away (`FloatingShare`). */
  floatMenu?: ReactNode;
  flowTimeline: FlowTimeline | null;
  /** The block the page is read at, where the read names one. */
  readBlock: number | null;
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
  menu,
  idTools,
  floatMenu,
  readBlock,
  map,
  mapHref,
}: TroveFirstViewProps) {
  const menuSlot = useRef<HTMLDivElement>(null);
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

  const shortId = `${trove.id.slice(0, 6)}…${trove.id.slice(-4)}`;
  const maxLtv = fmtMaxLtv(trove.collateralType);

  return (
    <PlainSectionsContext.Provider value={true}>
      <div className="space-y-12 pb-16" data-trove-first-view="">
        {/* The heading: chain, protocol, branch and Trove, the ID's tools
            beside it, and the share menu at the right. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-4" data-first-view-heading="">
          {/* The ID and its tools one hover row (`HOVER_ROW`). */}
          <div className={`${HOVER_ROW} flex min-w-0 flex-wrap items-center gap-x-3 gap-y-4`}>
            <h1 className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-light text-rb-400">
              <Tipped tip="This Trove is on Ethereum mainnet." label="Ethereum">
                <ChainGlyph id={MAINNET_CHAIN_ID} className="size-6" />
              </Tipped>
              <Tipped
                tip="Liquity V2 lends BOLD, its stablecoin, against ETH collateral. Each loan is a Trove with an interest rate its owner sets."
                label="Liquity V2"
                className="flex items-center gap-2"
              >
                <span className="flex items-center gap-2">
                  <ProtocolIcon id="liquity" className="size-6" />
                  Liquity V2
                </span>
              </Tipped>
              <span aria-hidden className="text-rb-600">
                ›
              </span>
              <Tipped
                tip={`${open ? "Open" : "Closed"}. Liquity V2 keeps each collateral in its own branch; this Trove is on the ${collSymbol} branch.`}
                label={`${collSymbol} branch`}
              >
                <span className="flex items-center gap-2">
                  <span className={`size-2.5 rounded-full ${open ? "bg-green-500" : "bg-rb-600"}`} aria-hidden />
                  {collSymbol}
                </span>
              </Tipped>
              <Tipped
                tip={`The Trove's ID, ${trove.id}. The Trove is an NFT: whoever holds it owns the Trove.`}
                label="Trove ID"
              >
                <span className="font-mono text-xl">{shortId}</span>
              </Tipped>
            </h1>
            {idTools}
          </div>
          <div ref={menuSlot} className="ml-auto flex shrink-0" data-first-view-menu="">
            {menu}
          </div>
          {floatMenu && <FloatingShare anchor={menuSlot}>{floatMenu}</FloatingShare>}
        </div>

        {/* The headline: the eyeball, collateral and debt large; under it the
            summary with the four figures at its right (Miles, 14 Dec 2026);
            then the card's foot row. */}
        <div className="space-y-10">
          <div
            className="grid grid-cols-2 gap-x-6 gap-y-8 sm:flex sm:flex-wrap sm:items-start sm:gap-x-16"
            data-first-view-headlines=""
          >
            <Eyeball
              collUsd={collUsd}
              debtUsd={debtUsd}
              maxLtv={mcr != null && mcr > 0 ? 1 / mcr : null}
              tip={`The collateral's value in blue and the debt in green, on one scale.${maxLtv ? ` The orange mark is the branch's Max LTV, ${maxLtv}: when the debt reaches it, the Trove can be liquidated.` : ""}`}
            />
            <Headline
              label="Collateral"
              amount={coll}
              symbol={collSymbol}
              usdValue={collUsd}
              tone="collateral"
              tip={`What the Trove holds now: ${coll.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${collSymbol}${price != null ? ` at ${usd(price)}` : ""}.`}
            />
            <Headline
              label="Debt"
              amount={debt}
              symbol={debtSymbol}
              usdValue={debtUsd}
              tone="debt"
              tip={`What the Trove owes now: ${debt.toLocaleString("en-US", { maximumFractionDigits: 0 })} ${debtSymbol}, interest included. Its dollar value is at ${debtSymbol}'s $1 face: Liquity V2 redeems ${debtSymbol} for $1 of collateral.`}
            />
          </div>
          <div className="grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            {/* The summary: templated prose to come. */}
            <p className="max-w-3xl text-[15px] leading-7 text-rb-500" data-first-view-summary="">
              {SUMMARY_PLACEHOLDER}
            </p>
            <div className="grid grid-cols-2 content-start gap-x-8 gap-y-6">
              <Figure
                label="LTV"
                value={ltv != null ? pct(ltv) : "—"}
                tip={`Loan to value: the debt as a share of the collateral's value. At ${maxLtv ?? "the branch's maximum"} the Trove can be liquidated.`}
              />
              <Figure
                label="Interest rate"
                value={open ? pct(rate) : "—"}
                tip="The yearly rate the owner set. When BOLD is redeemed, the Troves with the lowest rates pay first."
              />
              <Figure
                label="Liquidates on a drop of"
                value={drop != null ? pct(Math.max(0, drop), 0) : "—"}
                tip={
                  liqPrice != null && price != null
                    ? `How far the ${collSymbol} price can fall before the Trove can be liquidated: to ${usd(liqPrice)}, from ${usd(price)} now.`
                    : `How far the ${collSymbol} price can fall before the Trove can be liquidated.`
                }
              />
              <Figure
                label="Interest per year"
                value={yearly != null ? `${Math.round(yearly).toLocaleString("en-US")} ${debtSymbol}` : "—"}
                tip={`What the debt costs over a year at today's rate${fee > 0 ? ", the delegate's fee included" : ""}. It is added to the debt as it accrues.`}
              />
            </div>
          </div>
          {/* The card's foot row, on a raised lozenge (Miles, 14 Dec 2026): the
              read's block and the price strip at the left, the activity
              counters at the right. */}
          <div
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-full bg-raised px-4 py-1.5 text-xs text-rb-500"
            data-first-view-foot=""
          >
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {readBlock != null && (
                <Tipped tip="The block this page is read at." label="Block">
                  <span className="flex items-center gap-1.5 tabular-nums">
                    <Box className="size-3.5" aria-hidden />
                    {readBlock.toLocaleString("en-US")}
                  </span>
                </Tipped>
              )}
              <span className="flex items-center" data-position-strip="">
                <LatestPrices assets={priceAssets} reason={priceReason} bare subject="Trove" />
              </span>
            </span>
            <PositionCardMeta
              lastActivityAt={trove.activity.lastActivityAt}
              eventCount={trove.activity.transactionCount - trove.activity.redemptionCount}
              redemptionCount={trove.activity.redemptionCount}
              order="age-last"
            />
          </div>
        </div>

        {/* The map, with what is pressed on it at the right. */}
        {map ?? <FirstViewMapRow drawing={null} chosen={null} mapHref={mapHref} />}
      </div>
    </PlainSectionsContext.Provider>
  );
}

/** The first view's map row: the drawing at the left under its heading,
 *  the round button to the full map (or the expanded view) at its corner,
 *  and at the right the side panel, the Trove's activity (`chosen`) or how
 *  to press. */
export function FirstViewMapRow({
  drawing,
  chosen,
  mapHref,
  expand,
}: {
  drawing: ReactNode;
  chosen: ReactNode;
  mapHref: string | null;
  /** The round button opens the expanded view over the page in place of
   *  following `mapHref` (ui-jobs 1028); a modified click still follows it. */
  expand?: { ref: RefObject<HTMLAnchorElement | null>; onExpand: () => void };
}) {
  return (
    // The heading in the first row over the map; the panel beside the map
    // from its top (Miles, 14 Dec 2026), under it when stacked.
    <div className="grid grid-cols-1 gap-x-12 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">
        <div className="mb-3">
          <h2 className="text-xl font-light text-rb-400">
            <Tipped
              tip="A map of this Trove's activity: from the owner's wallet into Liquity V2 and back."
              label="Activity map"
            >
              Activity map
            </Tipped>
          </h2>
        </div>
      </div>
      <div className="min-w-0 lg:col-start-1 lg:row-start-2">
        <div className={`relative ${HOVER_ROW}`} data-first-view-map="">
          {drawing}
          {mapHref && (
            <Link
              ref={expand?.ref}
              href={mapHref}
              onClick={(e) => {
                if (!expand || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                expand.onExpand();
              }}
              aria-label="Open the full Liquity V2 map"
              title="Open the full map"
              data-hover-tool=""
              // Stacked, centred in its own row under the map (Miles, 14 Dec
              // 2026); beside the list, on the map's foot at its right.
              className="mx-auto mt-4 flex size-11 items-center justify-center rounded-full bg-black text-white ring-1 ring-rb-700 hover:bg-rb-900 focus-ring lg:absolute lg:-bottom-5 lg:right-4 lg:mt-0"
            >
              <Maximize className="size-5" aria-hidden />
            </Link>
          )}
        </div>
      </div>
      <div
        className="mt-8 flex flex-col lg:col-start-2 lg:row-start-2 lg:mt-0"
        data-first-view-map-panel=""
        aria-live="polite"
      >
        {chosen ? (
          <div className="flex-1" data-first-view-chosen="">
            {chosen}
          </div>
        ) : (
          // No map: the page holds no read of the Trove (`mapOne` unset).
          <p className="text-[15px] leading-7 text-rb-500">This Trove’s activity could not be read.</p>
        )}
      </div>
    </div>
  );
}
