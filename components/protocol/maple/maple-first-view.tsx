"use client";

// The Maple position page's overview on the shared first view
// (components/shared/first-view/), built from the position card's slots
// (maple-position-card.tsx), so the card's figures come across with their
// receipts. A lender owes nothing: the headlines are the claim and what it has
// earned, a line per pool, since USDC and USDT are never added together.

import type { ReactNode } from "react";
import { FirstViewWithReceipts } from "@/components/shared/first-view/card-extras";
import { NOT_READ, firstViewFromCard } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { PositionCardHead } from "@/components/shared/position-card";
import { AssetAmount } from "@/components/shared/asset-amount";
import { Prov } from "@/components/shared/provenance";
import { mapleCardSlots, type MaplePositionView } from "@/components/protocol/maple/maple-position-card";
import { formatDate } from "@/lib/date";
import { MAPLE_POOL_BY_KEY } from "@/lib/maple/asset-catalog";
import type { MaplePoolFlowSummary } from "@/lib/maple/economics";
import { interestEarnedLifetimeProv } from "@/lib/maple/event-provenance";
import { MAPLE_FIRST_VIEW as W } from "@/lib/maple/first-view-words";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { figureReceipt } from "@/lib/shared/figure-receipt";
import { listWords } from "@/lib/shared/flows-sum";
import { formatCompact } from "@/lib/shared/format-compact";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { POSITION_NOUN } from "@/lib/shared/protocols";

// check:prov reads this.
const PROV_EXEMPT = "drawn through FirstViewWithReceipts, which holds the receipts scope its figures draw in";

/** An amount the headlines state with its receipt, said in the summary. */
const plain = (words: string): ReactNode => <span data-prov-exempt="">{words}</span>;
const said = (n: number, symbol: string) => `${formatCompact(n)} ${symbol}`;

function EarnedLines({ rows }: { rows: MaplePoolFlowSummary[] }) {
  return (
    <div className="flex flex-col gap-1">
      {rows.map((p) => (
        <div key={p.pool}>
          {p.earned == null ? (
            "—"
          ) : (
            <Prov
              {...figureReceipt(
                interestEarnedLifetimeProv(p.assetSymbol),
                p.earned,
                undefined,
                MAPLE_POOL_BY_KEY[p.pool]?.decimals,
              )}
            >
              <AssetAmount value={p.earned} symbol={p.assetSymbol} address={MAPLE_POOL_BY_KEY[p.pool]?.asset} />
            </Prov>
          )}
        </div>
      ))}
    </div>
  );
}

export function MapleFirstView({
  v,
  flows,
  since,
  cancelledRequests,
  priceAssets,
  menu,
}: {
  v: MaplePositionView;
  /** Each pool's lifetime amounts; empty where the page does not hold the whole history. */
  flows: MaplePoolFlowSummary[];
  /** When the wallet first held shares, unix seconds, where known. */
  since: number | null;
  cancelledRequests?: number;
  priceAssets: LatestPriceAsset[];
  /** The position's ⋯ menu (`DetailMenu` with `pill`). */
  menu: ReactNode;
}) {
  const card = mapleCardSlots({ v, surface: "detail", cancelledRequests, exports: undefined });
  if (card.surface !== "detail") return null;
  const open = v.status === "open";
  const live = v.pools.filter((p) => p.shares + p.escrowedShares > 0);
  // The pools the claim lists, in its order, then those the wallet has left.
  const order = [...live.map((p) => p.pool), ...flows.map((f) => f.pool)];
  const rows = [...flows].sort((a, b) => order.indexOf(a.pool) - order.indexOf(b.pool));
  const missing = live.some((p) => !flows.some((f) => f.pool === p.pool)) || rows.length === 0;
  const earned: PositionCardHead = {
    id: "earned",
    label: W.earned,
    labelTip: W.earnedTip,
    ...(missing ? { value: null, unavailable: W.earnedUnread } : { value: <EarnedLines rows={rows} /> }),
  };
  const pools = (live.length > 0 ? live.map((p) => p.pool) : v.peakPools.map((p) => p.pool)).flatMap(
    (k) => MAPLE_POOL_BY_KEY[k] ?? [],
  );
  const one = pools.length === 1 ? pools[0] : null;
  const slots = firstViewFromCard(
    { ...card, heads: [...card.heads, earned] },
    {
      hook: "maple-first-view",
      noun: POSITION_NOUN.maple,
      heading: {
        protocol: { icon: "maple", text: "Maple", label: "Maple", tip: W.protocolTip },
        market:
          pools.length === 0
            ? null
            : one
              ? { text: one.symbol, label: `${one.symbol} pool`, tip: W.marketTip(one.symbol, one.assetSymbol) }
              : { text: pools.map((p) => p.symbol).join(" + "), label: W.marketsLabel, tip: W.marketsTip },
        // A position is its lender's address, which the heading above names.
        id: null,
        menu,
      },
      glance: null,
      ...(open
        ? {}
        : {
            outcome: {
              label: W.outcome,
              word: W.statusClosed,
              date: v.lastActivityAt ? formatDate(v.lastActivityAt) : null,
              tone: "muted" as const,
            },
          }),
      headlines: open ? ["pool-claim", "earned"] : ["peak-shares", "earned"],
      figures: [...live.map((p) => `shares-${p.pool}`), "queued", "requests"],
      foot: {
        readBlock: Object.values(v.poolState ?? {})[0]?.blockNumber ?? null,
        prices: { assets: priceAssets, reason: ORACLE_USD_REASON.maple, subject: POSITION_NOUN.maple },
      },
      map: null,
    },
  );
  const earnedSaid = rows.filter((r) => r.earned != null && r.earned >= 0.01);
  const queued = live.filter((p) => p.escrowedShares > 0);
  const earnedWords =
    missing || earnedSaid.length === 0 ? "" : !open ? W.earnedClosed : since != null ? W.earnedSince : W.earnedOnly;
  const words = (open ? W.summaryOpen : W.summaryClosed)
    .replace("{earned}", earnedWords)
    .replace("{queued}", queued.length > 0 ? W.queued : "");
  const values: Record<string, ReactNode> = {
    shares: plain(listWords(live.map((p) => said(p.shares + p.escrowedShares, p.symbol)))),
    claim: live.some((p) => p.currentValue == null)
      ? NOT_READ
      : plain(listWords(live.map((p) => said(p.currentValue ?? 0, p.assetSymbol)))),
    earned: plain(listWords(earnedSaid.map((r) => said(r.earned ?? 0, r.assetSymbol)))),
    since: since != null ? formatDate(since) : null,
    queued: plain(listWords(queued.map((p) => said(p.escrowedShares, p.symbol)))),
  };
  return (
    <FirstViewWithReceipts
      slots={{
        ...slots,
        summary: fillNodes(
          words,
          Object.fromEntries(Object.entries(values).filter(([k]) => words.includes(`{${k}}`))),
          "the Maple overview's summary",
        ),
      }}
    />
  );
}
