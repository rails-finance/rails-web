"use client";

// An Aave V3 account's map layer (ui-jobs 987): the market's one map over
// the position page, centred on the first reserve the strip crops to with
// every reserve it lights lit, as the map page draws it with
// `?focus=&lit=`. Loaded only when the strip is pressed or about to be
// (aave-account-map-strip.tsx). The sheets' models are not in the page's
// first payload: they read on open (app/api/aave-v3/map-layer), from the
// strip's rail read where it is under 60 s old.

import { useEffect, useState } from "react";
import { AaveV3OneMap } from "@/components/protocol/aave-v3/aave-v3-one-map";
import { RailMapLayerWaiting } from "@/components/shared/rail-map/position-map-layer";
import { aaveOneFocus } from "@/lib/aave-v3/rail-one-map";
import type { AaveAccountLayer } from "@/lib/aave-v3/account-map-strip-load";

export default function AaveAccountMapLayer({
  wallet,
  fixture,
  groups,
  lit,
  closeHref,
  onClose,
}: {
  wallet: string;
  fixture: string | null;
  /** The strip's bands: the first is centred. */
  groups: readonly string[];
  /** Whether the strip lights them. */
  lit: boolean;
  closeHref: string;
  onClose: () => void;
}) {
  const [state, setState] = useState<AaveAccountLayer | "failed" | null>(null);
  useEffect(() => {
    const q = new URLSearchParams({ wallet });
    if (fixture) q.set("fixture", fixture);
    const ctl = new AbortController();
    fetch(`/api/aave-v3/map-layer?${q}`, { signal: ctl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<AaveAccountLayer>) : Promise.reject(new Error(String(r.status)))))
      .then(setState)
      .catch((err: unknown) => {
        if (!ctl.signal.aborted) {
          console.error("aave v3 map layer read failed:", err);
          setState("failed");
        }
      });
    return () => ctl.abort();
  }, [wallet, fixture]);

  if (state == null || state === "failed") return <RailMapLayerWaiting onClose={onClose} failed={state === "failed"} />;
  return (
    <AaveV3OneMap
      one={state.one}
      model={state.model}
      parts={state.parts}
      reserves={state.reserves}
      address={wallet}
      closeHref={closeHref}
      focus={aaveOneFocus(state.one, groups[0] ?? null)}
      {...(lit ? { litGroups: [...groups] } : {})}
      onClose={onClose}
    />
  );
}
