// Aave V4's input to the wallet heading's protocol row (ui-jobs 963, 982, 1066):
// its protocol menu leads with the Aave V4 map of the whole wallet on the
// page's chain, Ethereum or Base, as Aave V3's and SparkLend's do
// (components/protocol/spark/spark-trail.tsx).

import { Map as MapIcon } from "lucide-react";
import type { TrailInput } from "@/components/shared/wallet-positions-menu";
import { aaveV4MapHref } from "@/lib/aave-v4/map-routes";

const inputs = new Map<string, TrailInput>();

/** The trail's inputs for a wallet on an Aave V4 page, one object per wallet and chain. */
export function aaveV4Trail(
  wallet: string | null | undefined,
  chain: "ethereum" | "base" = "ethereum",
): TrailInput | undefined {
  if (!wallet) return undefined;
  const w = wallet.toLowerCase();
  const k = `${chain}:${w}`;
  let input = inputs.get(k);
  if (!input) {
    input = {
      map: {
        family: "aave-v4",
        title: "Aave V4 map",
        href: aaveV4MapHref(w, chain),
        icon: <MapIcon size={14} />,
      },
    };
    inputs.set(k, input);
  }
  return input;
}
