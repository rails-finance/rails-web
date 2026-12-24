// SparkLend's position tail, read server-side. SERVER-ONLY — imported only from
// the position page's server component. The shape, the failure rules and why the
// windowed history's opening balance is read here live in
// lib/shared/position-tail-page-data.ts.
//
// The three reads go to the BOX and run the proxy routes' shaping here, in the
// render (lib/spark/proxy-reads.ts), in place of a fetch of each route.

import type { AaveLaneInterest } from "@/lib/aave-v3/lane-interest";
import { cache } from "react";
import { loadPositionTail } from "@/lib/shared/position-tail-page-data";
import { boxOnlyHop } from "@/lib/shared/listing-ssr";
import { isEmodeEventId } from "@/lib/aave-v3/account-switches";
import { placeAnswerOf } from "@/lib/api/fetch-timeline-place";
import { heldEvents } from "@/lib/shared/timeline-place";
import { placeLoader, withEventPlace, type OpeningPlace } from "@/lib/shared/timeline-place-load";
import type { SinceZeroLane } from "@/lib/shared/interest-since-zero";
import type { AaveFamilyEarlier } from "@/lib/aave-v3/market-notes";
import { answerBody, answerEnvelope, answerTimeline } from "@/lib/shared/proxy-answer";
import {
  readSparkOpeningBalance,
  readSparkPlace,
  readSparkPositions,
  readSparkTimeline,
} from "@/lib/spark/proxy-reads";
import type { SparkGroupedTimelineResult } from "@/lib/api/fetch-spark-timeline";
import type { SparkTimelineResult } from "@/lib/sources/api/spark-timeline";
import { TIMELINE_WINDOW_ROWS, type TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import type { SparkPositionSummary } from "@/lib/sources/api/spark-positions";

/** SparkLend's opening rows, and what its read carries beside them
 *  (`readSparkPlace`). */
type SparkOpeningPlace = OpeningPlace & {
  laneInterest?: AaveLaneInterest[] | null;
  earlier?: AaveFamilyEarlier | null;
  sinceZero?: SinceZeroLane[] | null;
  whole?: boolean | null;
};

const places = placeLoader({
  label: "spark-position-page-data",
  what: "readSparkPlace",
  // The opening read alone asks for no newer row.
  read: (sp, hop) => readSparkPlace(sp, hop, sp.get("newer") === "0"),
});

/**
 * ONE timeline read, whichever shape the URL asked for — the Aave V3 twin's own
 * rule, and `lib/aave-v3/position-page-data.ts` carries the argument in full:
 * the grouped answer REPLACES the flat window rather than arriving beside it,
 * and `grouped` is a boolean rather than an options object because `cache()`
 * keys on argument identity.
 *
 * `grouped` defaults to FALSE while a page load defaults to TRUE, and the two
 * are not in disagreement: the callers that omit it are the opengraph images,
 * which name ONE event and need it findable by id — a grouped answer carries
 * only the ungrouped events, so a card for an event inside a folder would fall
 * back to generic text. A page passes the URL's own answer explicitly.
 *
 * "place" is the grouped answer read by place where the backend can: the
 * position page's, whose list grows from it.
 */
export const loadSparkPositionTail = cache(async (wallet: string, shape: boolean | "place" = false) => {
  const tail = await readTail(wallet, shape);
  const status = tail.position?.status;
  // A closed account is told by its last life, which takes its every event: one
  // the older read holds whole opens on that read, so its words never change
  // under a reader.
  if (
    tail.place &&
    !tail.whole &&
    heldEvents(placeAnswerOf(tail.place)) < tail.place.totalEvents &&
    status &&
    status !== "open" &&
    tail.place.totalEvents <= TIMELINE_WINDOW_ROWS
  ) {
    const read = await readTail(wallet, true, tail.positions);
    if (read.events) return read;
  }
  return tail;
});

/** `positions`: the account's row, where a read before this one has it. */
async function readTail(
  wallet: string,
  shape: boolean | "place",
  positions: { data: SparkPositionSummary[] } | null = null,
) {
  const grouped = shape !== false;
  let tooLong = false;
  const tail = await loadPositionTail<
    { data: SparkPositionSummary[] },
    SparkTimelineResult | SparkGroupedTimelineResult | SparkOpeningPlace
  >({
    label: "spark",
    readPositions: async (baseUrl, headers) =>
      positions ??
      answerEnvelope<SparkPositionSummary>(
        await readSparkPositions(new URLSearchParams({ wallet, limit: "1" }), { baseUrl, headers }),
        "readSparkPositions",
        1,
      ),
    readTimeline: async (baseUrl, headers) => {
      const placed = shape === "place" ? await places.readOpening(wallet, { baseUrl, headers }) : null;
      tooLong = placed === "too long";
      if (placed && placed !== "too long") return placed;
      return answerTimeline<SparkTimelineResult | SparkGroupedTimelineResult>(
        await readSparkTimeline(
          new URLSearchParams(grouped ? { wallet, group: "1" } : { wallet, recent: String(TIMELINE_WINDOW_ROWS) }),
          { baseUrl, headers },
        ),
        "readSparkTimeline",
      );
    },
    readOpening: async (baseUrl, cutoffBlock, headers) =>
      answerBody(
        await readSparkOpeningBalance(new URLSearchParams({ wallet, cutoffBlock: String(cutoffBlock) }), {
          baseUrl,
          headers,
        }),
        "readSparkOpeningBalance",
      ) as TimelineOpeningBalance,
    hop: boxOnlyHop,
  });
  const place: SparkOpeningPlace | null = tail.timeline && "plan" in tail.timeline ? tail.timeline : null;
  return {
    ...tail,
    /** The timeline is the newest rows alone, because the history is too long
     *  for the backend to read by place. */
    tooLong,
    place,
    /** What the account held before the opening rows; null where the read by
     *  place did not say, or there is none. */
    earlier: place?.earlier ?? null,
    /** What each balance has moved since it last started from zero, on the same
     *  terms. */
    sinceZero: place?.sinceZero ?? null,
    /** The opening rows are the whole history; null where the read by place did
     *  not say. */
    whole: place?.whole ?? null,
    position: tail.positions?.data[0] ?? null,
    // The flag alone does not prove a grouped answer arrived — a backend that
    // predates the grouping answers the flat shape.
    grouped: tail.timeline && "grouped" in tail.timeline ? tail.timeline : null,
    // The lifetime interest per lane (decision 0033), from either shape.
    laneInterest: (tail.timeline as { laneInterest?: AaveLaneInterest[] | null } | null)?.laneInterest ?? null,
  };
}

/** What an event's page opens on: the newest rows, and where they do not hold
 *  the event, the rows round it as `place`. */
export const loadSparkEventTail = cache(async (wallet: string, grouped: boolean, eventId: string) => {
  if (isEmodeEventId(eventId)) {
    // The backend has no e-mode change: the page reads round one by its date,
    // among the newest rows.
    const hop = await boxOnlyHop();
    const [tail, place] = await Promise.all([
      loadSparkPositionTail(wallet, grouped),
      grouped && hop ? places.readOpening(wallet, hop) : null,
    ]);
    return { ...tail, place: place === "too long" ? null : place, event: null };
  }
  const tail = await loadSparkPositionTail(wallet, grouped);
  return withEventPlace(tail, eventId, await boxOnlyHop(), (hop) => places.readRoundEvent(wallet, hop, eventId));
});
