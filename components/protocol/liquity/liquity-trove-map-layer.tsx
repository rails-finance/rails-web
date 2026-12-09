"use client";

// A Trove's map layer (ui-jobs 987): Liquity V2's one map over the Trove
// page, centred on the Trove's branch with its parts lit, as the map page
// draws it with `?focus=&trove=`. Loaded only when the strip is pressed or
// about to be (liquity-trove-map-strip.tsx); it draws from the strip's own
// answer, so opening it reads nothing more.

import { LiquityOneMap } from "@/components/protocol/liquity/liquity-one-map";
import type { LiquityTroveStrip } from "@/lib/liquity-v2/trove-map-strip";

export default function LiquityTroveMapLayer({
  strip,
  owner,
  onClose,
}: {
  strip: LiquityTroveStrip;
  owner: string;
  onClose: () => void;
}) {
  return (
    <LiquityOneMap
      model={strip.model}
      address={owner}
      unserved={strip.unserved}
      closeHref={strip.href}
      focus={strip.branch}
      marked={strip.marked}
      bright={[strip.branch]}
      onClose={onClose}
    />
  );
}
