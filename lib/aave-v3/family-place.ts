// What an Aave V3 or SparkLend page opened by place has beside its rows: the
// balances before them, and what each has moved since it last started from
// zero, from the api's answer; and the server's half of the page's history.
// SERVER-ONLY but for its types.

import { peakKey, type AaveFamilyLife, type StatedBalance } from "@/lib/aave-family/last-life";
import type { AaveLaneInterest } from "@/lib/aave-v3/lane-interest";
import type { AaveFamilyEarlier } from "@/lib/aave-v3/market-notes";
import { placeAnswerOf, type TimelinePlaceResult } from "@/lib/api/fetch-timeline-place";
import type { SinceZeroLane } from "@/lib/shared/interest-since-zero";
import type { GroupedTimelineFields } from "@/lib/shared/timeline-folder";
import { TIMELINE_WINDOW_ROWS, type TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { heldEvents } from "@/lib/shared/timeline-place";
import type { OpeningPlace } from "@/lib/shared/timeline-place-load";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { bigintOf, scaleRaw } from "@/lib/shared/scale-raw";
import type { Erc20Meta } from "@/lib/sources/chain/erc20-meta";
import { shiftDecimal } from "@/lib/utils/format";

export interface UpstreamLane {
  reserve: string;
  side: "supply" | "borrow";
  amount: string;
}

/** What the account held before a place read's first row, as the api answers
 *  it (rails-server api/src/services/aave-family-held.ts). */
export interface UpstreamEarlier {
  touch: {
    event: string;
    block: number;
    logIndex: number;
    txHash: string;
    at: number;
    action: string;
    held: UpstreamLane[];
  } | null;
  held: UpstreamLane[];
  stable: string[];
}

/** The same in each reserve's units. A lane in a token whose decimals did not
 *  load is left out, as the notes leave it (lib/aave-v3/market-notes.ts). */
export function aaveFamilyEarlierOf(
  up: UpstreamEarlier,
  wallet: string,
  metas: Map<string, Erc20Meta>,
): AaveFamilyEarlier {
  const lanes = (held: UpstreamLane[]) =>
    held.flatMap(({ reserve, side, amount }) => {
      const m = metas.get(reserve);
      return m && !m.unresolved ? [{ reserve, side, amount: scaleRaw(bigintOf(amount), m.decimals) }] : [];
    });
  const { touch } = up;
  return {
    touch: touch && {
      event: { id: touch.event, wallet: wallet.toLowerCase(), flows: [] },
      block: touch.block,
      logIndex: touch.logIndex,
      txHash: touch.txHash.toLowerCase(),
      kind: touch.action,
      timestamp: touch.at,
      held: lanes(touch.held),
    },
    held: lanes(up.held),
    stable: up.stable,
  };
}

/** What a lane has moved since it last started from zero (rails-server
 *  api/src/services/aave-family-chain-rows.ts). */
export interface UpstreamSinceZero {
  reserve: string;
  side: "supply" | "borrow";
  at: number;
  moved: string;
}

/** The same in each reserve's units, without a token whose decimals did not
 *  load. */
export const aaveFamilySinceZeroOf = (
  up: readonly UpstreamSinceZero[],
  metas: Map<string, Erc20Meta>,
): SinceZeroLane[] =>
  up.flatMap(({ reserve, side, at, moved }) => {
    const m = metas.get(reserve);
    return m && !m.unresolved
      ? [{ reserve, side: side === "supply" ? side : "debt", at, moved: scaleRaw(bigintOf(moved), m.decimals) }]
      : [];
  });

/** A closed account's last life (rails-server
 *  api/src/services/aave-family-last-life.ts). */
export interface UpstreamLastLife extends Omit<AaveFamilyLife, "peaks"> {
  peaks: UpstreamLane[];
}

/** The same as the page makes it from the whole history; null where a peak is
 *  in a token whose decimals did not load. */
export function aaveFamilyLifeOf(up: UpstreamLastLife, metas: Map<string, Erc20Meta>): AaveFamilyLife | null {
  const peaks: Record<string, StatedBalance> = {};
  for (const { reserve, side, amount } of up.peaks) {
    const m = metas.get(reserve);
    if (!m || m.unresolved) return null;
    peaks[peakKey(side === "supply" ? side : "debt", reserve)] = {
      amount: shiftDecimal(amount, m.decimals),
      raw: amount,
    };
  }
  return { ...up, peaks };
}

/** Histories of this many rows or fewer open in one read. The read takes the
 *  time of the 60 rows a longer one opens on (at 150 rows, 21 ms against 26
 *  for the older read), so a second read would only add time. The api
 *  answers no more rows a side. */
export const WHOLE_ROWS = 200;

/** The reserves an answer's balances are in, whose names and scales it needs. */
export const aaveFamilyLaneTokens = (up: AaveFamilyPlaceFields): string[] =>
  [
    ...(up.earlier?.held ?? []),
    ...(up.earlier?.touch?.held ?? []),
    ...(up.sinceZero ?? []),
    ...(up.lastLife?.peaks ?? []),
  ].map((l) => l.reserve);

/** The keys of an api's place answer that both families have. */
export interface AaveFamilyPlaceFields {
  laneInterest?: AaveLaneInterest[];
  /** What the account held before the rows; absent from an api that predates
   *  it, and where it could not be read. */
  earlier?: UpstreamEarlier;
  /** What each lane has moved since zero; absent as `earlier` is. */
  sinceZero?: UpstreamSinceZero[];
  /** A closed account's last life, on a page's first read; absent as `earlier`
   *  is, and from an account the api does not state it for. */
  lastLife?: UpstreamLastLife;
  /** The rows are the whole history. */
  whole?: boolean;
}

/** The same keys as the page reads them; null where the api did not say. */
export const aaveFamilyPlaceOf = (up: AaveFamilyPlaceFields, wallet: string, metas: Map<string, Erc20Meta>) => ({
  laneInterest: up.laneInterest ?? null,
  earlier: up.earlier ? aaveFamilyEarlierOf(up.earlier, wallet, metas) : null,
  sinceZero: up.sinceZero ? aaveFamilySinceZeroOf(up.sinceZero, metas) : null,
  lastLife: up.lastLife ? aaveFamilyLifeOf(up.lastLife, metas) : null,
  whole: up.whole ?? null,
});

/** The opening rows, with those keys. */
export type AaveFamilyOpeningPlace = OpeningPlace & Partial<ReturnType<typeof aaveFamilyPlaceOf>>;

/** An answer with the history as rows, as either family's read gives it. */
export type AaveFamilyGrouped = GroupedTimelineFields & {
  wallet: string;
  events: BaseActivityEvent[];
  totalEvents: number;
  cutoffBlock?: number | null;
  laneInterest?: AaveLaneInterest[] | null;
};

/** What the server read for the page. */
export interface AaveFamilySeed {
  events: BaseActivityEvent[] | null;
  cutoffBlock: number | null;
  opening: TimelineOpeningBalance | null;
  /** The history as rows, where the page did not open by place. */
  grouped: AaveFamilyGrouped | null;
  positionsFailed: boolean;
  /** Per lane: the net its events moved beside the chain balance (decision
   *  0033); null on an SSR miss or an older api. */
  laneInterest?: AaveLaneInterest[] | null;
  /** The newest rows, where the backend reads the history by place: the list
   *  then grows from them (hooks/usePlacedTimeline.ts). On an event's page, the
   *  rows round an event the newest rows do not hold. */
  place: TimelinePlaceResult | null;
  /** Beside `place`, the rows round the event the address names, where the
   *  newest do not hold it (lib/shared/event-landing.ts). */
  round?: TimelinePlaceResult | null;
  /** Those rows are the whole history; null where the backend did not say. */
  whole: boolean | null;
  /** What the account held before them, and what each balance has moved since
   *  it last started from zero; null where the backend did not say. */
  earlier: AaveFamilyEarlier | null;
  sinceZero: SinceZeroLane[] | null;
  /** A closed account's last life; null where the backend did not say. */
  lastLife: AaveFamilyLife | null;
  /** The history is too long for the backend to read by place. */
  tooLong: boolean;
}

/** The page's half of a server read, without what the page has no use for. */
export const aaveFamilySeed = (tail: AaveFamilySeed): AaveFamilySeed => ({
  events: tail.events,
  cutoffBlock: tail.cutoffBlock,
  opening: tail.opening,
  grouped: tail.grouped,
  positionsFailed: tail.positionsFailed,
  laneInterest: tail.laneInterest,
  place: tail.place,
  round: tail.round,
  whole: tail.whole,
  earlier: tail.earlier,
  sinceZero: tail.sinceZero,
  lastLife: tail.lastLife,
  tooLong: tail.tooLong,
});

/** What a read of the history by place gives a page's seed. */
export const placeSeed = (timeline: object | null) => {
  const place = timeline && "plan" in timeline ? (timeline as AaveFamilyOpeningPlace) : null;
  return {
    place,
    whole: place?.whole ?? null,
    earlier: place?.earlier ?? null,
    sinceZero: place?.sinceZero ?? null,
    lastLife: place?.lastLife ?? null,
  };
};

/** The seed of a page that read no history by place. */
export const NO_PLACE = { ...placeSeed(null), tooLong: false };

/** A closed account is told by its last life. Where the backend did not state
 *  it, it takes the account's every event: one the older read holds whole opens
 *  on that read, so its words never change under a reader. */
export const opensOnWholeLife = (
  { place, whole, lastLife }: Pick<AaveFamilySeed, "place" | "whole" | "lastLife">,
  status: string | undefined,
): boolean =>
  !!place &&
  !whole &&
  !lastLife &&
  heldEvents(placeAnswerOf(place)) < place.totalEvents &&
  !!status &&
  status !== "open" &&
  place.totalEvents <= TIMELINE_WINDOW_ROWS;
