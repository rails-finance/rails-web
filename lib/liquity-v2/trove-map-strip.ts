// A Trove's map strip (ui-jobs 987): what the Liquity V2 one map lights for
// one Trove, on the Trove page's strip and on the map page's `?trove=`.
//
// STOPGAP: a Trove can change owner, so its strip should read the Trove's
// own history, a per-Trove rail answer rails-server does not serve yet
// (ui-jobs 987). Until it does, this reads the owner's wallet answer
// (GET /api/liquity-v2/rail/:address) filtered to the rows that name the
// Trove: a Trove that came from another address shows only what its owner
// now did with it. Replace `liquityTroveMarked`'s input with the per-Trove
// answer when it lands.

import { liquityV2MapHref } from "@/lib/liquity-v2/map-routes";
import type { LiquityRailAnswer } from "@/lib/liquity-v2/rail-map";
import type { LiquityUnservedParty } from "@/lib/liquity-v2/rail-one-map";
import type { RailModel } from "@/lib/shared/rail-map/types";
import type { RailOneMapView } from "@/lib/shared/rail-map/one-map";

const sameTrove = (a: string, b: string): boolean => {
  try {
    return BigInt(a) === BigInt(b);
  } catch {
    return a.toLowerCase() === b.toLowerCase();
  }
};

/** The signals that reach a Trove, as the one map draws their acts. */
const SIGNAL_SELECT: Record<string, string> = {
  redeemed_against: "hit:from-redemptions",
  liquidated: "hit:liquidations",
};

/** The Trove's branch and the one map's parts its rows travelled: its
 *  Troves station, each route a row's hit on it names, the acts other
 *  addresses' transactions made on it, and its rate mark. The branch is the
 *  rows', else `branch`. From the owner's wallet answer (see the head). */
export function liquityTroveMarked(
  answer: LiquityRailAnswer | null,
  troveId: string,
  branch: string | null,
): { branch: string | null; marked: string[] } {
  const marked = new Set<string>();
  let key = branch?.toLowerCase() ?? null;
  for (const r of answer?.rows ?? []) {
    for (const h of r.routes) {
      if (h.troveId == null || !sameTrove(h.troveId, troveId)) continue;
      key ??= h.branch;
      marked.add(h.kind === "rate" ? `mark:rate:${h.branch}` : `route:${h.id}`);
    }
    for (const s of r.signals) {
      const sel = SIGNAL_SELECT[s.signal];
      if (!sel || !s.branch || s.troveId == null || !sameTrove(s.troveId, troveId)) continue;
      key ??= s.branch;
      marked.add(`${sel}:${s.branch}`);
    }
  }
  if ((answer?.rateNow ?? []).some((r) => sameTrove(r.troveId, troveId))) marked.add(`mark:rate:${key}`);
  if (key) marked.add(`station:troves:${key}`);
  return { branch: key, marked: [...marked] };
}

/** What a Trove page's strip draws: the still's view of the holder's one
 *  map, cut to what the crop can show (`railStripCull`), the Trove's
 *  branch and parts lit, the full map's link with the Trove lit, and what
 *  the layer asks for on open. No rail model: the layer reads it then
 *  (app/api/liquity-v2/map-layer). */
export interface LiquityTroveStrip {
  still: RailOneMapView;
  branch: string;
  marked: string[];
  owner: string;
  troveId: string;
  fixture: string | null;
  href: string;
  /** The map's name for a screen reader, and the protocol's. */
  label: string;
  protocolName: string;
}

/** What the strip's layer draws (app/api/liquity-v2/map-layer): the
 *  holder's rail model, the fixture's unserved parties, and the Trove's
 *  branch and parts lit. */
export interface LiquityTroveLayer {
  model: RailModel;
  unserved: LiquityUnservedParty[];
  /** The answer's not_counted list, for the shape map's dotted lines. */
  notCounted: string[];
  branch: string;
  marked: string[];
}

/** The Trove page's first view's map: the layer's read,
 *  with the holder and the full map's link. */
export interface LiquityTroveOne extends LiquityTroveLayer {
  owner: string;
  href: string;
  /** The owner's positions in other protocols, for the wallet bar's sheet;
   *  null where they were not read. */
  others: { name: string; href: string | null; open: number; total: number }[] | null;
}

/** The full map of `owner` centred on the branch with the Trove lit. */
export function liquityTroveMapHref(owner: string, branch: string, troveId: string, fixture: string | null): string {
  const q = new URLSearchParams({ focus: branch, trove: troveId });
  if (fixture) q.set("fixture", fixture);
  return `${liquityV2MapHref(owner)}?${q}`;
}
