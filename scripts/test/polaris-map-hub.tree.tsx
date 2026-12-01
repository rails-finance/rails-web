// The Polaris map page (ui-jobs 931) from a saved answer, as the page builds
// it on the server: polaris-map-hub.render.mjs renders it on the server,
// polaris-map-hub.dom.tsx in a browser. A .tsx file, so the receipts read
// the module instance the page's scope does.
import MapView from "@/app/(app)/sepolia/polaris/map/[address]/map-view";
import { buildPethMapFill } from "@/lib/polaris/peth-map-fill";
import { pethHubContext, pethMapContext } from "@/lib/polaris/peth-map-context";
import { buildPethHub } from "@/lib/polaris/peth-hub";
import { pethLedgerGap } from "@/lib/polaris/peth-ledger";
import type { PolarisPethResponse } from "@/lib/sources/api/polaris-peth";

export function hubModelOf(answer: unknown) {
  const d = answer as PolarisPethResponse;
  return buildPethHub(d, buildPethMapFill(d, pethMapContext(d.address)), pethHubContext(d.address));
}

export function MapPageTree({ answer, width }: { answer: unknown; width?: number }) {
  const d = answer as PolarisPethResponse;
  return (
    <div style={width ? { width } : undefined}>
      <MapView address={d.address} state={{ kind: "ok", model: hubModelOf(d), gap: pethLedgerGap(d) }} />
    </div>
  );
}
