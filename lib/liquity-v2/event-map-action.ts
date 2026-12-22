"use server";

// One transaction's rail map for the position page's Map tab
// (components/shared/event-pane.tsx): the event page's read
// (liquity-event-map-load.tsx), asked for when the tab opens. Held from
// production with the other maps.

import { loadLiquityRailTx } from "@/lib/liquity-v2/rail-map-load";
import { buildLiquityRailModel } from "@/lib/liquity-v2/rail-map";
import { liquityRailContext } from "@/lib/liquity-v2/rail-map-page";
import type { RailEventMapState } from "@/components/shared/rail-map/rail-event-map";

export async function readLiquityEventMap(address: string, tx: string): Promise<RailEventMapState> {
  const a = String(address).toLowerCase();
  const t = String(tx).toLowerCase();
  if (process.env.VERCEL_ENV === "production" || !/^0x[0-9a-f]{40}$/.test(a) || !/^0x[0-9a-f]{64}$/.test(t))
    return { kind: "unread" };
  try {
    const answer = await loadLiquityRailTx(a, t);
    if (answer) return { kind: "ok", model: buildLiquityRailModel(answer, liquityRailContext(a), { tx: t }) };
  } catch (err) {
    console.error("liquity v2 event map failed:", err);
  }
  return { kind: "unread" };
}
