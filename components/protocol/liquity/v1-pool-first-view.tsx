"use client";

// The overview of a Liquity V1 Stability Pool deposit and of an LQTY stake on the
// shared first view (components/shared/first-view/): what is in, what it earned,
// what waits to be claimed and since when. Neither owes anything, so the glance is
// its share of the whole pool; a closed one shows how it ended in its place.
// Lifetime figures add what the contract has done since the last event, from its
// getters, to what the events recorded; without those getters they read "—", and
// where the index is behind the chain they are the events' alone, with their date.

import type { ReactNode } from "react";
import { FirstViewWithReceipts, LAST_OPENING, NoAmount, endedOn } from "@/components/shared/first-view/card-extras";
import {
  NOT_READ,
  glanceSharePct,
  type FirstViewFigure,
  type FirstViewGlance,
  type FirstViewHeadline,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { LinkedAddress } from "@/components/shared/linked-address";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { RawFigure, tokenIcon, type V1SpToken } from "@/components/protocol/liquity/v1-sp-parts";
import { formatDate } from "@/lib/date";
import { familyFirstViewWords } from "@/lib/liquity/family-first-view-words";
import type { DepositLife } from "@/lib/liquity-v2/sp-life";
import { DEPOSIT_WORDS, STAKE_WORDS } from "@/lib/liquity-v1/pool-first-view-words";
import { withoutLaterEvent } from "@/lib/liquity-v1/receipt-notes";
import {
  exactUnits,
  isTagged,
  poolShare,
  units,
  type DepositLifetime,
  type DepositNow,
} from "@/lib/liquity-v1/sp-math";
import { spLifetimeNowProv, spLiveProv, spPoolShareProv, spSumProv } from "@/lib/liquity-v1/sp-provenance";
import type { StakeLifetime, StakeNow } from "@/lib/liquity-v1/staking-math";
import { stLifetimeNowProv, stLiveProv, stShareProv, stSumProv } from "@/lib/liquity-v1/staking-provenance";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatCompact } from "@/lib/shared/format-compact";
import { positionName } from "@/lib/shared/position-name";
import type { LiquityV1DepositRow } from "@/lib/sources/api/liquity-v1-sp";
import type { LiquityV1StakeRow } from "@/lib/sources/api/liquity-v1-staking";

// check:prov reads this.
const PROV_EXEMPT = "drawn through FirstViewWithReceipts, which holds the receipts scope its figures draw in";

const ZERO = BigInt(0);
const PROTOCOL_TIP = familyFirstViewWords({
  protocol: "Liquity V1",
  debtSymbol: "LUSD",
  branch: null,
  ratio: { ltv: false, ratioText: "collateral ratio", limitText: "Minimum Collateral Ratio (MCR)" },
  interestFree: true,
}).protocolTip;

export interface PoolOverviewProps {
  /** The head read is under way. */
  pending: boolean;
  /** All the pool holds, at the block of the head read. */
  pool: { totalRaw: bigint; block: number } | null;
  /** When it was opened and emptied; null where the page holds too few events. */
  life: DepositLife | null;
  readBlock: number | null;
  readAt?: number | null;
  priceAssets: LatestPriceAsset[];
  menu: ReactNode;
}

const figure = (raw: bigint, symbol: V1SpToken, info: Provenance, echo = false) => (
  <Prov info={info} {...(echo ? { echo: true } : {})}>
    <RawFigure raw={raw} symbol={symbol} />
  </Prov>
);
const said = (text: string, nodes: Record<string, ReactNode>) => fillNodes(text, nodes, "the overview's summary");

/** A figure that waits on the head read, or was not read. */
const missing = (pending: boolean) =>
  pending ? { value: null, pending: true as const } : { value: NOT_READ, unavailable: true as const };

function headline(
  hook: string,
  words: { label: string; tip: string },
  amount: { raw: bigint; symbol: V1SpToken; info: Provenance } | null,
  o: { pending?: boolean; muted?: true } = {},
): FirstViewHeadline {
  return {
    hook,
    ...words,
    ...(amount
      ? { value: figure(amount.raw, amount.symbol, amount.info), assets: tokenIcon(amount.symbol, amount.raw) }
      : missing(o.pending ?? false)),
    ...(o.muted ? { muted: true } : {}),
  };
}

function figureOf(
  words: { label: string; tip: string },
  amount: { raw: bigint; symbol: V1SpToken; info: Provenance } | null,
  pending: boolean,
  extra: Pick<FirstViewFigure, "under"> = {},
): FirstViewFigure {
  return {
    ...words,
    ...extra,
    ...(amount
      ? {
          value:
            amount.raw === ZERO ? (
              <Prov info={amount.info}>
                <NoAmount />
              </Prov>
            ) : (
              <>
                {figure(amount.raw, amount.symbol, amount.info)} {amount.symbol}
              </>
            ),
        }
      : missing(pending)),
  };
}

function glanceOf(
  held: bigint | null,
  p: PoolOverviewProps,
  symbol: V1SpToken,
  w: { glance: string; glanceTip: (part: string, total: string) => string; glanceTipUnread: string },
  prov: typeof spPoolShareProv,
): FirstViewGlance {
  const share = held != null && p.pool ? poolShare(held, p.pool.totalRaw) : null;
  if (held == null || !p.pool || share == null)
    return {
      label: w.glance,
      tip: w.glanceTipUnread,
      share: null,
      mark: null,
      ...(p.pending ? { pending: true } : { unavailable: NOT_READ }),
    };
  const info = prov(exactUnits(held), exactUnits(p.pool.totalRaw), p.pool.block);
  const part = glanceSharePct(share);
  return {
    label: w.glance,
    tip: w.glanceTip(part, `${formatCompact(units(p.pool.totalRaw))} ${symbol}`),
    tipFigures: [{ label: w.glance, value: part, info }],
    share: Math.min(1, share),
    figure: { value: glanceSharePct(share), info },
    mark: null,
  };
}

/** The parts the two pages share, around their figures. */
function slotsOf(
  p: PoolOverviewProps,
  row: { status: "open" | "closed"; last_timestamp: string; tx_count: number },
  at: {
    hook: string;
    noun: string;
    subject: string;
    id: string;
    words: { market: string; marketTip: string; outcome: string; statusClosed: string };
  },
  own: Pick<FirstViewSlots, "glance" | "headlines" | "figures"> & { summary: ReactNode[] },
): FirstViewSlots {
  const { words: w } = at;
  const closed = row.status === "closed";
  return {
    hook: at.hook,
    noun: at.noun,
    heading: {
      protocol: { icon: "liquity-v1", text: "Liquity V1", label: "Liquity V1", tip: PROTOCOL_TIP },
      market: { text: w.market, label: w.market, tip: w.marketTip },
      // The position is its holder's address, which the heading names.
      id: null,
      name: positionName({ market: w.market, noun: at.noun, id: at.id }),
      status: closed ? { word: w.statusClosed, tone: "muted" } : null,
      menu: p.menu,
    },
    glance: closed ? null : own.glance,
    outcome: closed
      ? {
          label: w.outcome,
          word: w.statusClosed,
          date: p.life?.to != null ? formatDate(p.life.to) : null,
          tone: "muted",
        }
      : null,
    headlines: own.headlines,
    summary: own.summary.map((x, i) => (
      <span key={i}>
        {i > 0 && " "}
        {x}
      </span>
    )),
    figures: own.figures,
    foot: {
      readBlock: p.readBlock,
      readAt: p.readAt,
      prices: { assets: p.priceAssets, pending: p.pending, subject: at.subject },
      counters: {
        lastActivityAt: Number(row.last_timestamp),
        eventCount: Number(row.tx_count),
        liquidationCount: null,
        order: "age-last",
      },
    },
    map: null,
  };
}

/** The chain has an event the index has not read: the totals are as of the last
 *  one it has. Null where the two agree or nothing was read. */
function behindOf(live: unknown, now: unknown, last: string) {
  if (live == null || now != null) return null;
  const date = formatDate(Number(last));
  const at = (text: string) => text.replace("{date}", date);
  return { under: at(DEPOSIT_WORDS.asOf), said: at(DEPOSIT_WORDS.indexBehind) };
}

const lateTotal = (info: Provenance): Provenance =>
  info.words ? { ...info, words: withoutLaterEvent(info.words) } : info;

type OpenedWords = Record<"opened" | "openedClosed" | "openedUnread" | "openForTip" | "openForAgainTip", string>;
const openedOf = (life: DepositLife | null, closed: boolean, pending: boolean, w: OpenedWords): ReactNode[] => {
  if (!life) return closed && !pending ? [w.openedUnread] : [];
  if (!closed) return [said(w.opened, { opened: formatDate(life.from) })];
  if (life.to == null) return [];
  const closedOn = endedOn(
    formatDate(life.to),
    life,
    life.again ? w.openForAgainTip : w.openForTip,
    life.again && LAST_OPENING,
  );
  return [said(w.openedClosed, { opened: formatDate(life.from), closed: closedOn })];
};

/** `live`: the contract's figures at head; `now` the same laid over the index,
 *  null too where the chain has seen an event the index has not. */
export interface DepositOverviewProps extends PoolOverviewProps {
  row: LiquityV1DepositRow;
  lifetime: DepositLifetime;
  live: DepositNow | null;
  now: DepositNow | null;
}

export function depositOverviewSlots(p: DepositOverviewProps): FirstViewSlots {
  const { row, lifetime: l, live, now, pending, life } = p;
  const w = DEPOSIT_WORDS;
  const closed = row.status === "closed";
  const behind = closed ? null : behindOf(live, now, row.last_timestamp);
  const asOf = behind ? { under: behind.under } : {};
  const summed = (info: Provenance) => (behind ? lateTotal(info) : info);
  const total = (what: "burned" | "ethGain" | "lqtyGain") => {
    const symbol: V1SpToken = { burned: "LUSD", ethGain: "ETH", lqtyGain: "LQTY" }[what] as V1SpToken;
    if (closed || behind) return { raw: l[what], symbol, info: summed(spSumProv(what)) };
    if (!now) return null;
    const since = { burned: now.pendingLoss, ethGain: now.pendingEth, lqtyGain: now.pendingLqty }[what];
    return { raw: l[what] + since, symbol, info: spLifetimeNowProv(what, exactUnits(l[what]), exactUnits(since)) };
  };
  const used = total("burned");
  const eth = total("ethGain");
  const lqty = total("lqtyGain");
  const lusd = (what: "deposited" | "withdrawn") => ({
    raw: l[what],
    symbol: "LUSD" as const,
    info: summed(spSumProv(what)),
  });
  const ethEarned = { label: w.ethEarned, tip: w.ethEarnedTip };
  const lqtyEarned = figureOf({ label: w.lqtyEarned, tip: w.lqtyEarnedTip }, lqty, pending, asOf);
  const usedFigure = figureOf({ label: w.used, tip: w.usedTip }, used, pending, asOf);

  const summary: ReactNode[] = openedOf(life, closed, pending, w);
  if (behind) summary.push(behind.said);
  if (!used || !eth) {
    if (!pending) summary.push(w.liquidationsUnread);
  } else if (used.raw === ZERO) summary.push(closed ? w.notLiquidatedClosed : w.notLiquidated);
  else
    summary.push(
      said(w.liquidated, {
        used: figure(used.raw, "LUSD", used.info, true),
        eth: figure(eth.raw, "ETH", eth.info, true),
      }),
    );
  if (lqty) summary.push(said(closed ? w.earnedClosed : w.earned, { lqty: figure(lqty.raw, "LQTY", lqty.info, true) }));
  if (isTagged(row.front_end))
    summary.push(
      said(w.frontEnd, {
        front_end: (
          <Prov info={spSumProv("frontEnd")}>
            <LinkedAddress address={row.front_end} className="text-[length:inherit]" />
          </Prov>
        ),
      }),
    );

  return slotsOf(
    p,
    row,
    { hook: "sp-deposit-first-view", noun: "Deposit", subject: "deposit", id: row.depositor, words: w },
    {
      glance: glanceOf(live?.now ?? null, p, "LUSD", w, spPoolShareProv),
      headlines: closed
        ? [
            headline("deposited", { label: w.deposited, tip: w.depositedTip }, lusd("deposited"), { muted: true }),
            headline("eth-earned", ethEarned, eth, { muted: true }),
          ]
        : [
            headline(
              "deposit-now",
              { label: w.now, tip: w.nowTip },
              live && { raw: live.now, symbol: "LUSD", info: spLiveProv("compounded") },
              { pending },
            ),
            headline(
              "to-claim",
              { label: w.ethToClaim, tip: w.ethToClaimTip },
              live && { raw: live.pendingEth, symbol: "ETH", info: spLiveProv("ethGain") },
              { pending },
            ),
          ],
      figures: closed
        ? [figureOf({ label: w.withdrawn, tip: w.withdrawnTip }, lusd("withdrawn"), false), lqtyEarned, usedFigure]
        : [
            figureOf(
              { label: w.lqtyToClaim, tip: w.lqtyToClaimTip },
              live && { raw: live.pendingLqty, symbol: "LQTY", info: spLiveProv("lqtyGain") },
              pending,
            ),
            lqtyEarned,
            figureOf(ethEarned, eth, pending, asOf),
            usedFigure,
          ],
      summary,
    },
  );
}

export interface StakeOverviewProps extends PoolOverviewProps {
  row: LiquityV1StakeRow;
  lifetime: StakeLifetime;
  live: StakeNow | null;
  now: StakeNow | null;
}

export function stakeOverviewSlots(p: StakeOverviewProps): FirstViewSlots {
  const { row, lifetime: l, live, now, pending, life } = p;
  const w = STAKE_WORDS;
  const closed = row.status === "closed";
  const behind = closed ? null : behindOf(live, now, row.last_timestamp);
  const asOf = behind ? { under: behind.under } : {};
  const summed = (info: Provenance) => (behind ? lateTotal(info) : info);
  const total = (what: "lusdGain" | "ethGain") => {
    const symbol: V1SpToken = what === "lusdGain" ? "LUSD" : "ETH";
    if (closed || behind) return { raw: l[what], symbol, info: summed(stSumProv(what)) };
    if (!now) return null;
    const since = what === "lusdGain" ? now.pendingLusd : now.pendingEth;
    return { raw: l[what] + since, symbol, info: stLifetimeNowProv(what, exactUnits(l[what]), exactUnits(since)) };
  };
  const lusd = total("lusdGain");
  const eth = total("ethGain");
  const lqty = (what: "staked" | "unstaked") => ({
    raw: l[what],
    symbol: "LQTY" as const,
    info: summed(stSumProv(what)),
  });
  const lusdEarned = { label: w.lusdEarned, tip: w.lusdEarnedTip };
  const ethEarned = figureOf({ label: w.ethEarned, tip: w.ethEarnedTip }, eth, pending, asOf);

  const summary: ReactNode[] = openedOf(life, closed, pending, w);
  if (behind) summary.push(behind.said);
  if (lusd && eth)
    summary.push(
      said(closed ? w.earnedClosed : w.earned, {
        lusd: figure(lusd.raw, "LUSD", lusd.info, true),
        eth: figure(eth.raw, "ETH", eth.info, true),
      }),
    );
  else if (!pending) summary.push(w.earnedUnread);

  return slotsOf(
    p,
    row,
    { hook: "lqty-stake-first-view", noun: "LQTY stake", subject: "stake", id: row.staker, words: w },
    {
      // Only the staker's events move a stake, so the index's stands for today's.
      glance: glanceOf(live?.stake ?? null, p, "LQTY", w, stShareProv),
      headlines: closed
        ? [
            headline("staked", { label: w.putIn, tip: w.putInTip }, lqty("staked"), { muted: true }),
            headline("lusd-earned", lusdEarned, lusd, { muted: true }),
          ]
        : [
            headline(
              "staked-now",
              { label: w.now, tip: w.nowTip },
              live
                ? { raw: live.stake, symbol: "LQTY", info: stLiveProv("stake") }
                : { raw: l.stake, symbol: "LQTY", info: stSumProv("stake") },
            ),
            headline(
              "to-claim",
              { label: w.lusdToClaim, tip: w.lusdToClaimTip },
              live && { raw: live.pendingLusd, symbol: "LUSD", info: stLiveProv("lusdGain") },
              { pending },
            ),
          ],
      figures: closed
        ? [figureOf({ label: w.unstaked, tip: w.unstakedTip }, lqty("unstaked"), false), ethEarned]
        : [
            figureOf(
              { label: w.ethToClaim, tip: w.ethToClaimTip },
              live && { raw: live.pendingEth, symbol: "ETH", info: stLiveProv("ethGain") },
              pending,
            ),
            figureOf(lusdEarned, lusd, pending, asOf),
            ethEarned,
            figureOf({ label: w.putIn, tip: w.putInTip }, lqty("staked"), false, asOf),
          ],
      summary,
    },
  );
}

export const PoolOverview = ({ slots }: { slots: FirstViewSlots }) => <FirstViewWithReceipts slots={slots} />;
