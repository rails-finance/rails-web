"use client";

// The position map strip (ui-jobs 987, standard rows S280 and S281): on a
// position page, a shallow still of the family's one map, cropped hard to
// the position's group, the position's routes lit and the rest muted; a
// thumbnail on the position's station on a phone. One press opens the full
// map page focused on the group with the position lit; pop-ups, counts and
// zoom stay there. No panel and no tab. A family hands it its one map's
// view, what a selection lights, and the crop's groups and station
// (lib/shared/rail-map/strip.ts); a pooled account's strip shows its first
// band and says how many more the map holds.

import Link from "next/link";
import { Suspense, use, type ReactNode } from "react";
import { RailOneStill } from "@/components/shared/rail-map/rail-one-map";
import type { RailOneMapView } from "@/lib/shared/rail-map/one-map";
import {
  RAIL_STRIP,
  railStripBands,
  railStripPhone,
  railStripPlace,
  railStripView,
  railStripWide,
  type RailStripFocus,
} from "@/lib/shared/rail-map/strip";

/** Where a position page draws the strip: above its card, above Lifetime
 *  flows (Miles, 9 Dec 2026: "map above flows"), or above the timeline. The
 *  one line to change to move it on every family's page. */
export type PositionMapStripSlot = "above-card" | "above-flows" | "above-timeline";
export const POSITION_MAP_STRIP_AT: PositionMapStripSlot = "above-flows";

/** The strip where the page's slot is the strip's place, else nothing.
 *  Each page puts one at each slot. */
export function PositionMapStripSlotAt({ at, strip }: { at: PositionMapStripSlot; strip?: ReactNode }) {
  return at === POSITION_MAP_STRIP_AT && strip ? <>{strip}</> : null;
}

/** The strip's room while its answer reads, so the page does not jump:
 *  RAIL_STRIP's heights, phone then wide. */
function StripRoom() {
  return <div className="h-[136px] md:h-[184px]" aria-hidden="true" data-position-map-strip="reading" />;
}

/** A family's strip reads its answer apart from the page: `data` resolves
 *  to what it draws, or null where there is no map to show. */
export function PositionMapStripReading<T>({
  data,
  children,
}: {
  data: Promise<T | null>;
  children: (d: T) => ReactNode;
}) {
  return (
    <Suspense fallback={<StripRoom />}>
      <Resolved data={data}>{children}</Resolved>
    </Suspense>
  );
}

function Resolved<T>({ data, children }: { data: Promise<T | null>; children: (d: T) => ReactNode }) {
  const d = use(data);
  return d == null ? null : <>{children(d)}</>;
}

export function PositionMapStrip({
  view,
  focus,
  marked,
  lights,
  holder,
  href,
  label,
  linkLabel,
  maxBands = 1,
  anatomy,
}: {
  /** The family's one map. */
  view: RailOneMapView;
  /** The position's groups and station. */
  focus: RailStripFocus;
  /** The position's parts, lit. */
  marked: readonly string[];
  lights?: (sel: string, part: string) => boolean;
  holder?: { address: string; protocol: string; protocolName: string };
  /** The full map, focused on the group with the position lit. */
  href: string;
  /** The map's name for a screen reader ("Liquity V2 rail map"). */
  label: string;
  /** The link's words: "Open the Liquity V2 map with this Trove lit". */
  linkLabel: string;
  /** The bands shown before "N more on the map" (a pooled account's). */
  maxBands?: number;
  anatomy: string;
}) {
  const still = railStripView(view);
  const { shown, more } = railStripBands(view, focus.groups, maxBands);
  const wide = railStripWide(view, shown);
  const phone = railStripPhone(view, focus.station, shown);
  const W = RAIL_STRIP.wide.h;
  const P = RAIL_STRIP.phone.h;
  return (
    <Link
      href={href}
      aria-label={more > 0 ? `${linkLabel}; ${more} more on the map` : linkLabel}
      className="group relative block cursor-pointer overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rail-loop)]"
      data-position-map-strip=""
      data-anatomy={anatomy}
      data-prov-exempt="a still of the map with no figures; its counts stay on the full map"
    >
      <div className="md:hidden" data-position-map-strip-crop="phone">
        <RailOneStill
          view={still}
          crop={phone}
          place={railStripPlace(view.size, phone, P)}
          h={P}
          marked={marked}
          lights={lights}
          holder={holder}
          label={label}
        />
      </div>
      <div className="hidden md:block" data-position-map-strip-crop="wide">
        <RailOneStill
          view={still}
          crop={wide}
          place={railStripPlace(view.size, wide, W)}
          h={W}
          marked={marked}
          lights={lights}
          holder={holder}
          label={label}
        />
      </div>
      {more > 0 && (
        <span
          className="pointer-events-none absolute bottom-2 right-3 rounded-full bg-[var(--surface-overlay)] px-2 py-0.5 text-xs text-rb-500 shadow-sm group-hover:text-foreground"
          data-position-map-strip-more={more}
        >
          {more} more on the map
        </span>
      )}
    </Link>
  );
}
