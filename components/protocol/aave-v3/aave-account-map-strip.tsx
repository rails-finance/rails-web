"use client";

// An Aave V3 account's map strip (ui-jobs 987, standard row S281): the
// shared position strip (components/shared/rail-map/position-map-strip.tsx)
// on the Aave V3 one map (lib/aave-v3/rail-one-map.ts). The account is the
// position, so the strip is the market's map, cropped to the first reserve
// it holds now, "N more on the map" past it, and every reserve it holds lit;
// a phone's thumbnail on that reserve's Supply station. The reserves held
// now are the position's; until the position reads, those the address used
// in the market.

import dynamic from "next/dynamic";
import { useMemo } from "react";
import { PositionMapStrip, PositionMapStripReading } from "@/components/shared/rail-map/position-map-strip";
import { RailMapLayer, RailMapLayerWaiting } from "@/components/shared/rail-map/position-map-layer";
import { aaveOneLights } from "@/lib/aave-v3/rail-one-lights";
import { AAVE_MAP_LIT_PARAM, aaveV3MapHref } from "@/lib/aave-v3/map-routes";
import { aaveOneMapView, type AaveOneMapState } from "@/lib/aave-v3/rail-one-map";
import { railStripGroupParts } from "@/lib/shared/rail-map/strip";
import type { AaveAccountStrip } from "@/lib/aave-v3/account-map-strip-load";

/** The bands the strip crops to and lights: the market's reserves held now
 *  that the map draws a band for, else the ones the address used there,
 *  else the market's band of reserves it never used. */
export function aaveAccountStripGroups(one: AaveOneMapState, market: string, held: readonly string[] | null): string[] {
  const inMarket = one.reserves.filter((r) => r.market === market && one.used[r.key]);
  const now = held ? inMarket.filter((r) => held.includes(r.address.toLowerCase())) : [];
  const keys = (now.length > 0 ? now : inMarket).map((r) => r.key);
  return keys.length > 0 ? keys : [`other-${market}`];
}

// The full map's code, fetched on the strip's press or just before it.
const loadLayer = () => import("@/components/protocol/aave-v3/aave-account-map-layer");
const Layer = dynamic(loadLayer, { ssr: false, loading: () => <RailMapLayerWaiting /> });

export function AaveAccountMapStrip({
  data,
  wallet,
  market,
  held,
}: {
  data: Promise<AaveAccountStrip | null>;
  wallet: string;
  market: string;
  /** The reserves' addresses the position holds now, lower-cased; null
   *  until it reads. */
  held: readonly string[] | null;
}) {
  return (
    <PositionMapStripReading data={data}>
      {(d) => <Drawn strip={d} wallet={wallet} market={market} held={held} />}
    </PositionMapStripReading>
  );
}

function Drawn({
  strip,
  wallet,
  market,
  held,
}: {
  strip: AaveAccountStrip;
  wallet: string;
  market: string;
  held: readonly string[] | null;
}) {
  const { one } = strip;
  const view = useMemo(() => aaveOneMapView(one), [one]);
  const lights = useMemo(() => aaveOneLights(view), [view]);
  const groups = useMemo(() => aaveAccountStripGroups(one, market, held), [one, market, held]);
  const marked = useMemo(
    () => (groups[0]?.startsWith("other-") ? [] : railStripGroupParts(view, groups)),
    [view, groups],
  );
  const q = new URLSearchParams({ focus: groups[0] });
  if (marked.length > 0) q.set(AAVE_MAP_LIT_PARAM, groups.join(","));
  if (strip.fixture) q.set("fixture", strip.fixture);
  const dep = one.deployment;
  const href = `${aaveV3MapHref(wallet)}?${q}`;
  return (
    <PositionMapStrip
      view={view}
      focus={{ groups, station: `station:supply:${groups[0]}` }}
      marked={marked}
      lights={lights}
      holder={{ address: wallet, protocol: dep.id, protocolName: dep.name }}
      href={href}
      label={`${dep.name} rail map`}
      linkLabel={`Open the ${dep.name} map with this account’s reserves lit`}
      maxBands={1}
      anatomy="O13.22"
      layer={{
        preload: () => void loadLayer(),
        render: (close) => (
          <RailMapLayer label={`${dep.name} rail map`} onClose={close}>
            <Layer
              wallet={wallet}
              fixture={strip.fixture}
              groups={groups}
              lit={marked.length > 0}
              closeHref={href}
              onClose={close}
            />
          </RailMapLayer>
        ),
      }}
    />
  );
}
