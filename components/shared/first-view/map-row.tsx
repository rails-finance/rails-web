"use client";

// The first view's map row: the drawing at the left
// under its heading, the round button to the full map (or the expanded
// view) at its corner, and at the right the side panel under its heading,
// the position's activity (`chosen`) or why there is none.

import Link from "next/link";
import { type ReactNode, type RefObject } from "react";
import { Maximize } from "lucide-react";
import { FIRST_VIEW } from "@/lib/shared/ui-grammar";
import { RAIL_LAYER_ON } from "@/lib/shared/rail-map/layer";
import { Tipped } from "@/components/shared/first-view/first-view";

/** The panel heading's height inside the map's, in px
 *  (`FIRST_VIEW.panelHeading`: a 20px line and its 12px margin). */
const PANEL_HEAD_PX = 32;

/** The room the panel's list has beside a map `mapH` tall: the map's
 *  height less the panel's heading; null stacked. */
export function firstViewPanelRoom(mapH: number | null): number | null {
  return mapH == null ? null : Math.max(0, mapH - PANEL_HEAD_PX);
}

/** The map row's words every family shares unless it names its own. */
export const FIRST_VIEW_MAP_DEFAULTS = {
  mapHeading: "Activity map",
  openMap: "Open the full map",
} as const;

/** The family's words on the map row. */
export interface FirstViewMapWords {
  /** The map's heading (`FIRST_VIEW_MAP_DEFAULTS.mapHeading` unset). */
  mapHeading?: string;
  /** The map's heading's tip. */
  mapTip: string;
  /** The round button's tooltip (`FIRST_VIEW_MAP_DEFAULTS.openMap` unset). */
  openMap?: string;
  /** The round button's name. */
  fullMap: string;
  /** The panel's words where the page holds no read of the position. */
  unread: string;
}

export function FirstViewMapRow({
  drawing,
  chosen,
  chosenHeading,
  mapHref,
  expand,
  words,
}: {
  drawing: ReactNode;
  chosen: ReactNode;
  /** The side panel's heading, level with the map's. */
  chosenHeading?: ReactNode;
  mapHref: string | null;
  /** The round button opens the expanded view over the page in place of
   *  following `mapHref`; a modified click still follows it. */
  expand?: { ref: RefObject<HTMLAnchorElement | null>; onExpand: () => void };
  words: FirstViewMapWords;
}) {
  // With no drawing (a family with no map, or a map not read) the row is
  // the panel alone, under its own heading: no "Activity map" over an empty
  // column.
  if (drawing == null) {
    return (
      <div className="max-w-md pt-4" data-first-view-map-row-alone="">
        {chosenHeading && (
          <h2 className={`${FIRST_VIEW.mapRowHeading} mb-3`} data-first-view-lines-heading="">
            {chosenHeading}
          </h2>
        )}
        <div className="flex flex-col" data-first-view-map-panel="" data-alone="" aria-live="polite">
          {chosen ? (
            <div className="flex-1" data-first-view-chosen="">
              {chosen}
            </div>
          ) : (
            <p className="text-[15px] leading-7 text-rb-500">{words.unread}</p>
          )}
        </div>
      </div>
    );
  }
  const mapHeading = words.mapHeading ?? FIRST_VIEW_MAP_DEFAULTS.mapHeading;
  return (
    // The map's heading over the map and the panel, which share its top and
    // foot; the panel's heading inside it, level with the map's top, as the
    // list filters by what is pressed on the map (Miles, 17 Dec 2026);
    // stacked, the panel under the map.
    <div className={`grid grid-cols-1 gap-x-12 pt-4 ${FIRST_VIEW.mapSplit}`}>
      <h2 className={`${FIRST_VIEW.mapRowHeading} mb-3 split:col-span-2 split:row-start-1`}>
        <Tipped tip={words.mapTip} label={mapHeading}>
          {mapHeading}
        </Tipped>
      </h2>
      <div className="min-w-0 split:col-start-1 split:row-start-2">
        <div className="relative" data-first-view-map="">
          {drawing}
          {/* The round button opens the full map over the page; it goes while
              that layer is off (`RAIL_LAYER_ON`). */}
          {mapHref && (!expand || RAIL_LAYER_ON) && (
            <Link
              ref={expand?.ref}
              href={mapHref}
              onClick={(e) => {
                if (!expand || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                expand.onExpand();
              }}
              aria-label={words.fullMap}
              title={words.openMap ?? FIRST_VIEW_MAP_DEFAULTS.openMap}
              className={FIRST_VIEW.mapExpand}
            >
              <Maximize className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      </div>
      <div className="mt-8 flex flex-col split:col-start-2 split:row-start-2 split:mt-0">
        {chosenHeading && (
          <h3 className={FIRST_VIEW.panelHeading} data-first-view-lines-heading="">
            {chosenHeading}
          </h3>
        )}
        <div className="flex flex-1 flex-col" data-first-view-map-panel="" aria-live="polite">
          {chosen ? (
            <div className="flex-1" data-first-view-chosen="">
              {chosen}
            </div>
          ) : (
            <p className="text-[15px] leading-7 text-rb-500">{words.unread}</p>
          )}
        </div>
      </div>
    </div>
  );
}
