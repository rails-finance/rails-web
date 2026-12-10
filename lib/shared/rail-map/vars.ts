// The rail maps' colour properties (rail-map.tsx, rail-one-map.tsx), as
// Tailwind classes, apart from the maps' components so a still imports them
// without either map.

/** The flows', loop's and idle colours, light then dark (the values
 *  RAIL_LANE, RAIL_LOOP, RAIL_IDLE, RAIL_IDLE_TEXT and RAIL_ROUTER_HOVER in
 *  lib/shared/rail-map/layout.ts, which the contrast tests read). The idle
 *  neutral is the house rb step: rb-400 light, rb-500 dark. */
export const VARS = [
  "[--rail-lane:#6A9A7B] dark:[--rail-lane:#7FAF91]",
  "[--rail-lane-text:#4F7D60] dark:[--rail-lane-text:#8FA597]",
  "[--rail-loop:#2B303B] dark:[--rail-loop:#E6E9EF]",
  "[--rail-lane-bg:#e3ece6] dark:[--rail-lane-bg:#1E2823]",
  "[--rail-idle:#d5dae1] dark:[--rail-idle:#353B47]",
  "[--rail-idle-station:#c3c9d2] dark:[--rail-idle-station:#3A414C]",
  "[--rail-idle-text:var(--color-rb-500)] dark:[--rail-idle-text:#7A89A3]",
  "[--rail-router-hover:#7E7074] dark:[--rail-router-hover:#8E9BB1]",
  // A third party's footpath and station (decision 0075): the timeline's
  // party pink, as its party chips' text takes it.
  "[--rail-party:var(--color-pink-700)] dark:[--rail-party:var(--color-pink-400)]",
].join(" ");

/** Another address's act on a position (ui-jobs 986): its count's ink,
 *  RAIL_HIT_INK. Set on a map that draws one, and on the map's modals. */
export const HIT_VARS = [
  "[--rail-hit-caution:#C2410C] dark:[--rail-hit-caution:#FB923C]",
  "[--rail-hit-critical:#E7000B] dark:[--rail-hit-critical:#FF6467]",
].join(" ");

/** Both sets, for a surface that draws the map's pop-up bodies outside it
 *  (the Liquity V2 one map's sheets, ui-jobs 997). */
export const RAIL_MAP_VARS = `${VARS} ${HIT_VARS}`;
