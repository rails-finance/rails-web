// Compound V3's input to the wallet heading's protocol row (ui-jobs 963, 1066): its
// protocol menu leads with the Compound V3 map of the whole wallet on the
// page's chain, Ethereum, Base or Arbitrum, as Aave V4's does
// (components/protocol/aave-v4/aave-v4-trail.tsx).

import { Map as MapIcon } from "lucide-react";
import type { TrailInput } from "@/components/shared/wallet-positions-menu";
import { compoundV3MapHref } from "@/lib/compound-v3/map-routes";

const inputs = new Map<string, TrailInput>();

/** The trail's inputs for a wallet on a Compound V3 page, one object per wallet and chain. */
export function compoundV3Trail(
  wallet: string | null | undefined,
  chain: "ethereum" | "base" | "arbitrum" = "ethereum",
): TrailInput | undefined {
  if (!wallet) return undefined;
  const w = wallet.toLowerCase();
  const k = `${chain}:${w}`;
  let input = inputs.get(k);
  if (!input) {
    const map = {
      family: "compound-v3",
      title: "Compound V3 map",
      href: compoundV3MapHref(w),
      icon: <MapIcon size={14} />,
    };
    // On Base or Arbitrum, that chain's map.
    input = { map: chain === "ethereum" ? map : { ...map, href: compoundV3MapHref(w, chain) } };
    inputs.set(k, input);
  }
  return input;
}
