"use client";

// A Trove's map strip (ui-jobs 987): the shared position strip
// (components/shared/rail-map/position-map-strip.tsx) on Liquity V2's one
// map, framed on the holder's junction, the Trove's parts lit
// (lib/liquity-v2/trove-map-strip.ts, from the holder's wallet answer until a
// per-Trove answer is served). The server sends the still's view cut to its
// crop; the layer reads the map on open.

import dynamic from "next/dynamic";
import { useMemo } from "react";
import { PositionMapStrip, PositionMapStripReading } from "@/components/shared/rail-map/position-map-strip";
import { RailMapLayer, RailMapLayerWaiting } from "@/components/shared/rail-map/position-map-layer";
import { liquityOneLights } from "@/lib/liquity-v2/rail-one-lights";
import type { LiquityTroveStrip } from "@/lib/liquity-v2/trove-map-strip";

// The full map's code, fetched on the strip's press or just before it.
const loadLayer = () => import("@/components/protocol/liquity/liquity-trove-map-layer");
const Layer = dynamic(loadLayer, { ssr: false, loading: () => <RailMapLayerWaiting /> });

export function LiquityTroveMapStrip({ data }: { data: Promise<LiquityTroveStrip | null> }) {
  return <PositionMapStripReading data={data}>{(d) => <Drawn strip={d} />}</PositionMapStripReading>;
}

function Drawn({ strip }: { strip: LiquityTroveStrip }) {
  const lights = useMemo(() => liquityOneLights(strip.still), [strip.still]);
  return (
    <PositionMapStrip
      view={strip.still}
      focus={{ groups: [strip.branch], station: `station:troves:${strip.branch}` }}
      marked={strip.marked}
      lights={lights}
      holder={{ address: strip.owner, protocol: "liquity", protocolName: strip.protocolName }}
      href={strip.href}
      label={strip.label}
      linkLabel="Open the Liquity V2 map with this Trove lit"
      anatomy="O13.22"
      layer={{
        preload: () => void loadLayer(),
        render: (close: () => void) => (
          <RailMapLayer label={strip.label} onClose={close}>
            <Layer strip={strip} onClose={close} />
          </RailMapLayer>
        ),
      }}
    />
  );
}
