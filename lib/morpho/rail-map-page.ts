// The Morpho map page's state from its read (ui-jobs 963), on the server: the
// page reads it, and scripts/test renders the view from it, so a test builds
// the model the page builds. `tx` is the page's `?tx=`.

import {
  buildMorphoRailModel,
  morphoMoreVaults,
  morphoRailGroups,
  type MorphoRailContext,
} from "@/lib/morpho/rail-map";
import type { MorphoRailAnswer } from "@/lib/morpho/rail-map-answer";
import { railTxFromParam } from "@/lib/shared/rail-map/tx";
import type { MorphoMapViewState } from "@/app/(app)/ethereum/morpho/map/[address]/map-view";

/** The model's context for an address: the map's groups from the answer,
 *  and its position pages. */
export function morphoRailContext(address: string, answer: MorphoRailAnswer): MorphoRailContext {
  return {
    groups: morphoRailGroups(answer),
    positionHref: (id) => `/ethereum/morpho/${id}-${address}`,
    vaultHref: (vault) => `/ethereum/morpho/vaults/${vault}/${address}`,
  };
}

export function morphoMapState(
  address: string,
  answer: MorphoRailAnswer | null,
  tx?: string | string[] | null,
): MorphoMapViewState {
  if (answer == null) return { kind: "unread" };
  const ctx = morphoRailContext(address, answer);
  return {
    kind: "ok",
    model: buildMorphoRailModel(answer, ctx, { tx: railTxFromParam(tx) }),
    groups: [...ctx.groups],
    // A vault's page is MetaMorpho V1's alone.
    moreVaults: morphoMoreVaults(answer).map((v) => ({
      ...v,
      href: v.family === "metamorpho" ? ctx.vaultHref(v.address) : null,
    })),
    // Why a vault zone draws no routes, where one does not.
    vaultHistory: ctx.groups.some((g) => g.kind === "vault" && !g.counted)
      ? (answer.notCountedReason["vault-history"] ?? null)
      : null,
  };
}
