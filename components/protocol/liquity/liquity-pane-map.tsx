"use client";

// The Map tab of a Trove's page (components/shared/event-pane.tsx): the
// selected event's rail map, read when the tab opens and kept while the page
// stands.

import { useEffect, useState } from "react";
import { readLiquityEventMap } from "@/lib/liquity-v2/event-map-action";
import { LiquityEventMap } from "@/components/protocol/liquity/liquity-event-map";
import type { RailEventMapState } from "@/components/shared/rail-map/rail-event-map";

const held = new Map<string, RailEventMapState>();
/** Reads under way: one per event, however often the tab asks. */
const asked = new Map<string, Promise<RailEventMapState>>();

function ask(key: string, address: string, tx: string): Promise<RailEventMapState> {
  const under = asked.get(key);
  if (under) return under;
  const read = readLiquityEventMap(address, tx)
    .catch((): RailEventMapState => ({ kind: "unread" }))
    .then((s) => {
      if (s.kind === "ok") held.set(key, s);
      asked.delete(key);
      return s;
    });
  asked.set(key, read);
  return read;
}

export function LiquityPaneMap({ address, tx, branch }: { address: string; tx: string; branch: string }) {
  const key = `${address}:${tx}`.toLowerCase();
  const [read, setRead] = useState<{ key: string; state: RailEventMapState } | null>(null);
  const state = read?.key === key ? read.state : (held.get(key) ?? null);
  useEffect(() => {
    if (held.has(key)) return;
    let live = true;
    void ask(key, address, tx).then((s) => {
      if (live) setRead({ key, state: s });
    });
    return () => {
      live = false;
    };
  }, [key, address, tx]);
  if (!state) return <p className="py-6 text-sm text-rb-500">Reading the map…</p>;
  return <LiquityEventMap state={state} tx={tx.toLowerCase()} address={address} branch={branch} />;
}
