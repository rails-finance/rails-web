// Compound V2's position tail, read server-side. SERVER-ONLY — imported only
// from the position page's server component. The shape and the failure rules
// live in lib/shared/position-tail-page-data.ts.
//
// The live Comptroller read stays a client-side second wave: the risk surfaces
// it feeds simply stay unrendered when it fails, which is not a reason to make
// the document wait for a chain round trip.
//
// The three reads go to the BOX and run the proxy routes' shaping here, in the
// render (lib/compound-v2/proxy-reads.ts), in place of a fetch of each route.

import { cache } from "react";
import { loadPositionTail } from "@/lib/shared/position-tail-page-data";
import { boxOnlyHop, type SsrHop } from "@/lib/shared/listing-ssr";
import { answerBody, answerEnvelope, answerTimeline } from "@/lib/shared/proxy-answer";
import type { CompoundV2PositionsResult } from "@/lib/api/fetch-compound-v2-positions";
import type { CompoundV2GroupedTimelineResult } from "@/lib/api/fetch-compound-v2-timeline";
import type { CompoundV2TimelineResult } from "@/lib/sources/api/compound-v2-timeline";
import {
  readCompoundV2OpeningBalance,
  readCompoundV2Place,
  readCompoundV2Positions,
  readCompoundV2Timeline,
} from "@/lib/compound-v2/proxy-reads";
import { placeAnswerOf, type TimelinePlaceResult } from "@/lib/api/fetch-timeline-place";
import { cutAbove } from "@/lib/shared/timeline-place";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { TIMELINE_WINDOW_ROWS } from "@/lib/shared/timeline-opening-balance";

/** The newest rows of the whole history's grouping, and the block the opening
 *  balance ends at. */
type PlacedTail = TimelinePlaceResult & { cutoffBlock: number | null };

/** Rows the page opens on. */
const OPENING_ROWS = 60;
/** How long a backend found without the place route is not asked for it. */
const NO_PLACE_MS = 10 * 60_000;
let noPlaceUntil = 0;

/** The page's opening rows by place, or null where the backend does not serve
 *  them: it has no such route, the history is past the route's bound, or the
 *  read failed. The page then reads its newest rows the older way. */
async function readOpeningPlace(wallet: string, hop: SsrHop): Promise<PlacedTail | null> {
  if (Date.now() < noPlaceUntil) return null;
  try {
    const now = String(Math.floor(Date.now() / 1000));
    const answer = await readCompoundV2Place(
      new URLSearchParams({ wallet, at: now, older: String(OPENING_ROWS), newer: "0" }),
      hop,
    );
    if (!answer.ok) {
      if (answer.status === 404) noPlaceUntil = Date.now() + NO_PLACE_MS;
      return null;
    }
    const place = answerTimeline<TimelinePlaceResult>(answer, "readCompoundV2Place");
    const { rows, totalEvents } = placeAnswerOf(place);
    const cut = cutAbove(rows);
    // Older events and no block to divide them at: no opening balance can
    // state them.
    if (!cut && rows.length > 0 && rows[0].kind === "folder" && rows[0].folder.ordinalFirst > 1) return null;
    if (!cut && rows.length === 0 && totalEvents > 0) return null;
    return { ...place, cutoffBlock: cut?.cutoffBlock ?? null };
  } catch (err) {
    console.error("compound-v2-position-page-data: the place read failed; reading the newest rows", err);
    return null;
  }
}

/**
 * ONE timeline read, whichever shape the URL asked for — the SparkLend and
 * Aave V3 loaders' rule: the grouped answer REPLACES the flat window, and
 * `grouped` is a boolean because `cache()` keys on argument identity. It
 * defaults to FALSE for the callers that omit it, the opengraph images and the
 * event page, which name ONE event and need it findable by id; a grouped
 * answer carries only the ungrouped events. The page passes the URL's answer.
 * "place" is the grouped answer read by place where the backend can: the
 * position page's, whose list grows from it. The event page draws no list, and
 * its event has to be among the rows it opens on.
 */
export const loadCompoundV2PositionTail = cache(async (wallet: string, shape: boolean | "place" = false) => {
  const grouped = shape !== false;
  const tail = await loadPositionTail<
    CompoundV2PositionsResult,
    CompoundV2TimelineResult | CompoundV2GroupedTimelineResult | PlacedTail
  >({
    label: "compound-v2",
    readPositions: async (baseUrl, headers) =>
      answerEnvelope(
        await readCompoundV2Positions(new URLSearchParams({ wallet, limit: "1" }), { baseUrl, headers }),
        "readCompoundV2Positions",
        1,
      ),
    readTimeline: async (baseUrl, headers) =>
      (shape === "place" && (await readOpeningPlace(wallet, { baseUrl, headers }))) ||
      answerTimeline<CompoundV2TimelineResult | CompoundV2GroupedTimelineResult>(
        await readCompoundV2Timeline(
          new URLSearchParams(grouped ? { wallet, group: "1" } : { wallet, recent: String(TIMELINE_WINDOW_ROWS) }),
          { baseUrl, headers },
        ),
        "readCompoundV2Timeline",
      ),
    readOpening: async (baseUrl, cutoffBlock, headers) =>
      answerBody(
        await readCompoundV2OpeningBalance(new URLSearchParams({ wallet, cutoffBlock: String(cutoffBlock) }), {
          baseUrl,
          headers,
        }),
        "readCompoundV2OpeningBalance",
      ) as TimelineOpeningBalance,
    hop: boxOnlyHop,
  });
  return {
    ...tail,
    position: tail.positions?.data[0] ?? null,
    place: tail.timeline && "plan" in tail.timeline ? tail.timeline : null,
    // The flag alone does not prove a grouped answer arrived.
    grouped: tail.timeline && "grouped" in tail.timeline ? tail.timeline : null,
  };
});
