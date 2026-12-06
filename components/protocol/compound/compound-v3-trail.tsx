// Compound V3's input to the wallet heading's trail (H13.4; ui-jobs 963): on
// Ethereum its protocol menu leads with the Compound V3 map of the whole
// wallet, as Aave V4's does (components/protocol/aave-v4/aave-v4-trail.tsx).

import { Map as MapIcon } from "lucide-react";
import type { TrailInput } from "@/components/shared/wallet-positions-menu";
import { compoundV3MapHref } from "@/lib/compound-v3/map-routes";

const inputs = new Map<string, TrailInput>();

/** The trail's inputs for a wallet on an Ethereum Compound V3 page, one object per wallet. */
export function compoundV3Trail(wallet: string | null | undefined): TrailInput | undefined {
  if (!wallet) return undefined;
  const w = wallet.toLowerCase();
  let input = inputs.get(w);
  if (!input) {
    input = {
      map: {
        family: "compound-v3",
        title: "Compound V3 map",
        href: compoundV3MapHref(w),
        icon: <MapIcon size={14} />,
      },
    };
    inputs.set(w, input);
  }
  return input;
}
