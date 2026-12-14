"use client";

// The Trove's own map on the Trove page's first view (ui-jobs 1028): Liquity
// V2's one map cut to the Trove's branch, as ui-jobs 1027 drew one Aave
// market, drawn whole at the slot's width with the Trove's parts lit. A press
// on a line chooses it; the side panel beside the map says what it is, in
// the full map's words (`Chosen`). The deeper mechanics stay on the full
// map, which the round button opens.

import { useEffect, useMemo, useRef, useState } from "react";
import { RailOneStill } from "@/components/shared/rail-map/rail-one-drawing";
import { PositionMapStripReading } from "@/components/shared/rail-map/position-map-strip";
import { railStripPlace, railStripWhole } from "@/lib/shared/rail-map/strip";
import { LIQUITY_V2_RAIL, LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import { liquityOneMapState, liquityOneMapView } from "@/lib/liquity-v2/rail-one-map";
import { liquityOneLights } from "@/lib/liquity-v2/rail-one-lights";
import type { LiquityTroveOne } from "@/lib/liquity-v2/trove-map-strip";
import { Chosen } from "@/components/protocol/liquity/liquity-one-map";
import { FirstViewMapRow } from "@/components/trove/TroveFirstView";

/** A phone's height for the whole branch: it scrolls past, it does not pan. */
const PHONE_GUESS = 360;

export function LiquityTroveOneMap({ data }: { data: Promise<LiquityTroveOne | null> }) {
  return <PositionMapStripReading data={data}>{(d) => <Drawn one={d} />}</PositionMapStripReading>;
}

function Drawn({ one }: { one: LiquityTroveOne }) {
  const cfg = useMemo(
    () => ({
      ...LIQUITY_V2_RAIL_CONFIG,
      branches: LIQUITY_V2_RAIL_CONFIG.branches.filter((b) => b.key === one.branch),
    }),
    [one.branch],
  );
  const view = useMemo(
    () => liquityOneMapView(cfg, liquityOneMapState(cfg, one.model, one.unserved), { bar: true, trove: true }),
    [cfg, one.model, one.unserved],
  );
  const lights = useMemo(() => liquityOneLights(view), [view]);
  const [sel, setSel] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const wide = railStripWhole(view.size, width);
  const phone = railStripWhole(view.size, width ?? PHONE_GUESS);
  return (
    <FirstViewMapRow
      mapHref={one.href}
      chosen={sel ? <Chosen sel={sel} model={one.model} view={view} /> : null}
      onClear={sel ? () => setSel(null) : undefined}
      drawing={
        <div ref={box} data-first-view-one-map={one.branch}>
          <RailOneStill
            view={view}
            crops={{
              phone: { ...phone.crop, place: railStripPlace(view.size, phone.crop, phone.h), h: phone.h },
              wide: { ...wide.crop, place: railStripPlace(view.size, wide.crop, wide.h), h: wide.h },
            }}
            marked={one.marked}
            lights={lights}
            holder={{ address: one.owner, protocol: "liquity", protocolName: LIQUITY_V2_RAIL_CONFIG.protocol }}
            label={LIQUITY_V2_RAIL.words.mapLabel}
            bright={[one.branch]}
            pick={{ sel, choose: setSel, inert: ["lane:gas-comp"] }}
          />
        </div>
      }
    />
  );
}
