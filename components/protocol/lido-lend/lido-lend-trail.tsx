// Lido Lend's input to the wallet heading's protocol row (ui-jobs 1066): its protocol menu
// leads with the Lido Lend map of the wallet, as Morpho's does
// (components/protocol/morpho/morpho-trail.tsx).

import { Map as MapIcon } from "lucide-react";
import type { TrailInput } from "@/components/shared/wallet-positions-menu";
import { lidoLendMapHref } from "@/lib/lido-lend/deployment";

const inputs = new Map<string, TrailInput>();

/** The trail's inputs for a wallet on a Lido Lend page, one object per wallet. */
export function lidoLendTrail(wallet: string | null | undefined): TrailInput | undefined {
  if (!wallet) return undefined;
  const w = wallet.toLowerCase();
  let input = inputs.get(w);
  if (!input) {
    input = {
      map: { family: "lido-lend", title: "Lido Lend map", href: lidoLendMapHref(w), icon: <MapIcon size={14} /> },
    };
    inputs.set(w, input);
  }
  return input;
}
