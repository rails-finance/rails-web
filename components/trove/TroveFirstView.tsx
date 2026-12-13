"use client";

// The Trove page's first view (ui-jobs 1028): the position card's elements,
// each reduced to a simpler view for a reader new to Liquity V2, on the page
// background with no raised card. Top to bottom: the heading (chain,
// protocol, branch, Trove), the headline (lifetime-flows bars, four figures,
// the price feed), a short summary, the Trove's map with a side panel, and
// the latest events. Every value and heading explains itself in a tip. The
// full page (`?view=detail`) keeps the deeper parts until the layout settles.

import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { ArrowDown, ArrowLeftRight, Box, Clock3, Maximize } from "lucide-react";
import type { TroveSummary } from "@/types/api/trove";
import type { TroveStateData } from "@/types/api/troveState";
import type { OraclePricesData } from "@/types/api/oracle";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { buildFlowModel, shownNow, stateAt } from "@/lib/shared/flows-timeline";
import { formatCompactUsd } from "@/lib/shared/format-compact";
import { liquityV2Mcr, fmtMaxLtv } from "@/lib/liquity/ltv";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { RevealTip } from "@/components/shared/reveal-tip";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { ChainGlyph } from "@/components/icons/chain-glyphs";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { PlainSectionsContext } from "@/components/shared/position-card-edge";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "the Trove page's first view, a layout sketch in a design round (ui-jobs 1028): its figures take their receipts once the layout settles";

/** The latest events the view lists; market notes may join them later. */
export const FIRST_VIEW_EVENTS = 5;

const SUMMARY_PLACEHOLDER =
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.";

const usd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 0 : 2 })}`;
const pct = (v: number, d = 1) => `${v.toFixed(d)}%`;

function ago(at: number, now: number): string {
  const s = Math.max(0, Math.floor(now - at));
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))} mins`;
  if (s < 86_400) return `${Math.floor(s / 3600)} hrs`;
  return `${Math.floor(s / 86_400)} days`;
}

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

function FlowBar({
  value,
  max,
  tone,
  symbol,
  label,
  tip,
}: {
  value: number | null;
  max: number;
  tone: "collateral" | "debt";
  symbol: string;
  label: string;
  tip: string;
}) {
  const share = value != null && max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div data-first-view-bar={tone}>
      <div className="flex items-center gap-2">
        <Tipped tip={tip} label={label} className="text-lg font-semibold tabular-nums text-foreground">
          {value != null && Number.isFinite(value) ? formatCompactUsd(value) : "—"}
        </Tipped>
        <TokenChipIcon symbol={symbol} size={16} filterable={false} />
        <span className="text-sm text-rb-500">{label}</span>
      </div>
      <div className="mt-2 h-7 w-full rounded-sm bg-rb-800/60">
        <div
          className={`h-full rounded-sm ${tone === "collateral" ? "bg-blue-500" : "bg-green-400"}`}
          style={{ width: `${share * 100}%` }}
        />
      </div>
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
  /** The price feed: the branch's collateral and BOLD (the top row's assets). */
  priceAssets: LatestPriceAsset[];
  flowTimeline: FlowTimeline | null;
  /** The Trove's whole event count where the page holds fewer. */
  totalEvents: number | null;
  /** The block the page is read at, where the read names one. */
  readBlock: number | null;
  now: number;
  /** The map slot: the Trove's map, or its stand-in. */
  map: ReactNode;
  /** The full map's address. */
  mapHref: string | null;
  /** The full page's address (`?view=detail`). */
  detailHref: string;
  /** The latest events as a still timeline, under the given heading. */
  activity: (heading: ReactNode) => ReactNode;
}

export function TroveFirstView({
  trove,
  liveState,
  prices,
  priceAssets,
  flowTimeline,
  totalEvents,
  readBlock,
  now,
  map,
  mapHref,
  detailHref,
  activity,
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
  const ltv = collUsd && collUsd > 0 && debt > 0 ? (debt / collUsd) * 100 : null;
  const mcr = liquityV2Mcr(trove.collateralType);
  const liqPrice = mcr != null && coll > 0 && debt > 0 ? (debt * mcr) / coll : null;
  const drop = liqPrice != null && price != null && price > 0 ? (1 - liqPrice / price) * 100 : null;
  const fee = trove.batch.isMember ? (trove.batch.managementFee ?? 0) : 0;
  const yearly = debt > 0 ? (debt * (rate + fee)) / 100 : null;

  // The bars: what is held and owed now against the most that came in on
  // either side over the Trove's life (the lifetime-flows panel's axis).
  const bars = useMemo(() => {
    const model = flowTimeline ? buildFlowModel(flowTimeline) : null;
    if (!model) return null;
    const s = stateAt(model, model.liveStop);
    return { coll: shownNow(s.collateral), debt: shownNow(s.debt), max: model.axis.max };
  }, [flowTimeline]);

  const shortId = `${trove.id.slice(0, 6)}…${trove.id.slice(-4)}`;
  const total = totalEvents ?? trove.activity.transactionCount;
  const maxLtv = fmtMaxLtv(trove.collateralType);

  return (
    <PlainSectionsContext.Provider value={true}>
      <div className="space-y-12 pb-16" data-trove-first-view="">
        {/* The heading: chain, protocol, branch and Trove; the read's block at the right. */}
        <div className="flex flex-wrap items-center justify-between gap-4" data-first-view-heading="">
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
          {readBlock != null && (
            <Tipped tip="The block this page is read at." label="Block">
              <span className="flex items-center gap-2 text-xl font-light tabular-nums text-rb-400">
                <Box className="size-5" aria-hidden />
                {readBlock.toLocaleString("en-US")}
              </span>
            </Tipped>
          )}
        </div>

        {/* The headline: the bars, the four figures, the price feed. */}
        <div className="grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_auto]">
          <div className="space-y-5">
            <FlowBar
              value={bars?.coll ?? collUsd}
              max={bars?.max ?? 0}
              tone="collateral"
              symbol={collSymbol}
              label="Collateral"
              tip={`What the Trove holds now: ${coll.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${collSymbol}${price != null ? ` at ${usd(price)}` : ""}. The bar's whole length is the most that came into the Trove on either side over its life.`}
            />
            <FlowBar
              value={bars?.debt ?? debt}
              max={bars?.max ?? 0}
              tone="debt"
              symbol={debtSymbol}
              label="Debt"
              tip={`What the Trove owes now: ${debt.toLocaleString("en-US", { maximumFractionDigits: 0 })} ${debtSymbol}, interest included. The bar's whole length is the most that came into the Trove on either side over its life.`}
            />
          </div>
          <div className="grid grid-cols-2 content-start gap-x-8 gap-y-6">
            <Figure
              label="LTV"
              value={ltv != null ? pct(ltv) : "—"}
              tip={`Loan to value: the debt as a share of the collateral's value. At ${maxLtv ?? "the branch's maximum"} the Trove can be liquidated.`}
            />
            <Figure
              label="Interest rate"
              value={pct(rate)}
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
          <div className="min-w-[7rem]" data-first-view-prices="">
            <div className="text-xs text-rb-500">
              <Tipped
                tip="The prices the page values the Trove at: the collateral at Liquity V2's own oracle, BOLD at its Curve pool."
                label="Price feed"
              >
                Price feed
              </Tipped>
            </div>
            <ul className="mt-2 space-y-2">
              {priceAssets.map((a) => (
                <li
                  key={a.symbol}
                  className="flex items-center gap-2 text-sm font-semibold tabular-nums text-green-400"
                >
                  <TokenChipIcon symbol={a.symbol} size={16} filterable={false} />
                  {a.price != null ? usd(a.price) : <span className="font-normal text-rb-500">—</span>}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* The summary: templated prose to come. */}
        <p className="max-w-3xl text-[15px] leading-7 text-rb-500" data-first-view-summary="">
          {SUMMARY_PLACEHOLDER}
        </p>

        {/* The map, with what is pressed on it at the right. */}
        <div className="grid grid-cols-1 gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="relative min-w-0" data-first-view-map="">
            {map}
            {mapHref && (
              <Link
                href={mapHref}
                aria-label="Open the full Liquity V2 map"
                title="Open the full map"
                className="absolute -bottom-5 right-4 flex size-11 items-center justify-center rounded-full bg-black text-white ring-1 ring-rb-700 hover:bg-rb-900 focus-ring"
              >
                <Maximize className="size-5" aria-hidden />
              </Link>
            )}
          </div>
          <div data-first-view-map-panel="">
            <h2 className="text-xl font-light text-rb-400">
              <Tipped
                tip="A map of where this Trove's money moved: from the owner's wallet into Liquity V2 and back."
                label="Position map"
              >
                Position map
              </Tipped>
            </h2>
            <p className="mt-3 text-[15px] leading-7 text-rb-500">
              Press a line on the map, and a summary of its activity shows here.
            </p>
          </div>
        </div>

        {/* The latest events. */}
        <section data-first-view-activity="">
          {activity(
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-light text-rb-400">
                <Tipped
                  tip={`The Trove's latest ${FIRST_VIEW_EVENTS} events, newest first. Press one to read what it did.`}
                  label="Trove activity"
                >
                  Trove activity
                </Tipped>
              </h2>
              <span className="flex items-center gap-3 text-sm tabular-nums text-rb-500">
                <Tipped
                  tip={`The Trove's ${total.toLocaleString("en-US")} transactions over its life.`}
                  label="Transactions"
                >
                  <span className="flex items-center gap-1">
                    <ArrowLeftRight className="size-3.5" aria-hidden />
                    {total.toLocaleString("en-US")}
                  </span>
                </Tipped>
                <Tipped tip="The time since the Trove's last transaction." label="Last transaction">
                  <span className="flex items-center gap-1">
                    <Clock3 className="size-3.5" aria-hidden />
                    {ago(trove.activity.lastActivityAt, now)}
                  </span>
                </Tipped>
              </span>
            </div>,
          )}
          {total > FIRST_VIEW_EVENTS && (
            <div className="mt-4 flex justify-center">
              <Link
                href={detailHref}
                aria-label={`Show all ${total.toLocaleString("en-US")} events`}
                title="Show every event"
                className="flex size-11 items-center justify-center rounded-full bg-black text-white ring-1 ring-rb-700 hover:bg-rb-900 focus-ring"
              >
                <ArrowDown className="size-5" aria-hidden />
              </Link>
            </div>
          )}
        </section>
      </div>
    </PlainSectionsContext.Provider>
  );
}
