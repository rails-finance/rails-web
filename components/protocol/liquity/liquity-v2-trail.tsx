// Liquity V2's input to the wallet heading's protocol row (ui-jobs 875, 1066): its
// protocol menu leads with the Liquity V2 map of the whole wallet, as
// Polaris's does (components/protocol/polaris/polaris-trail.tsx). The
// summary counts Liquity V2's positions, so the trail lists them itself.

import { Map as MapIcon } from "lucide-react";
import type { TrailInput } from "@/components/shared/wallet-positions-menu";
import { liquityV2MapHref } from "@/lib/liquity-v2/map-routes";

/** The map row's title. */
export const LIQUITY_V2_MAP_TITLE = "Liquity V2 map";

const inputs = new Map<string, TrailInput>();

/** The trail's inputs for a wallet on a Liquity V2 page, one object per wallet. */
export function liquityV2Trail(wallet: string | null | undefined): TrailInput | undefined {
  if (!wallet) return undefined;
  const w = wallet.toLowerCase();
  let input = inputs.get(w);
  if (!input) {
    input = {
      map: {
        family: "liquity-v2",
        title: LIQUITY_V2_MAP_TITLE,
        href: liquityV2MapHref(w),
        icon: <MapIcon size={14} />,
      },
    };
    inputs.set(w, input);
  }
  return input;
}
