"use client";

// The lines an f(x) position's page adds to its overview's note: what the pool
// moved with no transaction of the owner's (lib/fx/pool-moved.ts), the funding
// it charges now, and who holds the NFT since when.

import { figureReceipt } from "@/lib/shared/figure-receipt";
import { Fragment, type ReactNode } from "react";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import { formatDate } from "@/lib/date";
import { FX_FIRST_VIEW as W } from "@/lib/fx/first-view-words";
import type { FxPoolKey } from "@/lib/fx/asset-catalog";
import { fxFundingRateProv, fxFundingYearProv } from "@/lib/fx/event-provenance";
import type { currentHolder } from "@/lib/fx/holders";
import { fxPoolMovedProv, type FxPoolMoved } from "@/lib/fx/pool-moved";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { formatExact } from "@/lib/utils/format";

// check:prov reads this.
const PROV_EXEMPT =
  "note lines: they draw inside the overview's FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope their figures draw in";

const NAME = "the f(x) overview's note";
const LINE = "text-sm text-ink-body";
/** A line saying a read failed or did not settle. */
const MISSING_LINE = "text-sm text-rb-500";
/** Collateral and debt under these are the reads' rounding. */
const COLL_DUST = 1e-9;
const DEBT_DUST = 0.0005;

/** What the page knows of it: the figures, or why there are none. */
export type FxPoolMovedRead = { moved: FxPoolMoved } | "reading" | "failed" | "mismatch" | "unsettled";

const MISSING = {
  failed: W.poolMovedFailed,
  mismatch: W.poolMovedMismatch,
  unsettled: W.poolMovedUnsettled,
} as const;

export function FxPoolMovedLine({
  read,
  symbol,
  since,
}: {
  read: FxPoolMovedRead;
  /** The normalized unit (stETH, WBTC). */
  symbol: string;
  /** What the figures cover: the only loan, the last of several, or a history
   *  whose loans are not known. */
  since: "loan" | "last-loan" | "whole";
}) {
  if (read === "reading")
    return (
      <span className="block" data-fx-pool-moved="reading" data-first-view-pending="">
        <SkeletonBar width="70%" height={20} className="flex" />
      </span>
    );
  if (typeof read === "string")
    return (
      <p className={MISSING_LINE} data-fx-pool-moved={read}>
        {MISSING[read]}
      </p>
    );
  const { collateral, cleared, added } = read.moved;
  const info = (side: "collateral" | "cleared" | "added", sym: string) => fxPoolMovedProv(side, read.moved, sym);
  const figure = (n: number, sym: string, info: Provenance) => (
    <Prov {...figureReceipt(info, n)} symbol={sym}>
      {formatHeadlineAmount(n, sym)} {sym}
    </Prov>
  );
  const moves: ReactNode[] = [
    ...(collateral > COLL_DUST
      ? [fillNodes(W.poolTook, { taken: figure(collateral, symbol, info("collateral", symbol)) }, NAME)]
      : []),
    ...(cleared > DEBT_DUST
      ? [fillNodes(W.poolCleared, { cleared: figure(cleared, "fxUSD", info("cleared", "fxUSD")) }, NAME)]
      : []),
    ...(added > DEBT_DUST
      ? [fillNodes(W.poolAdded, { added: figure(added, "fxUSD", info("added", "fxUSD")) }, NAME)]
      : []),
  ];
  if (moves.length === 0) return null;
  const list = moves.map((m, i) => (
    <Fragment key={i}>
      {i === 0 ? "" : i === moves.length - 1 ? " and " : ", "}
      {m}
    </Fragment>
  ));
  const span = since === "last-loan" ? W.poolMovedReopened : since === "whole" ? W.poolMovedWhole : "";
  return (
    <p className={LINE} data-fx-pool-moved="read">
      {fillNodes(W.poolMoved, { moves: list, span }, NAME)}
    </p>
  );
}

/** What the pool charges the collateral a year; nothing while it charges none. */
export function FxFundingLine({
  rate,
  block,
  pool,
  colls,
  symbol,
}: {
  rate: number;
  /** The block the rate was read at. */
  block: number;
  pool: FxPoolKey;
  colls: number;
  symbol: string;
}) {
  if (!(rate > 0) || !(colls > 0)) return null;
  return (
    <p className={LINE} data-fx-funding="">
      {fillNodes(
        W.fundingNow,
        {
          rate: (
            <Prov info={fxFundingRateProv(pool, block)} value={`${formatExact(rate * 100)}%`}>
              {(rate * 100).toFixed(2).replace(/\.?0+$/, "")}%
            </Prov>
          ),
          amount: (
            <Prov
              {...figureReceipt(fxFundingYearProv(pool, block, { colls, rate, sym: symbol }), colls * rate)}
              symbol={symbol}
            >
              {formatHeadlineAmount(colls * rate, symbol)} {symbol}
            </Prov>
          ),
        },
        NAME,
      )}
    </p>
  );
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function FxHolderLine({ holder }: { holder: NonNullable<ReturnType<typeof currentHolder>> }) {
  return (
    <p className={LINE} data-fx-holder="">
      {fillNodes(
        holder.openedBy ? W.heldAndOpened : W.heldBy,
        {
          holder: short(holder.owner),
          since: formatDate(holder.since),
          ...(holder.openedBy ? { opener: short(holder.openedBy) } : {}),
        },
        NAME,
      )}
    </p>
  );
}
