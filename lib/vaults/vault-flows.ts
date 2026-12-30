// Lifetime flows for a vault holder (Aave vaults, Yearn, Morpho vaults on
// Base): the holder's rows replayed into the day rows the Lifetime flows panel
// reads (lib/shared/flows-timeline.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "Vault holders").
// ----------------------------------------------------------------------------
// ONE SIDE, IN THE VAULT'S ASSET. A holder holds shares; its claim is the
// shares × the vault's share price (`convertToAssets`), in the asset. Vaults
// state no USD (decision 0017), so every figure is the asset
// (`FlowTimeline.unit`).
//
// Each row carries the share price at its own block (`sharePriceAtBlock`) and
// the share balance after it (`balanceAfter`). A deposit or a withdrawal is the
// `assets` word of its ERC-4626 event; a row without one (a transfer, or a
// mint or burn whose event was not emitted for this holder) is its shares at
// the row's share price, or, where that was not read, the nearest one read
// within 7 days; with none that near it is left out, and the panel says so.
// Held on a day is the shares after its last event at
// the day's share price, or the nearest one read within 7 days; a day with none
// that near has no figure and the line has a gap there. The live stop is the page's `convertToAssets` of
// the balance at its block. The balancing item is the change in the share
// price since each flow, on the shares held.
//
// Built on the server from the page's whole history (`allEvents`), which the
// page already reads for its gate; the client gets day rows only.
//
// THE PRICE VIEW IS THE SHARE PRICE (rails-ops reference/lifetime-price-chart.md,
// ruling 8; ui-jobs 328 step 7): one share in the asset, the row's
// `sharePriceAtBlock` on each day with an event (its last), and on the page's
// block the card's share price. A caller with the store's daily share price
// (`daily`) fills the days between, and the shares held on a day are valued at
// that day's. A day with none takes the nearest one read within 7 days, drawn
// dotted, else it is a gap. A holding has no liquidation, so the view has no
// level.

import { formatDate } from "@/lib/date";
import type { FocusEvent } from "@/lib/shared/flow-focus";
import type { FlowBucket, FlowEvent, FlowTimeline } from "@/lib/shared/flows-timeline";
import { daysFromEvents, unitScaleFor } from "@/lib/shared/flows-timeline";
import { type DatedRead, NEAR_DAYS, nearestRead } from "@/lib/shared/near-price";
import type { DayObs, PricePoint, PriceSeries, PriceStands } from "@/lib/shared/price-series";
import type { VaultHolderEvent } from "@/lib/shared/vault-holder-timeline";

const DAY_S = 86_400;
const DUST = 1e-12;
/** A held figure below this share of the panel's largest is drawn as none. */
const HELD_FLOOR = 1e-9;
const SHARE = "share";

const BUCKETS: FlowBucket[] = [
  { key: "deposited", label: "Deposited", event: "Deposit", side: "collateral", dir: "in" },
  { key: "received", label: "Received by transfer", event: "Received", side: "collateral", dir: "in", hatch: "grid" },
  { key: "withdrawn", label: "Withdrawn", event: "Withdrawal", side: "collateral", dir: "out", hatch: "reverse" },
  { key: "sent", label: "Sent to another account", event: "Sent", side: "collateral", dir: "out", hatch: "dots" },
];

const BUCKET_OF: Partial<Record<VaultHolderEvent["kind"], string>> = {
  deposit: "deposited",
  withdrawal: "withdrawn",
  "transfer-in": "received",
  "transfer-out": "sent",
};

export interface VaultFlowOptions {
  assetSymbol: string;
  shareSymbol: string;
  shareDecimals: number;
  assetDecimals: number;
  /** The page's block and its time: every live figure is read there. */
  blockNumber: number;
  blockTimestamp: number;
  /** `balanceOf` and `convertToAssets(balanceOf)` at that block, raw. */
  sharesRaw: string;
  claimRaw: string | null;
  /** The share token's and the asset's addresses, for the icons. */
  vaultAddress: string;
  assetAddress?: string;
  /** The chain the vault is on. */
  chainId: number;
  /** The card's share price at the page's block (one share's
   *  `convertToAssets`), in the asset; null where its read failed. */
  sharePriceNow: number | null;
  /** The store's share price a day, raw. A day with one values the shares held
   *  at it; a day with none takes the nearest read within 7 days. */
  daily?: readonly { day: number; block: number; raw: string }[];
}

const toUnits = (raw: string, decimals: number): number => Number(raw) / 10 ** decimals;

const oldestFirst = (events: readonly VaultHolderEvent[]): VaultHolderEvent[] =>
  [...events].sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);

const readPrice = (e: VaultHolderEvent, assetDecimals: number): number | null => {
  const p = e.sharePriceAtBlock == null ? 0 : toUnits(e.sharePriceAtBlock, assetDecimals);
  return p > 0 ? p : null;
};

/** The claim over the shares at the page's block, in the asset. */
function livePrice(o: Pick<VaultFlowOptions, "sharesRaw" | "claimRaw" | "shareDecimals" | "assetDecimals">) {
  const shares = toUnits(o.sharesRaw, o.shareDecimals);
  return o.claimRaw != null && shares > DUST ? toUnits(o.claimRaw, o.assetDecimals) / shares : null;
}

/** The share price at the page's block: the claim's, else the page's own read. */
const pagePrice = (o: Parameters<typeof livePrice>[0] & Pick<VaultFlowOptions, "sharePriceNow">) =>
  livePrice(o) ?? (o.sharePriceNow != null && o.sharePriceNow > 0 ? o.sharePriceNow : null);

/** An event the panel values at its shares' price, which was not read at its block. */
const isUnpriced = (e: VaultHolderEvent, assetDecimals: number): boolean => {
  const b = BUCKET_OF[e.kind];
  const stated = e.assets != null && (b === "deposited" || b === "withdrawn");
  return b != null && !stated && readPrice(e, assetDecimals) == null;
};

/** A share price read near an event whose own block's was not. */
export interface NearSharePrice {
  /** In the asset. */
  price: number;
  /** The UTC day and the block it was read on. */
  day: number;
  block: number;
}

type PriceOptions = Pick<
  VaultFlowOptions,
  | "sharesRaw"
  | "claimRaw"
  | "shareDecimals"
  | "assetDecimals"
  | "blockNumber"
  | "blockTimestamp"
  | "daily"
  | "sharePriceNow"
>;

/** Every share price the page read, oldest first: the events', the store's (at
 *  its day's close) and the page's block's. */
function sharePriceReads(rows: readonly VaultHolderEvent[], o: PriceOptions): (DatedRead & NearSharePrice)[] {
  const now = pagePrice(o);
  const at = (ts: number, price: number, block: number) => ({ at: ts, day: Math.floor(ts / DAY_S), price, block });
  return [
    ...rows.flatMap((e) => {
      const p = readPrice(e, o.assetDecimals);
      return p != null ? [at(e.timestamp, p, e.blockNumber)] : [];
    }),
    ...(o.daily ?? []).flatMap((d) => {
      const p = toUnits(d.raw, o.assetDecimals);
      return p > 0 && d.block <= o.blockNumber ? [at((d.day + 1) * DAY_S - 1, p, d.block)] : [];
    }),
    ...(now != null && now > 0 && o.blockTimestamp > 0 ? [at(o.blockTimestamp, now, o.blockNumber)] : []),
  ].sort((a, b) => a.at - b.at);
}

/** The share price each event valued at one takes where its block's was not
 *  read, by event: the nearest read within 7 days (`nearestRead`), null where
 *  none is that near and the event has no figure. Over the whole history, so
 *  the page's list, which can be cut short, values an event as the panel does. */
export function nearSharePrices(
  all: readonly VaultHolderEvent[],
  o: PriceOptions,
): Record<string, NearSharePrice | null> {
  const unread = all.filter((e) => isUnpriced(e, o.assetDecimals) && BigInt(e.sharesDelta) !== BigInt(0));
  if (unread.length === 0) return {};
  const reads = sharePriceReads(all, o);
  return Object.fromEntries(
    unread.map((e) => {
      const { read } = nearestRead(reads, e.timestamp);
      return [e.id, read ? { price: read.price, day: read.day!, block: read.block } : null];
    }),
  );
}

/** What the Explanation says of the events `nearSharePrices` names; "" of none. */
export function unreadPriceWords(near: Readonly<Record<string, NearSharePrice | null>>): string {
  const all = Object.values(near);
  const out = all.filter((p) => p == null).length;
  const took = all.length - out;
  const transfers = (n: number) => `${n.toLocaleString("en-US")} transfer${n === 1 ? "" : "s"}`;
  return [
    took > 0
      ? `The share price was not read for ${transfers(took)}, which take${took === 1 ? "s" : ""} the nearest one read within ${NEAR_DAYS} days.`
      : "",
    out > 0
      ? `${transfers(out)} ${out === 1 ? "has" : "have"} no share price read within ${NEAR_DAYS} days and ${out === 1 ? "is" : "are"} left out.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The holder's whole history as the panel's timeline, in the vault's asset.
 *  Null with no rows, or where no row and no live read prices a share. */
export function vaultFlowTimeline(events: VaultHolderEvent[], o: VaultFlowOptions): FlowTimeline | null {
  const rows = oldestFirst(events);
  if (rows.length === 0) return null;
  const sharesNow = toUnits(o.sharesRaw, o.shareDecimals);
  const claimNow = o.claimRaw == null ? null : toUnits(o.claimRaw, o.assetDecimals);
  const priceNow = pagePrice(o);
  const read = rows.map((e) => readPrice(e, o.assetDecimals));
  const reads = sharePriceReads(rows, o);
  if (reads.length === 0) return null;
  const near = nearSharePrices(rows, o);
  // What a row's shares are valued at: its block's price, else the nearest
  // within 7 days, else nothing.
  const priceOf = rows.map((e, i) => read[i] ?? nearestRead(reads, e.timestamp).read?.price ?? null);
  // The size of a balance, for the axis and the floor below, at any price.
  const sizeAt = (i: number): number => {
    if (priceOf[i] != null) return priceOf[i]!;
    const { read: r, far } = nearestRead(reads, rows[i].timestamp);
    return (r ?? far)!.price;
  };

  // The token axis: about five significant digits of the largest figure.
  let peak = claimNow ?? 0;
  let inflow = 0;
  rows.forEach((e, i) => {
    const b = BUCKET_OF[e.kind];
    const shares = Math.abs(toUnits(e.sharesDelta, o.shareDecimals));
    if (b === "deposited" || b === "received")
      inflow += e.assets != null && b === "deposited" ? toUnits(e.assets, o.assetDecimals) : shares * (priceOf[i] ?? 0);
    peak = Math.max(peak, inflow, toUnits(e.balanceAfter, o.shareDecimals) * sizeAt(i));
  });
  const scale = unitScaleFor(peak);
  const G = 10 ** scale;

  // A HOLDING TOO SMALL TO DRAW IS DRAWN AS NONE. A router that deposits and
  // forwards in one transaction can keep one base unit of shares between its
  // rows (1 wei of waEthWETH, 0.000001 waEthUSDT: ui-jobs 379). A held figure
  // below a billionth of the panel's largest is no height on the line at any
  // width, and the shared axis cannot be built over a peak that small
  // (`axisFor`), so it is drawn as none held, and a live balance under it as
  // closed. The card above the panel states the balance as read.
  const floor = peak * HELD_FLOOR;
  const drawnShares = (shares: number, price: number): number => (shares > 0 && shares * price >= floor ? shares : 0);

  const flowEvents: FlowEvent[] = rows.map((e, i) => {
    const b = BUCKET_OF[e.kind];
    const shares = Math.abs(toUnits(e.sharesDelta, o.shareDecimals));
    const amount =
      e.assets != null && (b === "deposited" || b === "withdrawn")
        ? toUnits(e.assets, o.assetDecimals)
        : shares * (priceOf[i] ?? 0);
    return {
      id: e.id,
      ts: e.timestamp,
      block: e.blockNumber,
      tick: "collateral",
      legs:
        b && amount > DUST
          ? [
              {
                bucket: b,
                usd: amount * G,
                symbol: o.assetSymbol,
              },
            ]
          : [],
      tx: e.txHash,
      // Shares another account sent in.
      ...(e.kind === "transfer-in" ? { byOther: true } : {}),
      balances: [
        {
          asset: SHARE,
          symbol: o.shareSymbol,
          side: "collateral",
          amount: drawnShares(toUnits(e.balanceAfter, o.shareDecimals), sizeAt(i)),
        },
      ],
      prices: read[i] != null ? [{ asset: SHARE, usd: read[i]! * G }] : [],
    };
  });
  // The events left out for want of a price, by the day and the line they are on.
  const leftOut = new Map<number, Map<string, number>>();
  for (const e of rows) {
    if (near[e.id] !== null) continue;
    const day = Math.floor(e.timestamp / DAY_S);
    const lines = leftOut.get(day) ?? new Map<string, number>();
    const b = BUCKET_OF[e.kind]!;
    leftOut.set(day, lines.set(b, (lines.get(b) ?? 0) + 1));
  }
  const used = new Set([
    ...flowEvents.flatMap((e) => e.legs.map((l) => l.bucket)),
    ...[...leftOut.values()].flatMap((lines) => [...lines.keys()]),
  ]);
  const buckets = BUCKETS.filter((b) => b.key === "deposited" || used.has(b.key));
  const days = daysFromEvents(
    buckets.map((b) => b.key),
    flowEvents,
    // The page has no pane, and a server sends it these rows: no event twice.
  ).map(({ acts: _, ...day }) => {
    const lines = leftOut.get(day.day);
    return lines
      ? { ...day, leftOut: [...lines].map(([bucket, events]) => ({ bucket, symbol: o.shareSymbol, events })) }
      : day;
  });

  const today = Math.floor(o.blockTimestamp / DAY_S);
  const lastRow = rows[rows.length - 1];
  const open = sharesNow > DUST && drawnShares(sharesNow, priceNow ?? sizeAt(rows.length - 1)) > 0;
  const lastDay = Math.floor(lastRow.timestamp / DAY_S);
  // The share price on each day a row read one (its last that day), and today
  // the page's read. A day with none takes the nearest within 7 days, else it
  // is a gap (`stands`).
  const obs = new Map<number, [number, number, number]>();
  const prices = dailyPrices(rows, o, open ? today : lastDay + 1);
  for (const [day, p, block] of prices) obs.set(day, [day, p * G, block]);
  rows.forEach((e, i) => {
    if (read[i] == null || !(read[i]! > 0)) return;
    const day = Math.floor(e.timestamp / DAY_S);
    obs.set(day, [day, read[i]! * G, e.blockNumber]);
  });
  const stored = prices.length > 0;
  if (open && priceNow != null) obs.set(today, [today, priceNow * G, o.blockNumber]);
  const stands: PriceStands = [];
  const beyond: PricePoint[] = [];
  const lifeEnd = open ? today : lastDay;
  for (let day = Math.floor(rows[0].timestamp / DAY_S); day <= lifeEnd; day++) {
    if (obs.has(day)) continue;
    const at = nearestRead(reads, Math.min((day + 1) * DAY_S - 1, Math.max(o.blockTimestamp, lastRow.timestamp))).read;
    stands.push([day, at?.day ?? null]);
    // The day it takes can lie outside the life, where the line has no point.
    if (at && !obs.has(at.day!)) beyond.push([at.day!, at.price, at.block]);
  }
  const ofDay = new Map([...obs.values(), ...beyond.map(([d, p, b]) => [d, p * G, b] as const)].map((x) => [x[0], x]));
  const shareObs: DayObs[] = [
    ...obs.values(),
    ...stands.map(([day, from]): DayObs => {
      const p = from == null ? null : ofDay.get(from)!;
      return p ? [day, p[1], p[2]!] : [day, Number.NaN];
    }),
  ].sort((a, b) => a[0] - b[0]);
  // Today's price: the page's, else the nearest within 7 days, else none.
  const nearNow = open && priceNow == null ? (nearestRead(reads, o.blockTimestamp).read ?? null) : null;
  const pricedNow = priceNow ?? (open ? (nearNow?.price ?? null) : sizeAt(rows.length - 1));

  const share = vaultShareLine(rows, read, o, open ? today : null, [...prices, ...beyond], stored, stands);

  return {
    unit: { symbol: o.assetSymbol, scale },
    buckets,
    days,
    live: {
      collateralUsd: open ? (claimNow ?? sharesNow * (pricedNow ?? 0)) * G : 0,
      debtUsd: 0,
      assets:
        open && claimNow != null
          ? [{ side: "collateral", symbol: o.shareSymbol, amount: sharesNow, usd: claimNow * G }]
          : open && pricedNow == null
            ? [{ side: "collateral", symbol: o.shareSymbol, amount: sharesNow, usd: 0, unpriced: true }]
            : [],
      ...(nearNow
        ? {
            unsure: [
              {
                side: "collateral" as const,
                why: `${o.shareSymbol} is valued at its share price of ${formatDate(nearNow.day! * DAY_S)}: the current one was not read.`,
              },
            ],
          }
        : {}),
    },
    todayPrices: pricedNow != null ? { [SHARE]: pricedNow * G } : {},
    dailyPrices: { [SHARE]: shareObs },
    ...(stands.length > 0 ? { priceStands: { [SHARE]: stands } } : {}),
    ...(share
      ? {
          shareLine: {
            asset: SHARE,
            series: share,
            unitLabel: o.assetSymbol,
            name: `${o.shareSymbol} share price`,
            digits: shareDigits(share.points[share.points.length - 1][1]),
          },
        }
      : {}),
    priceSource: `the vault's convertToAssets of one ${o.shareSymbol}, read ${stored ? "once a day, " : ""}at each event's block and at the page's`,
    seriesCarry: true,
    carriedWhy: {
      [SHARE]: stored
        ? `No share price was stored for this day, so it takes the nearest one read within ${NEAR_DAYS} days.`
        : `No daily share price is recorded for this vault, so a day with no event takes the nearest one read within ${NEAR_DAYS} days.`,
    },
    today: open ? today : lastDay + 1,
    totalEvents: rows.length,
    labels: { collateral: "Claim", debt: "Debt" },
    addresses: {
      [o.shareSymbol]: o.vaultAddress,
      ...(o.assetAddress ? { [o.assetSymbol]: o.assetAddress } : {}),
    },
    words: {
      nouns: { position: "holding", first: "claim" },
      held: "Still in the vault",
      inflow: "Put in",
      valueLine: `the claim's value in ${o.assetSymbol}`,
      live: `At block ${o.blockNumber.toLocaleString("en-US")}`,
      restBySide: { collateral: "Share price change" },
      restNote: {
        collateral: `the change in the vault's share price since each flow, in ${o.assetSymbol}, on the ${o.shareSymbol} held`,
      },
      basis: {
        collateral:
          `Every figure is in ${o.assetSymbol}, the vault's asset; a transfer's ${o.shareSymbol} are valued at the vault's share price at its block. ${unreadPriceWords(near)}`.trimEnd(),
      },
      heldBasis: {
        collateral: `the ${o.shareSymbol} held after the last event by then, at the day's share price (a day with none takes the nearest one read within ${NEAR_DAYS} days, or has no figure); at block ${o.blockNumber.toLocaleString("en-US")}, the vault's convertToAssets of the balance.`,
      },
      linePrices: stored
        ? `in ${o.assetSymbol}, with the shares at each day's share price`
        : `in ${o.assetSymbol}, with the shares at the nearest share price read within ${NEAR_DAYS} days`,
    },
  };
}

/** The holder's events as the page shares them beside the panel's day rows
 *  (lib/shared/flow-focus.ts), oldest first: what each moved, in the asset, at
 *  its share price. One whose share price was not read takes the panel's
 *  (`nearSharePrices`), or, with none near, has its shares and no amount. */
export function vaultFocusEvents(
  events: readonly VaultHolderEvent[],
  o: {
    assetSymbol: string;
    shareDecimals: number;
    assetDecimals: number;
    scale: number;
    near?: Readonly<Record<string, NearSharePrice | null>>;
  },
): FocusEvent[] {
  return oldestFirst(events).map((e) => {
    const bucket = BUCKET_OF[e.kind];
    const stated = e.assets != null && (bucket === "deposited" || bucket === "withdrawn");
    const price = isUnpriced(e, o.assetDecimals) ? o.near?.[e.id]?.price : readPrice(e, o.assetDecimals);
    const amount = stated
      ? toUnits(e.assets!, o.assetDecimals)
      : price && Math.abs(toUnits(e.sharesDelta, o.shareDecimals)) * price;
    return {
      id: e.id,
      ts: e.timestamp,
      tx: e.txHash,
      legs:
        bucket && amount && amount > DUST
          ? [
              {
                bucket,
                usd: amount * 10 ** o.scale,
                symbol: o.assetSymbol,
                amount,
              },
            ]
          : [],
    };
  });
}

/** The stored share price on each day the holding has a chart, in the asset. */
function dailyPrices(rows: VaultHolderEvent[], o: VaultFlowOptions, last: number): [number, number, number][] {
  const first = Math.floor(rows[0].timestamp / DAY_S);
  return (o.daily ?? []).flatMap((d) => {
    const p = toUnits(d.raw, o.assetDecimals);
    return d.day >= first && d.day <= last && d.block <= o.blockNumber && p > 0 ? [[d.day, p, d.block]] : [];
  });
}

/** Places a share price prints to: six, and more under 1 so six significant
 *  digits show. */
export function shareDigits(p: number): number {
  return p >= 1 || !(p > 0) ? 6 : Math.min(12, 5 - Math.floor(Math.log10(p)));
}

/** The share price the chart draws: the store's on each day it holds, the last
 *  read `sharePriceAtBlock` on a day with an event, and on `todayDay` (an open
 *  holding) the card's share price at the page's block. Null with no point. */
export function vaultShareLine(
  rows: VaultHolderEvent[],
  read: (number | null)[],
  o: VaultFlowOptions,
  todayDay: number | null,
  daily: readonly PricePoint[] = [],
  stored = daily.length > 0,
  stands: PriceStands = [],
): PriceSeries | null {
  const byDay = new Map<number, PricePoint>(daily.map((d) => [d[0], d]));
  rows.forEach((e, i) => {
    const p = read[i];
    if (p == null || !(p > 0)) return;
    const day = Math.floor(e.timestamp / DAY_S);
    byDay.set(day, [day, p, e.blockNumber]);
  });
  if (todayDay != null && o.sharePriceNow != null && o.sharePriceNow > 0)
    byDay.set(todayDay, [todayDay, o.sharePriceNow, o.blockNumber]);
  const points = [...byDay.values()].sort((a, b) => a[0] - b[0]);
  if (points.length === 0) return null;
  const a = o.assetSymbol;
  const sh = o.shareSymbol;
  const none = `A day with none takes the nearest one read within ${NEAR_DAYS} days`;
  return {
    key: `vault:${o.vaultAddress.toLowerCase()}:share-price`,
    // The tip's mark is the share's letter, as the series it replaces drew.
    asset: { symbol: sh, chain: o.chainId },
    unit: a.toLowerCase(),
    grain: "daily",
    source: `the vault's convertToAssets of one ${sh}, read ${stored ? "once a day, " : ""}at each of this address's events and at the page's block`,
    points,
    ...(stands.length > 0 ? { stands } : {}),
    here: {
      live: `Share price — the ${a} one ${sh} redeems for at the page's block {block}: the vault's convertToAssets, the card's share price.`,
      read: stored
        ? `Share price on {day} — the ${a} one ${sh} redeemed for at block {block}, the vault's convertToAssets there. ${none}.`
        : `Share price on {day} — the ${a} one ${sh} redeemed for at block {block}, the vault's convertToAssets read at this address's event there. ${none}.`,
      formula: `convertToAssets(1 ${sh}) at the block`,
    },
    help: stored
      ? `one read a day: the ${a} one ${sh} redeems for, by the vault's convertToAssets. A day with an event takes the read at that event's block, and today is the page's block. ${none}, drawn dotted, or is a gap. A vault holding has no liquidation line.`
      : `on the days of this address's events: the ${a} one ${sh} redeems for, the vault's convertToAssets read at each event's block, and today the card's share price. No daily share price is recorded for the vault, and the days between events have none. ${none}, drawn dotted, or is a gap. A vault holding has no liquidation line.`,
  };
}
