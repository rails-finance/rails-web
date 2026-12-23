// A Compound V3 one map line's filter on a position page (ui-jobs 998): the
// line `?box=<selection>` names on the map of `?by=<address>`, its
// transactions read from that map's answer (lib/compound-v3/rail-map-page.ts
// `compoundBoxFilter`). On a preview or in local dev a fixture map's made-up
// address reads its fixture, as the map does, so its links filter by the
// same fixture's lines. Server-only: it reads the rail answer.

import { loadCompoundV3Rail } from "@/lib/compound-v3/rail-map-load";
import { compoundBoxFilter } from "@/lib/compound-v3/rail-map-page";
import { compoundV3RailSetting, type CompoundV3RailSetting } from "@/lib/compound-v3/rail-map-family";
import type { CompoundBoxFilter } from "@/lib/compound-v3/rail-one-map";
import { fullMapShown } from "@/lib/shared/position-maps";

type Query = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** The query names a one map line's filter: a box and the map's address.
 *  None while the map that made the link is held (FULL_MAPS_ON): the page
 *  opens whole and reads no map. */
export function compoundBoxAsked(sp: Query): boolean {
  const by = one(sp.by);
  return fullMapShown("compound-v3") && !!one(sp.box) && !!by && ADDRESS.test(by);
}

/** The line's filter, or null where the query names no line or nothing
 *  was read. */
export async function compoundBoxFilterOf(
  sp: Query,
  chain: CompoundV3RailSetting["chain"],
): Promise<CompoundBoxFilter | null> {
  if (!compoundBoxAsked(sp)) return null;
  const by = one(sp.by)!.toLowerCase();
  // The filter needs the answer alone: no reserves read.
  const { read } = await loadCompoundV3Rail(by, chain, false);
  return compoundBoxFilter(by, read, one(sp.box), compoundV3RailSetting(chain));
}
