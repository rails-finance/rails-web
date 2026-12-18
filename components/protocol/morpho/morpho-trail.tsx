// Morpho's input to the wallet heading's protocol row (ui-jobs 963, 1066): its
// protocol menu leads with the Morpho map of the whole wallet, as Aave V3's
// does (components/protocol/aave-v3/aave-v3-trail.tsx).

import { Map as MapIcon } from "lucide-react";
import type { TrailInput } from "@/components/shared/wallet-positions-menu";
import { morphoMapHref } from "@/lib/morpho/map-routes";

const inputs = new Map<string, TrailInput>();

/** The trail's inputs for a wallet on an Ethereum Morpho page, one object per wallet. */
export function morphoTrail(wallet: string | null | undefined): TrailInput | undefined {
  if (!wallet) return undefined;
  const w = wallet.toLowerCase();
  let input = inputs.get(w);
  if (!input) {
    input = {
      map: {
        family: "morpho",
        title: "Morpho map",
        href: morphoMapHref(w),
        icon: <MapIcon size={14} />,
      },
    };
    inputs.set(w, input);
  }
  return input;
}
