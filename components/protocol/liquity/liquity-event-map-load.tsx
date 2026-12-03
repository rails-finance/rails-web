// A Liquity V2 event page's rail map, read on the server (ui-jobs 947): the
// rail answer for one transaction of the address
// (GET /api/liquity-v2/rail/<address>?tx=<hash>, `loadLiquityRailTx`) and
// the model the map page builds from it. A page mounts it under Suspense, so
// the event renders first; a read that fails gives the map's line, never
// the page's error.

import { loadLiquityRailTx } from "@/lib/liquity-v2/rail-map-load";
import { buildLiquityRailModel } from "@/lib/liquity-v2/rail-map";
import { liquityRailContext } from "@/lib/liquity-v2/rail-map-page";
import { LiquityEventMap } from "@/components/protocol/liquity/liquity-event-map";
import type { RailEventMapState } from "@/components/shared/rail-map/rail-event-map";

const HASH = /^0x[0-9a-f]{64}$/;
const ADDRESS = /^0x[0-9a-f]{40}$/;

export async function LiquityEventMapLoad({
  address,
  tx,
  branch,
}: {
  /** The Trove's holder at the event, or the deposit's depositor. */
  address: string;
  tx: string;
  /** The page's branch key ("reth"), lower-cased. */
  branch: string | null;
}) {
  const a = address.toLowerCase();
  const t = tx.toLowerCase();
  if (!ADDRESS.test(a) || !HASH.test(t)) return null;
  let state: RailEventMapState = { kind: "unread" };
  try {
    const answer = await loadLiquityRailTx(a, t);
    if (answer) state = { kind: "ok", model: buildLiquityRailModel(answer, liquityRailContext(a), { tx: t }) };
  } catch (err) {
    console.error("liquity v2 event map failed:", err);
  }
  return <LiquityEventMap state={state} tx={t} address={a} branch={branch} />;
}
