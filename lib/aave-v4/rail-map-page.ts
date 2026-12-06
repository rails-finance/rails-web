// The Aave V4 map page's state from its read (ui-jobs 963, 982), on the
// server, built as Aave V3's (`aaveFamilyMapState`) on Aave V4's deployment
// over the answer's spokes, on Ethereum or Base (the chain's setting), the reserves' names from the read, each spoke's
// position page and the accounts acting for a position by their managers'
// names. Beside the model: the spokes, the answer's block and its sentence
// on the event view, what it does not count, with its reasons, and on Base
// the lane's coverage.
// scripts/test renders the view from it, so a test builds the model the
// page builds.

import { aaveFamilyMapState, type AaveFamilyMapState } from "@/lib/aave-v3/rail-map-page";
import { AAVE_V4_ETHEREUM_RAIL, aaveV4RailDeployment, type AaveV4RailSetting } from "@/lib/aave-v4/rail-map-family";
import type { AaveV4RailCoverage } from "@/lib/aave-v4/rail-map";
import { aaveV4Parties } from "@/lib/aave-v4/rail-map-third";
import { spokeSlugOfKey } from "@/lib/aave-v4/spoke-meta";
import type { AaveV4RailRead } from "@/lib/aave-v4/rail-map-fixture";

/** The page's state: the map's, and the answer's own lines. */
export type AaveV4MapState =
  | (Extract<AaveFamilyMapState, { kind: "ok" }> & {
      markets: string[];
      /** The newest block the answer's events are served through. */
      block: string | null;
      /** The answer's sentence on the event view. */
      eventsNote: string | null;
      /** What the answer does not count: each reason in its words. */
      notCounted: { id: string; reason: string | null }[];
      /** Base's lane coverage, where the answer carries it. */
      coverage?: AaveV4RailCoverage | null;
    })
  | { kind: "unread" };

/** An address's position page on a spoke. */
export const aaveV4PositionHref = (
  address: string,
  spoke: string,
  setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL,
): string => `${setting.explorerPath}/spoke/${spokeSlugOfKey(spoke)}/${address}`;

export function aaveV4MapState(
  address: string,
  read: AaveV4RailRead | null,
  tx?: string | string[] | null,
  setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL,
): AaveV4MapState {
  if (read == null) return { kind: "unread" };
  const state = aaveFamilyMapState(address, read, tx, {
    deployment: aaveV4RailDeployment(read.markets, setting),
    symbolByAddr: read.symbols,
    positionHref: (a, m) => aaveV4PositionHref(a, m, setting),
    delegates: (r) =>
      Object.fromEntries(
        Object.entries(aaveV4Parties(r.answer)).flatMap(([k, p]) => (p.debt.length ? [[k, p.debt]] : [])),
      ),
    supplyParties: (r) =>
      Object.fromEntries(
        Object.entries(aaveV4Parties(r.answer)).flatMap(([k, p]) =>
          p.supply.length ? [[k, { names: p.supply, atMark: p.atMark }]] : [],
        ),
      ),
  });
  if (state.kind !== "ok") return state;
  const a = read.answer;
  return {
    ...state,
    markets: read.markets,
    block: a.block,
    eventsNote: a.eventsNote ?? null,
    notCounted: a.notCounted.map((id) => ({ id, reason: a.notCountedReason[id] ?? null })),
    ...(read.coverage === undefined ? {} : { coverage: read.coverage }),
  };
}
