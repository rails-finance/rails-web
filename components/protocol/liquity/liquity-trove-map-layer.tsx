"use client";

// A Trove's map layer (ui-jobs 987): Liquity V2's one map over the Trove
// page, centred on the Trove's branch with its parts lit, as the map page
// draws it with `?focus=&trove=`. Loaded only when the strip is pressed or
// about to be (liquity-trove-map-strip.tsx). The rail model is not in the
// page's first payload: it reads on open (app/api/liquity-v2/map-layer),
// from the strip's rail read where it is under 60 s old.

import { useEffect, useState } from "react";
import { LiquityOneMap } from "@/components/protocol/liquity/liquity-one-map";
import { RailMapLayerWaiting } from "@/components/shared/rail-map/position-map-layer";
import type { LiquityTroveLayer, LiquityTroveStrip } from "@/lib/liquity-v2/trove-map-strip";

export default function LiquityTroveMapLayer({ strip, onClose }: { strip: LiquityTroveStrip; onClose: () => void }) {
  const [state, setState] = useState<LiquityTroveLayer | "failed" | null>(null);
  const { owner, branch, troveId, fixture } = strip;
  useEffect(() => {
    const q = new URLSearchParams({ owner, branch, trove: troveId });
    if (fixture) q.set("fixture", fixture);
    const ctl = new AbortController();
    fetch(`/api/liquity-v2/map-layer?${q}`, { signal: ctl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<LiquityTroveLayer>) : Promise.reject(new Error(String(r.status)))))
      .then(setState)
      .catch((err: unknown) => {
        if (!ctl.signal.aborted) {
          console.error("liquity v2 map layer read failed:", err);
          setState("failed");
        }
      });
    return () => ctl.abort();
  }, [owner, branch, troveId, fixture]);

  if (state == null || state === "failed") return <RailMapLayerWaiting onClose={onClose} failed={state === "failed"} />;
  return (
    <LiquityOneMap
      model={state.model}
      address={owner}
      unserved={state.unserved}
      closeHref={strip.href}
      focus={state.branch}
      marked={state.marked}
      bright={[state.branch]}
      onClose={onClose}
    />
  );
}
