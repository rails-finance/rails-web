"use client";

// An event page's rail map (ui-jobs 947): under the event's panel, the map
// drawn for its transaction, the `?tx=` view of the map page embedded
// (components/shared/rail-map/rail-map.tsx in its embed mode) on the view of
// the group its routes sit in (`railEmbedGroup`). As on the map page's
// `?tx=` view, the address's whole map draws under a sheet in the panel's
// colour (ui-jobs 954), and the transaction's routes, their stations, the
// flows it moved value along and the loop draw above it. A link above it
// opens that view on the map page. The section stands alone:
// a read that failed, an answer under the gap rules or a transaction the
// answer does not hold says so in a line, and a drawing that throws says
// the same, so the event page around it always renders.

import { Component, Suspense, type ReactNode } from "react";
import Link from "next/link";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { INLINE_LINK, SECTION_HEADING } from "@/lib/shared/ui-grammar";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import { railEmbedGroup, railMapQueryHref, railTxNotice } from "@/lib/shared/rail-map/tx";
import type { RailFamily } from "@/lib/shared/rail-map/family";
import type { RailModel } from "@/lib/shared/rail-map/types";

// check:prov reads this.
const PROV_EXEMPT =
  "a page section: its chain figures render inside the rail map's pop-ups (RailMap), which hold their receipts";

/** What the server read for the event's transaction. */
export type RailEventMapState = { kind: "ok"; model: RailModel } | { kind: "unread" };

/** The line in the map's place where the read failed. */
export const RAIL_EVENT_MAP_UNREAD = "The index did not answer for this map. Reload to try again.";

/** A drawing that throws leaves the line in its place. */
class Fallback extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Line text={RAIL_EVENT_MAP_UNREAD} kind="failed" /> : this.props.children;
  }
}

function Line({ text, kind }: { text: string; kind: string }) {
  return (
    <p className="mt-1 text-sm leading-relaxed text-rb-500" data-rail-event-map-line={kind}>
      {text}
    </p>
  );
}

/** The section, inside the boundary: a throw anywhere in it leaves the
 *  line in its place. */
export function RailEventMap<F extends RailFamily<never>>(props: Parameters<typeof EventMap<F>>[0]) {
  return (
    <Fallback>
      {/* On the server a throw falls back to the client's render, where the
          boundary catches it. */}
      <Suspense fallback={null}>
        <EventMap {...props} />
      </Suspense>
    </Fallback>
  );
}

function EventMap<F extends RailFamily<never>>({
  family: f,
  state,
  tx,
  address,
  mapPath,
  title,
  preferred = null,
  openHref,
}: {
  family: F;
  state: RailEventMapState;
  /** The event's transaction, lower-cased. */
  tx: string;
  address: string;
  /** The address's map page. */
  mapPath: string;
  /** The section's heading: "Liquity V2 map". */
  title: string;
  /** The page's group (a Liquity branch), where the transaction's routes
   *  leave the choice open. */
  preferred?: string | null;
  /** Where the map's links lead, for a family whose map page has no group
   *  maps (Liquity V2's one map, ui-jobs 997); else the page's group map. */
  openHref?: string;
}) {
  const family = f as unknown as RailFamily;
  const registry = useReceiptRegistry();
  const model = state.kind === "ok" ? state.model : null;
  const group = model?.tx ? railEmbedGroup(model.routes, preferred) : preferred;
  const href = (g: string | null) => openHref ?? railMapQueryHref(mapPath, g, tx, family.groupParam);
  const body =
    state.kind === "unread" || !model ? (
      <Line text={RAIL_EVENT_MAP_UNREAD} kind="unread" />
    ) : model.gap != null ? (
      <Line text={railGapLine(model.gap)} kind={model.gap} />
    ) : !model.tx ? (
      <Line text={railTxNotice(null, true)} kind="not-read" />
    ) : (
      <div className="mt-2">
        <Fallback>
          <Suspense fallback={null}>
            <RailMap family={f} model={model} address={address} embed={{ group, href }} />
          </Suspense>
        </Fallback>
      </div>
    );
  return (
    <ProvReceiptsScope registry={registry}>
      <section
        data-rail-event-map={tx}
        data-prov-scope="rail-event-map"
        data-anatomy="O13.6"
        aria-labelledby="rail-event-map-heading"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="rail-event-map-heading" className={`${SECTION_HEADING} text-rb-500`}>
            {title}
          </h2>
          <Link href={href(group)} prefetch={false} className={`text-sm ${INLINE_LINK}`} data-rail-event-map-open="">
            full map →
          </Link>
        </div>
        {body}
      </section>
    </ProvReceiptsScope>
  );
}
