// A Lido stake over time, for the Chart tab (lib/shared/flows-timeline.ts), in
// ETH: Lido runs no dollar feed (decision 0047).
//
// RULES.
// - One side, the stake. Staked and received come in, sent and queued go out; a
//   wrap moves nothing. Past what moved, the stake grew by staking rewards.
// - Every figure is at the share rate of the oracle report by its block. The
//   rate is known at the wallet's transfers, at the read 30 days back and at
//   the head; a day between keeps the last one (`seriesCarry`), and the share
//   rate chart draws those readings alone.
// - Where the index is behind the head, or the head behind it, the chart keeps
//   what the transfers state and leaves today's stake unread.
// - No chart where the transfers do not account for the stake
//   (lib/lido/stake-after.ts). A stake before stETH's share logs says so.
//
// Pure: scripts/test/lido-stake-after.test.mjs reads it.

import { flowLeg, daysFromEvents, unitScaleFor, unreadToday } from "../shared/flows-timeline";
import type { FlowBucket, FlowEvent, FlowTimeline } from "../shared/flows-timeline";
import { weiNumber, type LidoHistoryRead, type LidoHistoryRow, type LidoTransferKind } from "./history";
import { rowEth, type LidoStakes } from "./stake-after";
import { units } from "./stake";
import { STETH, type LidoStakeRead } from "./types";
import { CARD_WORDS, FLOWS, rateText } from "./words";

const DAY_S = 86_400;
const dayOf = (t: number) => Math.floor(t / DAY_S);
const STAKE = "stake";
const eth = (wei: bigint) => weiNumber(wei.toString());

const side = "collateral" as const;
const BUCKETS: Record<"opening" | "staked" | "received" | "queued" | "sent", FlowBucket> = {
  opening: {
    key: "opening",
    label: FLOWS.opening,
    event: "",
    flow: "movement",
    side,
    dir: "in",
    hatch: "rings",
    totalWord: "held at the start",
  },
  staked: { key: "staked", label: FLOWS.staked, event: "Staked", side, dir: "in" },
  received: { key: "received", label: FLOWS.received, event: "Received", side, dir: "in", hatch: "grid" },
  queued: { key: "queued", label: FLOWS.queued, event: "Withdrawal request", side, dir: "out", hatch: "reverse" },
  sent: { key: "sent", label: FLOWS.sent, event: "Sent", side, dir: "out", hatch: "dots" },
};
const BUCKET_OF: Partial<Record<LidoTransferKind, keyof typeof BUCKETS>> = {
  staked: "staked",
  "staked-wrapped": "staked",
  received: "received",
  queued: "queued",
  sent: "sent",
};
/** Whether a kind of transfer changes the stake. */
export const movesStake = (kind: LidoTransferKind): boolean => BUCKET_OF[kind] != null;

const rowRate = (row: LidoHistoryRow): number | null =>
  row.postTotalPooledEther && row.postTotalShares
    ? weiNumber(row.postTotalPooledEther) / weiNumber(row.postTotalShares)
    : null;

export interface LidoFlowInput {
  read: LidoHistoryRead;
  stakes: LidoStakes;
  kinds: readonly LidoTransferKind[];
  /** Each row's id on the timeline. */
  ids: readonly string[];
  r: LidoStakeRead;
}

/** The rows as the chart's events, oldest first; `only` keeps those ids. */
function flowEvents(
  { read, stakes, kinds, ids }: LidoFlowInput,
  grain: number,
  only?: ReadonlySet<string>,
): FlowEvent[] {
  const out: FlowEvent[] = [];
  for (let i = read.rows.length - 1; i >= 0; i--) {
    if (only && !only.has(ids[i])) continue;
    const row = read.rows[i];
    const s = stakes.rows[i];
    const legs = [];
    const oldest = i === read.rows.length - 1;
    if (oldest && !only && read.truncated && s.before?.eth && s.before.eth > BigInt(0))
      legs.push(
        flowLeg({
          bucket: "opening",
          amount: eth(s.before.eth),
          symbol: "stETH",
          price: grain,
          block: row.block,
          priceNote: "at the share rate by this block",
        }),
      );
    const bucket = BUCKET_OF[kinds[i]];
    const worth = rowEth(row);
    if (bucket)
      legs.push(
        flowLeg({
          bucket,
          amount: worth == null ? weiNumber(row.amount) : eth(worth),
          symbol: worth == null && row.token === "wsteth" ? "wstETH" : "stETH",
          price: worth == null ? null : grain,
          block: row.block,
          priceNote: worth == null ? "no oracle report rates it" : "at the share rate by this block",
        }),
      );
    out.push({
      id: ids[i],
      ts: row.time,
      block: row.block,
      tx: row.txHash,
      tick: "collateral",
      ...(kinds[i] === "received" ? { byOther: true } : {}),
      legs,
      balances: [
        {
          asset: STAKE,
          symbol: "stETH",
          side,
          amount: s.after?.eth != null ? eth(s.after.eth) : 0,
          ...(s.after?.eth == null ? { unread: FLOWS.unread } : {}),
        },
      ],
      prices: [{ asset: STAKE, usd: grain }],
    });
  }
  return out;
}

/** The stake's timeline; null with no transfer, or where the transfers do not
 *  account for it. `only`: those rows' events alone. */
export function lidoFlowTimeline(o: LidoFlowInput, only?: ReadonlySet<string>): FlowTimeline | null {
  const { read, stakes, r } = o;
  if (read.rows.length === 0 || !stakes.accounts) return null;
  const now = units(r.now.totalEth);
  const peak = Math.max(
    now,
    ...stakes.rows.map((s) => (s.after?.eth != null ? eth(s.after.eth) : 0)),
    ...read.rows.map((row) => eth(rowEth(row) ?? BigInt(0))),
  );
  const scale = unitScaleFor(peak);
  const grain = 10 ** scale;
  const events = flowEvents(o, grain, only);
  if (events.length === 0) return null;
  const buckets = Object.values(BUCKETS).filter((b) => events.some((e) => e.legs.some((l) => l.bucket === b.key)));
  const days = daysFromEvents(
    buckets.map((b) => b.key),
    events,
  );

  const asc = [...read.rows].reverse();
  const last = asc.at(-1)!;
  const { apart } = stakes;
  const open = apart != null || BigInt(r.now.totalEth) > BigInt(0);
  const today = Math.max(dayOf(r.head.time), dayOf(last.time));

  // The share rates read: each day's last transfer, 30 days back, and now.
  const rates = new Map<number, [rate: number, block: number]>();
  for (const row of asc) {
    const rate = rowRate(row);
    if (rate != null) rates.set(dayOf(row.time), [rate, row.block]);
  }
  if (!rates.has(dayOf(r.then.time))) rates.set(dayOf(r.then.time), [units(r.past.rate), r.then.block]);
  if (open) rates.set(today, [units(r.now.rate), r.head.block]);
  const readings = [...rates].sort((a, b) => a[0] - b[0]);

  // The stake is held as the ETH its last transfer left, so a day's price is
  // the grain grown by the share rate since that transfer.
  const first = dayOf(asc[0].time);
  const grown: [number, number][] = [];
  for (const [day, [rate]] of readings) {
    if (day < first) continue;
    const at = asc.findLast((row) => dayOf(row.time) <= day && rowRate(row) != null);
    const own = at && rowRate(at);
    grown.push([day, own ? (grain * rate) / own : grain]);
  }

  return {
    unit: { symbol: "ETH", scale },
    buckets,
    days,
    live: {
      collateralUsd: apart ? 0 : now * grain,
      debtUsd: 0,
      assets: apart
        ? [{ ...unreadToday(side, "stETH"), asset: STAKE, unreadWhy: FLOWS.todayUnread[apart] }]
        : open
          ? [{ side, symbol: "stETH", asset: STAKE, amount: now, usd: now * grain }]
          : [],
    },
    ...(open && grown.length > 0 ? { todayPrices: { [STAKE]: grown.at(-1)![1] } } : {}),
    todayBlock: r.head.block,
    dailyPrices: { [STAKE]: grown },
    seriesCarry: true,
    carriedWhy: { [STAKE]: FLOWS.carried },
    priceSource: "Lido's share rate at the wallet's transfers, 30 days ago and now",
    shareLine: {
      asset: STAKE,
      unitLabel: "ETH",
      name: "stETH share rate",
      digits: 6,
      series: {
        key: "lido:share-rate",
        asset: { symbol: "stETH", address: STETH, chain: 1 },
        unit: "eth",
        grain: "event",
        source: "Lido's oracle reports, as this wallet's transfers and the page's reads take them",
        points: readings.filter(([d]) => d >= first).map(([d, [rate, block]]) => [d, rate, block]),
        here: {
          live: "Share rate. The ETH one stETH share is worth at the page's block {block}.",
          read: "Share rate. The ETH one stETH share was worth on {day}, at the last oracle report by block {block}.",
          formula: "total pooled ether ÷ total shares",
        },
        help: `on the days it was read: the ETH one stETH share is worth, at this wallet's transfers, 30 days ago and now (${rateText(units(r.now.rate))}).`,
      },
    },
    today: open ? today : dayOf(last.time) + 1,
    totalEvents: only ? events.length : read.rows.length,
    labels: { collateral: CARD_WORDS.stake, debt: "Debt" },
    words: {
      nouns: { position: "wallet", first: "stake" },
      held: FLOWS.held,
      live: `At block ${r.head.block.toLocaleString("en-US")}`,
      rest: FLOWS.rewards,
      restBySide: { collateral: FLOWS.rewards },
      restNote: { collateral: "what oracle reports added to the shares held, through the share rate" },
      basis: { collateral: FLOWS.basis },
      heldBasis: { collateral: FLOWS.heldBasis },
      throughput: "each at the share rate by its block",
      throughputFormula: "Σ shares × share rate",
      linePrices: "in ETH, at the share rate last read by each day",
      valueLine: "the stake in ETH",
    },
    addresses: { stETH: STETH },
  };
}
