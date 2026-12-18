// SparkLend's input to the wallet heading's protocol row (ui-jobs 963, 1066): its
// protocol menu leads with the SparkLend map of the whole wallet, as Aave
// V3's does (components/protocol/aave-v3/aave-v3-trail.tsx).

import { Map as MapIcon } from "lucide-react";
import type { TrailInput } from "@/components/shared/wallet-positions-menu";
import { sparkMapHref } from "@/lib/spark/map-routes";

const inputs = new Map<string, TrailInput>();

/** The trail's inputs for a wallet on a SparkLend page, one object per wallet. */
export function sparkTrail(wallet: string | null | undefined): TrailInput | undefined {
  if (!wallet) return undefined;
  const w = wallet.toLowerCase();
  let input = inputs.get(w);
  if (!input) {
    input = {
      map: {
        family: "spark",
        title: "SparkLend map",
        href: sparkMapHref(w),
        icon: <MapIcon size={14} />,
      },
    };
    inputs.set(w, input);
  }
  return input;
}
