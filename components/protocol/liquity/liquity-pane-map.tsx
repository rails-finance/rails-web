"use client";

// The Map tab of a Trove's page (components/shared/event-pane.tsx): the
// Trove's window on Liquity V2's CDP shape map, as the first view cuts it out
// (liquity-trove-one-map.tsx), a still picture. The lines the
// events at the reading line moved on are lit, so it changes with the scroll.
// The model reads once, when the tab first opens (app/api/liquity-v2/map-layer).

import { useEffect, useMemo, useState } from "react";
import { useEventPaneState } from "@/components/shared/event-pane";
import { RailShapeWindowStill } from "@/components/shared/rail-map/rail-shape-window";
import { useTroveLayout, type TroveLineEvent } from "@/components/protocol/liquity/liquity-trove-one-map";
import { LIQUITY_V2_RAIL, LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import type { LiquityTroveLayer } from "@/lib/liquity-v2/trove-map-strip";

/** Reads by address, kept while the page stands; a failed one is asked again
 *  when the tab next opens. */
const reads = new Map<string, Promise<LiquityTroveLayer | null>>();

function readLayer(url: string): Promise<LiquityTroveLayer | null> {
  let p = reads.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? (r.json() as Promise<LiquityTroveLayer>) : null))
      .catch(() => null);
    void p.then((v) => v == null && reads.delete(url));
    reads.set(url, p);
  }
  return p;
}

export function LiquityPaneMap({
  owner,
  branch,
  troveId,
  fixture,
  events,
}: {
  owner: string;
  branch: string;
  troveId: string;
  fixture: string | null;
  /** The Trove's events with the lines each moved on. */
  events: readonly TroveLineEvent[];
}) {
  const url = `/api/liquity-v2/map-layer?${new URLSearchParams({ owner, branch, trove: troveId, ...(fixture ? { fixture } : {}) })}`;
  const [read, setRead] = useState<{ url: string; layer: LiquityTroveLayer | null } | null>(null);
  useEffect(() => {
    let live = true;
    void readLayer(url).then((layer) => live && setRead({ url, layer }));
    return () => {
      live = false;
    };
  }, [url]);
  if (read?.url !== url) return <p className="py-6 text-sm text-rb-500">Reading the map…</p>;
  if (!read.layer) return <p className="py-6 text-sm text-rb-500">The map could not be read. Reload to try again.</p>;
  return <Drawn layer={read.layer} owner={owner} events={events} />;
}

function Drawn({
  layer,
  owner,
  events,
}: {
  layer: LiquityTroveLayer;
  owner: string;
  events: readonly TroveLineEvent[];
}) {
  const layout = useTroveLayout(layer);
  const at = useEventPaneState((s) => s.events);
  const linesOf = useMemo(() => new Map(events.map((e) => [e.id, e.lines])), [events]);
  const lit = useMemo(
    () => [...new Set([`station:position:${layer.branch}`, ...at.flatMap((id) => linesOf.get(id) ?? [])])],
    [at, linesOf, layer.branch],
  );
  return (
    <div data-pane-map="">
      <RailShapeWindowStill
        layout={layout}
        id={`position:${layer.branch}`}
        marked={lit}
        holder={{ address: owner, protocol: "liquity", protocolName: LIQUITY_V2_RAIL_CONFIG.protocol }}
        label={LIQUITY_V2_RAIL.words.mapLabel}
      />
    </div>
  );
}
