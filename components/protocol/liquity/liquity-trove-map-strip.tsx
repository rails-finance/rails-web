"use client";

// A Trove's map strip (ui-jobs 987): the shared position strip
// (components/shared/rail-map/position-map-strip.tsx) on Liquity V2's one
// map (lib/liquity-v2/rail-one-map.ts), cropped to the Trove's branch band,
// a phone's thumbnail on its Troves station, the Trove's parts lit
// (lib/liquity-v2/trove-map-strip.ts, from the owner's wallet answer until a
// per-Trove answer is served).

import { useMemo } from "react";
import { PositionMapStrip, PositionMapStripReading } from "@/components/shared/rail-map/position-map-strip";
import { liquityOneLights } from "@/components/protocol/liquity/liquity-one-map";
import { LIQUITY_V2_RAIL, LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import { liquityOneMapState, liquityOneMapView } from "@/lib/liquity-v2/rail-one-map";
import type { LiquityTroveStrip } from "@/lib/liquity-v2/trove-map-strip";

export function LiquityTroveMapStrip({ data }: { data: Promise<LiquityTroveStrip | null> }) {
  return <PositionMapStripReading data={data}>{(d) => <Drawn strip={d} />}</PositionMapStripReading>;
}

function Drawn({ strip }: { strip: LiquityTroveStrip }) {
  const cfg = LIQUITY_V2_RAIL_CONFIG;
  const view = useMemo(
    () => liquityOneMapView(cfg, liquityOneMapState(cfg, strip.model, strip.unserved)),
    [cfg, strip.model, strip.unserved],
  );
  const lights = useMemo(() => liquityOneLights(view), [view]);
  return (
    <PositionMapStrip
      view={view}
      focus={{ groups: [strip.branch], station: `station:troves:${strip.branch}` }}
      marked={strip.marked}
      lights={lights}
      {...(strip.owner ? { holder: { address: strip.owner, protocol: "liquity", protocolName: cfg.protocol } } : {})}
      href={strip.href}
      label={LIQUITY_V2_RAIL.words.mapLabel}
      linkLabel="Open the Liquity V2 map with this Trove lit"
      anatomy="O13.22"
    />
  );
}
