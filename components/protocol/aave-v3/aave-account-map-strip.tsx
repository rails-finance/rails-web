"use client";

// An Aave V3 account's map strip (ui-jobs 987, standard row S281): the
// shared position strip (components/shared/rail-map/position-map-strip.tsx)
// on the Aave V3 one map (lib/aave-v3/rail-one-map.ts), the still's view
// cut to its crop on the server (lib/aave-v3/account-map-strip-load.ts).
// The account is the position, so the strip is the market's map, framed on
// the address's junction with every reserve it holds now lit, "N more on
// the map" past the first. The reserves held now are the position's; until
// the position reads, those the address used in the market.

import dynamic from "next/dynamic";
import { useMemo } from "react";
import { PositionMapStrip, PositionMapStripReading } from "@/components/shared/rail-map/position-map-strip";
import { RailMapLayer, RailMapLayerWaiting } from "@/components/shared/rail-map/position-map-layer";
import { aaveOneLights } from "@/lib/aave-v3/rail-one-lights";
import { AAVE_MAP_LIT_PARAM, AAVE_V3_MAP_PATH, aaveV3MapHref } from "@/lib/aave-v3/map-routes";
import type { AaveAccountStrip } from "@/lib/aave-v3/account-map-strip-load";

/** The band the strip crops to: the market's, one band for the account
 *  (each market one Supply and one Debt line, ui-jobs 998). */
export function aaveAccountStripGroups(market: string): string[] {
  return [market];
}

/** What the strip lights: the market's lines and the icons of the reserves
 *  it holds now, else of those the address used there; nothing where it
 *  used none. */
export function aaveAccountStripLit(
  view: AaveAccountStrip["still"],
  used: AaveAccountStrip["used"],
  market: string,
  held: readonly string[] | null,
): string[] {
  const inMarket = used.filter((r) => r.market === market);
  if (inMarket.length === 0) return [];
  const now = held ? inMarket.filter((r) => held.includes(r.address.toLowerCase())) : [];
  // A line's icon opens the market's line (one per market, ui-jobs 998), so
  // it is matched by the market and its reserve's symbol.
  const symbols = new Set((now.length > 0 ? now : inMarket).map((r) => r.symbol));
  const icons = (view.icons ?? []).filter(
    (i) => i.group === market && symbols.has(i.symbol) && /^route:(supply|borrow|atoken):/.test(i.select),
  );
  const lines = new Set(icons.map((i) => i.line));
  return [
    ...icons.map((i) => i.select),
    ...lines,
    ...view.stations.filter((s) => s.group === market && !s.idle).map((s) => s.select),
  ];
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
  const view = strip.still;
  const lights = useMemo(() => aaveOneLights(view), [view]);
  const groups = useMemo(() => aaveAccountStripGroups(market), [market]);
  const marked = useMemo(() => aaveAccountStripLit(view, strip.used, market, held), [view, strip.used, market, held]);
  const q = new URLSearchParams({ focus: groups[0] });
  if (marked.length > 0) q.set(AAVE_MAP_LIT_PARAM, groups.join(","));
  if (strip.fixture) q.set("fixture", strip.fixture);
  const dep = strip.deployment;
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
      fit="whole"
      mapLink={{
        href: `${AAVE_V3_MAP_PATH}${strip.fixture ? `?fixture=${strip.fixture}` : ""}`,
        text: "View protocol map",
      }}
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
