// Aave V3's position tail, read server-side. SERVER-ONLY — imported only from
// the position page's server component. The shape, the failure rules and why the
// windowed history's opening balance is read here live in
// lib/shared/position-tail-page-data.ts.
//
// V3 is one cross-collateralised account per (wallet, market), and the market is
// a query parameter — so it is part of this cache key, not an afterthought.
//
// The three reads go to the BOX and run the proxy routes' shaping here, in the
// render (lib/aave-v3/proxy-reads.ts), in place of a fetch of each route.

import type { AaveLaneInterest } from "@/lib/aave-v3/lane-interest";
import { isAaveV3Event } from "@/lib/shared/types/event-shape";
import { isEmodeEventId } from "@/lib/aave-v3/account-switches";
import { opensOnWholeLife, placeSeed, type AaveFamilyOpeningPlace } from "@/lib/aave-v3/family-place";
import { placeLoader, withEventPlace } from "@/lib/shared/timeline-place-load";
import { cache } from "react";
import { loadPositionTail } from "@/lib/shared/position-tail-page-data";
import { boxOnlyHop } from "@/lib/shared/listing-ssr";
import { answerBody, answerTimeline } from "@/lib/shared/proxy-answer";
import {
  readAaveV3OpeningBalance,
  readAaveV3Place,
  readAaveV3Positions,
  readAaveV3Timeline,
} from "@/lib/aave-v3/proxy-reads";
import type { AaveV3PositionRow } from "@/lib/api/fetch-aave-v3-positions";
import type { AaveV3TimelineResponse, AaveV3GroupedTimelineResponse } from "@/lib/api/fetch-aave-v3-timeline";
import { TIMELINE_WINDOW_ROWS, type TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import type { AaveV3MarketKey } from "@/lib/aave-v3/asset-catalog";

const places = placeLoader({
  label: "aave-v3-position-page-data",
  what: "readAaveV3Place",
  // The opening read alone asks for no newer row.
  read: (sp, hop) => readAaveV3Place(sp, hop, sp.get("newer") === "0"),
});

/**
 * ONE timeline read, whichever shape the URL asked for.
 *
 * The same history as ROWS (decision `0019`; the default, `?folders=0` opts out) — the
 * grouped answer is a REPLACEMENT for the flat window, never an addition to it:
 * it carries the ungrouped events, the row plan that puts the folders back
 * between them, and — since leg B — each folder's own flows, actor split and
 * day histogram, which is everything the page's whole-history reductions read.
 * So the grouped read is made HERE, in place of the flat one, rather than
 * client-side beside it, and the document the reader gets is server-rendered
 * either way.
 *
 * ⚠️ `shape` is a plain value and not an options object, because `cache()` keys
 * on argument identity: an object literal would be a fresh key on every call
 * and the page, its metadata and its share card would each make the whole read
 * again. Every call site within one request must pass the same value.
 *
 * ⚠️ It defaults to FALSE while a page load defaults to TRUE, and the two are
 * not in disagreement: the callers that omit it are the opengraph images, which
 * name ONE event and need it findable by id — a grouped answer carries only the
 * ungrouped events, so a card for an event inside a folder would fall back to
 * generic text. A page passes the URL's own answer explicitly.
 *
 * "place" is the grouped answer read by place where the backend can: the
 * position page's, whose list grows from it.
 */
export const loadAaveV3PositionTail = cache(
  async (wallet: string, market: AaveV3MarketKey, shape: boolean | "place" = false) => {
    const tail = await readTail(wallet, market, shape);
    if (opensOnWholeLife(tail, tail.position?.status)) {
      const read = await readTail(wallet, market, true, tail.positions);
      if (read.events) return read;
    }
    return tail;
  },
);

/** `positions`: the account's row, where a read before this one has it. */
async function readTail(
  wallet: string,
  market: AaveV3MarketKey,
  shape: boolean | "place",
  positions: { rows: AaveV3PositionRow[] } | null = null,
) {
  const grouped = shape !== false;
  let tooLong = false;
  const tail = await loadPositionTail<
    { rows: AaveV3PositionRow[] },
    AaveV3TimelineResponse | AaveV3GroupedTimelineResponse | AaveFamilyOpeningPlace
  >({
    label: "aave-v3",
    readPositions: async (baseUrl, headers) =>
      positions ??
      (answerBody(
        await readAaveV3Positions(new URLSearchParams({ wallet, market, limit: "1" }), { baseUrl, headers }),
        "readAaveV3Positions",
      ) as { rows: AaveV3PositionRow[] }),
    readTimeline: async (baseUrl, headers) => {
      const placed = shape === "place" ? await places.readOpening({ wallet, market }, { baseUrl, headers }) : null;
      tooLong = placed === "too long";
      if (placed && placed !== "too long") return placed;
      return answerTimeline<AaveV3TimelineResponse | AaveV3GroupedTimelineResponse>(
        await readAaveV3Timeline(
          new URLSearchParams(
            grouped ? { wallet, market, group: "1" } : { wallet, market, recent: String(TIMELINE_WINDOW_ROWS) },
          ),
          { baseUrl, headers },
        ),
        "readAaveV3Timeline",
      );
    },
    readOpening: async (baseUrl, cutoffBlock, headers) =>
      answerBody(
        await readAaveV3OpeningBalance(new URLSearchParams({ wallet, market, cutoffBlock: String(cutoffBlock) }), {
          baseUrl,
          headers,
        }),
        "readAaveV3OpeningBalance",
      ) as TimelineOpeningBalance,
    hop: boxOnlyHop,
  });
  return {
    ...tail,
    /** The timeline is the newest rows alone, because the history is too long
     *  for the backend to read by place. */
    tooLong,
    ...placeSeed(tail.timeline),
    position: tail.positions?.rows[0] ?? null,
    // Only a GROUPED read carries a row plan, and the flag alone does not
    // prove one arrived — a backend that predates the grouping answers the
    // flat shape, which this narrowing refuses rather than half-reads.
    grouped: tail.timeline && "grouped" in tail.timeline ? tail.timeline : null,
    // The lifetime interest per lane (decision 0033), from either shape.
    laneInterest: (tail.timeline as { laneInterest?: AaveLaneInterest[] | null } | null)?.laneInterest ?? null,
  };
}

/** What an event's page opens on: the newest rows, and where they do not hold
 *  the event, the rows round it as `place`. */
export const loadAaveV3EventTail = cache(
  async (wallet: string, market: AaveV3MarketKey, grouped: boolean, eventId: string) => {
    if (isEmodeEventId(eventId)) {
      // The backend has no e-mode change: the page reads round one by its date,
      // among the newest rows.
      const hop = await boxOnlyHop();
      const [tail, place] = await Promise.all([
        loadAaveV3PositionTail(wallet, market, grouped),
        grouped && hop ? places.readOpening({ wallet, market }, hop) : null,
      ]);
      const tooLong = place === "too long";
      return { ...tail, place: tooLong ? null : place, tooLong, event: null };
    }
    const tail = await loadAaveV3PositionTail(wallet, market, grouped);
    return withEventPlace(
      tail,
      eventId,
      await boxOnlyHop(),
      (hop) => places.readRoundEvent({ wallet, market }, hop, eventId),
      // A swap also answers to its second leg's id.
      (e) => isAaveV3Event(e) && e.context.data.swap?.receivedEventKey === eventId,
    );
  },
);
