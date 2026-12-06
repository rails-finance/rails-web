// The Compound V3 map page's state from its read (ui-jobs 963), on the
// server: the model over the markets the answer names, each market's
// position page, and beside it the answer's block and its sentence on the
// event view, and what it does not count, with its reasons. scripts/test
// renders the view from it, so a test builds the model the page builds.

import { buildCompoundRailModel, compoundRailGroups } from "@/lib/compound-v3/rail-map";
import type { CompoundRailMarketGroup } from "@/lib/compound-v3/rail-map-layout";
import type { CompoundRailRead } from "@/lib/compound-v3/rail-map-fixture";
import { railTxFromParam } from "@/lib/shared/rail-map/tx";
import type { RailModel } from "@/lib/shared/rail-map/types";

/** The page's state: the map's, and the answer's lines under it. */
export type CompoundV3MapState =
  | {
      kind: "ok";
      model: RailModel;
      groups: CompoundRailMarketGroup[];
      /** The newest block the answer's events are served through. */
      block: string | null;
      /** The answer's sentence on the event view. */
      eventsNote: string | null;
      /** What the answer does not count: each reason in its words. */
      notCounted: { id: string; reason: string | null }[];
    }
  | { kind: "unread" };

/** An address's position page in a market. */
export const compoundV3PositionHref = (address: string, market: string): string =>
  `/ethereum/compound-v3/${market}/${address}`;

export function compoundV3MapState(
  address: string,
  read: CompoundRailRead | null,
  tx?: string | string[] | null,
): CompoundV3MapState {
  if (read == null) return { kind: "unread" };
  const a = read.answer;
  const groups = compoundRailGroups(a, read.tokens);
  return {
    kind: "ok",
    model: buildCompoundRailModel(
      a,
      { groups, tokens: read.tokens, positionHref: (m) => compoundV3PositionHref(address, m) },
      { tx: railTxFromParam(tx), owner: address },
    ),
    groups,
    block: a.block,
    eventsNote: a.eventsNote ?? null,
    notCounted: a.notCounted.map((id) => ({ id, reason: a.notCountedReason[id] ?? null })),
  };
}
