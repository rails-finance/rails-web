"use client";

// The first view's map row (ui-jobs 1028, 1033): the drawing at the left
// under its heading, the round button to the full map (or the expanded
// view) at its corner, and at the right the side panel under its heading,
// the position's activity (`chosen`) or why there is none.

import Link from "next/link";
import { type ReactNode, type RefObject } from "react";
import { Maximize } from "lucide-react";
import { FIRST_VIEW, HOVER_ROW } from "@/lib/shared/ui-grammar";
import { Tipped } from "@/components/shared/first-view/first-view";

/** The family's words on the map row. */
export interface FirstViewMapWords {
  /** The "Activity map" heading's tip. */
  mapTip: string;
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
   *  following `mapHref` (ui-jobs 1028); a modified click still follows it. */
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
  return (
    // The two headings on one line over the map and the panel, which share
    // its top and foot (Miles, 15 Dec 2026); stacked, the panel under the
    // map.
    <div className={`grid grid-cols-1 gap-x-12 pt-4 ${FIRST_VIEW.mapSplit}`}>
      <h2 className={`${FIRST_VIEW.mapRowHeading} mb-3 md:col-start-1 md:row-start-1`}>
        <Tipped tip={words.mapTip} label="Activity map">
          Activity map
        </Tipped>
      </h2>
      <div className="min-w-0 md:col-start-1 md:row-start-2">
        <div className={`relative ${HOVER_ROW}`} data-first-view-map="">
          {drawing}
          {mapHref && (
            <Link
              ref={expand?.ref}
              href={mapHref}
              onClick={(e) => {
                if (!expand || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                expand.onExpand();
              }}
              aria-label={words.fullMap}
              title="Open the full map"
              data-hover-tool=""
              // Stacked, centred in its own row under the map (Miles, 14 Dec
              // 2026); beside the list, on the map's foot at its right.
              className="mx-auto mt-4 flex size-11 items-center justify-center rounded-full bg-black text-white ring-1 ring-rb-700 hover:bg-rb-900 focus-ring md:absolute md:-bottom-5 md:right-4 md:mt-0"
            >
              <Maximize className="size-5" aria-hidden />
            </Link>
          )}
        </div>
      </div>
      {chosenHeading && (
        <h3
          className={`${FIRST_VIEW.mapRowHeading} mb-3 mt-8 md:col-start-2 md:row-start-1 md:mt-0`}
          data-first-view-lines-heading=""
        >
          {chosenHeading}
        </h3>
      )}
      <div
        className={`flex flex-col md:col-start-2 md:row-start-2 ${chosenHeading ? "" : "mt-8 md:mt-0"}`}
        data-first-view-map-panel=""
        aria-live="polite"
      >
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
