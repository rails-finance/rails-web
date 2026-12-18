// Aave V3's input to the wallet heading's protocol row (ui-jobs 963, 1066): its
// protocol menu leads with the Aave V3 map of the whole wallet, as Liquity
// V2's does (components/protocol/liquity/liquity-v2-trail.tsx).

import { Map as MapIcon } from "lucide-react";
import type { TrailInput } from "@/components/shared/wallet-positions-menu";
import { aaveV3MapHref } from "@/lib/aave-v3/map-routes";

/** The map row's title. */
export const AAVE_V3_MAP_TITLE = "Aave V3 map";

const inputs = new Map<string, TrailInput>();

/** The trail's inputs for a wallet on an Aave V3 page, one object per wallet. */
export function aaveV3Trail(wallet: string | null | undefined): TrailInput | undefined {
  if (!wallet) return undefined;
  const w = wallet.toLowerCase();
  let input = inputs.get(w);
  if (!input) {
    input = {
      map: {
        family: "aave-v3",
        title: AAVE_V3_MAP_TITLE,
        href: aaveV3MapHref(w),
        icon: <MapIcon size={14} />,
      },
    };
    inputs.set(w, input);
  }
  return input;
}
