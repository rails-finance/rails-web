"use client";

// The Maple position page's overview on the shared first view
// (components/shared/first-view/), built from the position card's slots
// (maple-position-card.tsx), so the card's figures come across with their
// receipts. A lender owes nothing: the headlines are the claim and what it has
// earned, a line per pool, since USDC and USDT are never added together.

import type { ReactNode } from "react";
import { FirstViewWithReceipts } from "@/components/shared/first-view/card-extras";
import { NOT_READ, firstViewFromCard, type FirstViewFigure } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { PositionCardHead } from "@/components/shared/position-card";
import { AssetAmount } from "@/components/shared/asset-amount";
import { Prov } from "@/components/shared/provenance";
import { mapleCardSlots, type MaplePositionView } from "@/components/protocol/maple/maple-position-card";
import { FigureSlot } from "@/components/shared/skeleton-card";
import { formatDate, formatDateRange, formatDuration } from "@/lib/date";
import { MAPLE_POOL_BY_KEY } from "@/lib/maple/asset-catalog";
import type { MaplePoolFlowSummary } from "@/lib/maple/economics";
import { interestEarnedLifetimeProv, peakDepositedProv } from "@/lib/maple/event-provenance";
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

/** `unread`: the pools whose claim now was not read. */
function EarnedLines({ rows, unread }: { rows: MaplePoolFlowSummary[]; unread: ReadonlySet<string> }) {
  return (
    <div className="flex flex-col gap-1">
      {rows.map((p) => (
        <div key={p.pool}>
          {unread.has(p.pool) ? (
            NOT_READ
          ) : (
            <Prov
              {...figureReceipt(
                interestEarnedLifetimeProv(p.assetSymbol, p),
                p.earned ?? 0,
                undefined,
                MAPLE_POOL_BY_KEY[p.pool]?.decimals,
              )}
            >
              <AssetAmount value={p.earned ?? 0} symbol={p.assetSymbol} address={MAPLE_POOL_BY_KEY[p.pool]?.asset} />
            </Prov>
          )}
        </div>
      ))}
    </div>
  );
}

function PeakDeposited({ lines }: { lines: MaplePositionView["peakPools"] }) {
  return (
    <>
      {lines.map((p) => (
        <div key={p.pool}>
          <Prov {...figureReceipt(peakDepositedProv(p.assetSymbol), p.peakDeposited, undefined, p.assetDecimals)}>
            <AssetAmount value={p.peakDeposited} symbol={p.assetSymbol} address={MAPLE_POOL_BY_KEY[p.pool]?.asset} />
          </Prov>
        </div>
      ))}
    </>
  );
}

type Life = { from: number; to: number | null };

/** The first day, and the time in the pool under it. */
function firstFigure(since: number, lives: Life[] | null, now: number | null): FirstViewFigure {
  const known = lives && lives.length > 0 ? lives : null;
  const running = known?.some((l) => l.to == null) ?? false;
  const held = known?.reduce((sum, l) => sum + (l.to ?? now ?? l.from) - l.from, 0) ?? 0;
  const time = formatDuration(0, held);
  const several = known != null && known.length > 1;
  return {
    label: W.first,
    tip: several ? (
      <>
        {W.firstTip} {W.firstStretches}{" "}
        {known.map((l) => (l.to == null ? `since ${formatDate(l.from)}` : formatDateRange(l.from, l.to))).join("; ")}.
      </>
    ) : (
      W.firstTip
    ),
    value: formatDate(since),
    under: !known ? (
      W.heldUnread
    ) : running && now == null ? (
      <FigureSlot ch={12} />
    ) : several ? (
      W.heldAcross(time, known.length)
    ) : (
      W.heldFor(time)
    ),
  };
}

export function MapleFirstView({
  v,
  flows,
  flowsRead,
  transfersUnread,
  since,
  lives,
  now,
  cancelledRequests,
  priceAssets,
  menu,
}: {
  v: MaplePositionView;
  /** Each pool's lifetime amounts; empty where the page does not hold the whole history. */
  flows: MaplePoolFlowSummary[];
  /** The page holds the whole history, in its rows or its opening balance. */
  flowsRead: boolean;
  /** A share transfer in a pool it holds came without its value. */
  transfersUnread: boolean;
  /** When the wallet first held shares, unix seconds, where known. */
  since: number | null;
  /** Each stretch it held some; null where the page does not hold the rows. */
  lives: Life[] | null;
  /** The page's clock; null until it mounts. */
  now: number | null;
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
  const unread = new Set(live.filter((p) => p.currentValue == null).map((p) => p.pool));
  const earned: PositionCardHead = {
    id: "earned",
    label: W.earned,
    labelTip: !missing || !flowsRead ? W.earnedTip : transfersUnread ? W.earnedUnreadTip : W.earnedUnrecordedTip,
    ...(missing
      ? { value: null, unavailable: flowsRead && !transfersUnread ? W.earnedUnrecorded : NOT_READ }
      : { value: <EarnedLines rows={rows} unread={unread} /> }),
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
  const deposited = open ? [] : v.peakPools.filter((p) => p.peakShares > 0 && p.peakDeposited > 0);
  const figures: FirstViewFigure[] = [
    ...slots.figures,
    ...(deposited.length > 0
      ? [{ label: W.peakDeposited, tip: W.peakDepositedTip, value: <PeakDeposited lines={deposited} /> }]
      : []),
    ...(since != null ? [firstFigure(since, lives, now)] : []),
  ];
  const earnedSaid = rows.filter((r) => r.earned != null && r.earned >= 0.01);
  const queued = live.filter((p) => p.escrowedShares > 0);
  const earnedWords =
    missing || earnedSaid.length === 0 ? "" : !open ? W.earnedClosed : since != null ? W.earnedSince : W.earnedOnly;
  const left = open ? null : (lives?.at(-1)?.to ?? null);
  const claimRead = live.every((p) => p.currentValue != null);
  const words = (open ? (claimRead ? W.summaryOpen : W.summaryUnread) : left != null ? W.summaryLeft : W.summaryClosed)
    .replace("{earned}", earnedWords)
    .replace("{queued}", queued.length > 0 ? W.queued : "");
  const values: Record<string, ReactNode> = {
    shares: plain(listWords(live.map((p) => said(p.shares + p.escrowedShares, p.symbol)))),
    claim: plain(listWords(live.map((p) => said(p.currentValue ?? 0, p.assetSymbol)))),
    earned: plain(listWords(earnedSaid.map((r) => said(r.earned ?? 0, r.assetSymbol)))),
    since: since != null ? formatDate(since) : null,
    left: left != null ? formatDate(left) : null,
    queued: plain(listWords(queued.map((p) => said(p.escrowedShares, p.symbol)))),
  };
  return (
    <FirstViewWithReceipts
      slots={{
        ...slots,
        figures,
        summary: fillNodes(
          words,
          Object.fromEntries(Object.entries(values).filter(([k]) => words.includes(`{${k}}`))),
          "the Maple overview's summary",
        ),
      }}
    />
  );
}
