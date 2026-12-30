"use client";

// A Stability Pool deposit's overview on the shared first view
// (components/shared/first-view/): what is in, what it earned, what waits to be
// claimed and since when. A deposit owes nothing, so the glance is its share of
// the pool; a closed one shows how it ended in the glance's place. Lifetime
// figures add what the pool has done since the last event, from its getters, to
// what the events recorded; without those getters they read "—".

import type { ReactNode } from "react";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { FirstViewWithReceipts, LAST_OPENING, NoAmount, endedOn } from "@/components/shared/first-view/card-extras";
import {
  NOT_READ,
  glanceSharePct,
  type FirstViewFigure,
  type FirstViewGlance,
  type FirstViewHeadline,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { RawFigure, tokenIcon } from "@/components/protocol/liquity/sp-parts";
import { formatDate } from "@/lib/date";
import { spCardTips } from "@/lib/liquity/sp-card-tips";
import { familyFirstViewWords } from "@/lib/liquity/family-first-view-words";
import { liquityFamilyTerms } from "@/lib/liquity/ltv";
import { troveWords } from "@/lib/liquity/event-templates";
import type { DepositLife } from "@/lib/liquity-v2/sp-life";
import { spPoolOf, type SpDeployment } from "@/lib/liquity-v2/sp-deployment";
import { spFirstViewWords } from "@/lib/liquity-v2/sp-first-view-words";
import { exactUnits, poolShare, units, type DepositLifetime, type DepositNow } from "@/lib/liquity-v2/sp-math";
import { withoutLaterEvent } from "@/lib/liquity-v2/receipt-notes";
import { spLifetimeNowProv, spLiveProv, spPoolShareProv, spSumProv } from "@/lib/liquity-v2/sp-provenance";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatCompact } from "@/lib/shared/format-compact";
import { positionName } from "@/lib/shared/position-name";
import type { LiquityV2DepositRow } from "@/lib/sources/api/liquity-v2-sp";

// check:prov reads this.
const PROV_EXEMPT = "drawn through FirstViewWithReceipts, which holds the receipts scope its figures draw in";

const ZERO = BigInt(0);

export interface SpDepositFirstViewProps {
  row: LiquityV2DepositRow<string>;
  dep: SpDeployment;
  lifetime: DepositLifetime;
  /** The pool's figures for the deposit at head; null where they were not read. */
  live: DepositNow | null;
  /** The same laid over the index: null too where the chain has seen an event the
   *  index has not, so the two would not add up. */
  now: DepositNow | null;
  /** The head read is under way. */
  pending: boolean;
  pool: { totalRaw: bigint; block: number } | null;
  /** When it was opened and emptied; null where the page holds too few events. */
  life: DepositLife | null;
  readBlock: number | null;
  readAt?: number | null;
  priceAssets: LatestPriceAsset[];
  priceReason?: string;
  menu: ReactNode;
  /** The branch's shutdown, in words with its receipts. */
  shutdown?: ReactNode;
}

export function spDepositFirstViewSlots(p: SpDepositFirstViewProps): FirstViewSlots {
  const { row, dep, lifetime: l, live, now, pending, life } = p;
  const c = row.collateral_type;
  const S = dep.stable.symbol;
  const w = spFirstViewWords(S, c, liquityFamilyTerms(dep.id).branch);
  const tips = spCardTips(c, S);
  const closed = row.status === "closed";
  // The chain has an event the index has not read: the totals are as of the last
  // one it has, and say so.
  const behind = !closed && live != null && now == null;
  const lastDate = formatDate(Number(row.last_timestamp));
  const asOf = behind ? { under: w.asOf.replace("{date}", lastDate) } : {};
  const icon = (stable: boolean, raw: bigint) =>
    tokenIcon(
      stable ? S : c,
      stable ? dep.stable.address : spPoolOf(dep, c).collateralAddr,
      raw,
      undefined,
      dep.chainId,
    );
  const fig = (raw: bigint, symbol: string, info: Provenance, echo = false) => (
    <Prov info={info} {...(echo ? { echo: true } : {})}>
      <RawFigure raw={raw} symbol={symbol} />
    </Prov>
  );
  /** A total of the events the index has read: its words say when the chain has a later one. */
  const summedProv = (what: Parameters<typeof spSumProv>[0]): Provenance => {
    const info = spSumProv(what, c, "detail", dep);
    return behind && info.words ? { ...info, words: withoutLaterEvent(info.words) } : info;
  };
  const sum = (what: Parameters<typeof spSumProv>[0], raw: bigint, symbol: string, echo = false) =>
    fig(raw, symbol, summedProv(what), echo);
  /** A lower figure: the amount and its ticker, or None. */
  const amount = (raw: bigint, symbol: string, info: Provenance): ReactNode =>
    raw === ZERO ? (
      <Prov info={info}>
        <NoAmount />
      </Prov>
    ) : (
      <>
        {fig(raw, symbol, info)} {symbol}
      </>
    );
  const summed = (what: Parameters<typeof spSumProv>[0], raw: bigint, symbol: string) =>
    amount(raw, symbol, summedProv(what));
  const unread = { value: NOT_READ, unavailable: true as const };
  const waits = { value: null, pending: true as const };

  // What the events recorded, with what the pool has done since on an open deposit.
  const totalOf = (
    what: "burned" | "yieldGain" | "collGain",
  ): { raw: bigint; symbol: string; info: Provenance } | null => {
    const recorded = l[what];
    const symbol = what === "collGain" ? c : S;
    if (closed || behind) return { raw: recorded, symbol, info: summedProv(what) };
    if (!now) return null;
    const since = { burned: now.pendingLoss, yieldGain: now.pendingYield, collGain: now.collSinceTouch }[what];
    return {
      raw: recorded + since,
      symbol,
      info: spLifetimeNowProv(what, c, exactUnits(recorded), exactUnits(since), dep),
    };
  };
  /** The same figure, said in the summary. */
  const total = (what: Parameters<typeof totalOf>[0]): ReactNode | null => {
    const t = totalOf(what);
    return t && fig(t.raw, t.symbol, t.info, true);
  };
  const lifeFigure = (label: string, tip: string, what: Parameters<typeof totalOf>[0]): FirstViewFigure => {
    const t = totalOf(what);
    return {
      label,
      tip,
      ...(t ? { value: amount(t.raw, t.symbol, t.info), ...asOf } : pending ? waits : unread),
    };
  };
  const collEarned = lifeFigure(w.collEarned, w.collEarnedTip, "collGain");
  const burned = lifeFigure(w.burned, w.burnedTip, "burned");

  const kept: FirstViewFigure[] =
    l.kept > ZERO ? [{ label: w.yieldKept, tip: tips.yieldKept, value: summed("kept", l.kept, S), ...asOf }] : [];

  const headlines: FirstViewHeadline[] = closed
    ? [
        {
          hook: "deposited",
          label: w.deposited,
          tip: w.depositedTip,
          value: sum("deposited", l.deposited, S),
          assets: icon(true, l.deposited),
          muted: true,
        },
        {
          hook: "yield-earned",
          label: w.yieldEarned,
          tip: w.yieldEarnedTip,
          value: sum("yieldGain", l.yieldGain, S),
          assets: icon(true, l.yieldGain),
          muted: true,
        },
      ]
    : [
        {
          hook: "deposit-now",
          label: w.now,
          tip: w.nowTip,
          ...(live
            ? {
                value: fig(live.now, S, spLiveProv("compounded", c, undefined, dep)),
                assets: icon(true, live.now),
              }
            : pending
              ? waits
              : unread),
        },
        {
          hook: "to-claim",
          label: w.toClaim,
          tip: tips.pendingColl,
          ...(live
            ? {
                value: fig(live.pendingColl, c, spLiveProv("pendingColl", c, undefined, dep)),
                assets: icon(false, live.pendingColl),
              }
            : pending
              ? waits
              : unread),
        },
      ];

  const figures: FirstViewFigure[] = closed
    ? [
        { label: w.withdrawn, tip: w.withdrawnTip, value: summed("withdrawn", l.withdrawn, S) },
        ...kept,
        collEarned,
        burned,
      ]
    : [
        {
          label: w.yieldToClaim,
          tip: tips.pendingYield,
          ...(live
            ? { value: amount(live.pendingYield, S, spLiveProv("yieldGain", c, undefined, dep)) }
            : pending
              ? waits
              : unread),
        },
        lifeFigure(w.yieldEarned, w.yieldEarnedOpenTip, "yieldGain"),
        ...kept,
        ...(live && live.stash > ZERO
          ? [
              {
                label: w.stashed,
                tip: w.stashedTip,
                value: amount(live.stash, c, spLiveProv("stash", c, undefined, dep)),
              },
              {
                label: w.sinceEvent,
                tip: w.sinceEventTip,
                value: amount(live.collSinceTouch, c, spLiveProv("collGain", c, undefined, dep)),
              },
            ]
          : []),
        collEarned,
        burned,
      ];

  return {
    hook: "sp-deposit-first-view",
    noun: "Deposit",
    heading: {
      protocol: {
        icon: dep.id === "liquity-v2" ? "liquity" : dep.id,
        text: dep.name,
        label: dep.name,
        tip: spProtocolTip(dep),
      },
      market: { text: c, label: w.marketLabel, tip: w.marketTip },
      // A deposit is its depositor's address, which the heading names.
      id: null,
      name: positionName({ market: c, noun: "Deposit", id: row.depositor, term: w.pool }),
      status: closed ? { word: w.statusClosed, tone: "muted" } : null,
      menu: p.menu,
    },
    glance: closed ? null : spPoolGlance(p, w),
    outcome: closed
      ? {
          label: w.outcome,
          word: w.statusClosed,
          date: life?.to != null ? formatDate(life.to) : null,
          tone: "muted",
        }
      : null,
    headlines,
    ...((closed && l.stash > ZERO) || p.shutdown
      ? {
          notice: (
            <>
              {closed && l.stash > ZERO && (
                <p>{fillNodes(w.stash, { stash: sum("stash", l.stash, c) }, "the deposit's unclaimed collateral")}</p>
              )}
              {p.shutdown}
            </>
          ),
        }
      : {}),
    summary: summaryOf(),
    figures,
    foot: {
      readBlock: p.readBlock,
      readAt: p.readAt,
      prices: { assets: p.priceAssets, reason: p.priceReason, subject: "deposit" },
      counters: {
        lastActivityAt: Number(row.last_timestamp),
        eventCount: Number(row.tx_count),
        liquidationCount: null,
        order: "age-last",
      },
    },
    map: null,
  };

  function summaryOf(): ReactNode {
    const n = (text: string, nodes: Record<string, ReactNode>) => fillNodes(text, nodes, "the deposit's summary");
    const gone = total("burned");
    const none = (closed ? l.burned : l.burned + (now?.pendingLoss ?? ZERO)) === ZERO;
    const said: ReactNode[] = [];
    if (closed && life?.to != null)
      said.push(
        n(w.openedClosed, {
          opened: formatDate(life.from),
          closed: endedOn(
            formatDate(life.to),
            life,
            life.again ? w.openForAgainTip : w.openForTip,
            life.again && LAST_OPENING,
          ),
        }),
      );
    else if (closed && !life && !pending) said.push(w.openedUnread);
    else if (!closed && life) said.push(n(w.opened, { opened: formatDate(life.from) }));
    if (behind) said.push(w.indexBehind.replace("{date}", lastDate));
    if (gone == null) {
      if (!pending) said.push(w.liquidationsUnread);
    } else if (none) said.push(closed ? w.notLiquidatedClosed : w.notLiquidated);
    else said.push(n(w.liquidated, { burned: gone, gained: total("collGain") }));
    const earned = total("yieldGain");
    if (earned != null) said.push(n(closed ? w.earnedClosed : w.earned, { earned }));
    return said.map((x, i) => (
      <span key={i}>
        {i > 0 && " "}
        {x}
      </span>
    ));
  }
}

/** The deposit against the whole pool, both at one block. */
function spPoolGlance(p: SpDepositFirstViewProps, w: ReturnType<typeof spFirstViewWords>): FirstViewGlance {
  const { live, pool, dep, row } = p;
  const share = live && pool ? poolShare(live.now, pool.totalRaw) : null;
  if (!live || !pool || share == null)
    return {
      label: w.glance,
      tip: w.glanceTipUnread,
      share: null,
      mark: null,
      ...(p.pending ? { pending: true } : { unavailable: NOT_READ }),
    };
  const S = dep.stable.symbol;
  const info = spPoolShareProv(row.collateral_type, exactUnits(live.now), exactUnits(pool.totalRaw), pool.block, dep);
  const part = glanceSharePct(share);
  const total = `${formatCompact(units(pool.totalRaw))} ${S}`;
  return {
    label: w.glance,
    tip: w.glanceTip(part, total),
    tipFigures: [
      {
        label: w.glance,
        value: part,
        info,
      },
    ],
    share: Math.min(1, share),
    figure: { value: glanceSharePct(share), info },
    mark: null,
  };
}

/** What the deployment is, as its Troves' overview says it. */
const spProtocolTip = (dep: SpDeployment): string =>
  dep.id === "liquity-v2"
    ? troveWords("first_view_tip_protocol")
    : familyFirstViewWords({
        protocol: dep.name,
        debtSymbol: dep.stable.symbol,
        branch: liquityFamilyTerms(dep.id).branch,
        ratio: { ltv: true },
      }).protocolTip;

export function SpDepositFirstView(props: SpDepositFirstViewProps) {
  return <FirstViewWithReceipts slots={spDepositFirstViewSlots(props)} />;
}
