// The Polaris map as the pETH page fills it, from a saved answer, inside a
// receipts scope: polaris-peth-map.render.mjs renders it on the server and
// polaris-peth-map.dom.tsx in a browser. A .tsx file, so the scope is the
// module instance the map's figures read.
import { ProtocolMap } from "@/components/shared/protocol-map/protocol-map";
import { ProvReceiptsScope, ReceiptRegistry } from "@/components/shared/provenance";
import { Facehash } from "@/components/shared/facehash";
import { buildPethMapFill } from "@/lib/polaris/peth-map-fill";
import { pethMapContext, pethMapExplainContext } from "@/lib/polaris/peth-map-context";
import { pethMapHolderName, POLARIS_MAP_LAYOUT } from "@/lib/polaris/peth-map-layout";
import type { PolarisPethResponse } from "@/lib/sources/api/polaris-peth";
import { PolarisPethPlaces } from "@/components/protocol/polaris/polaris-peth-places";
import { pethPlaces } from "@/lib/polaris/peth-ledger";

export function PethMapTree({
  answer,
  registry,
  width,
}: {
  answer: unknown;
  registry: ReceiptRegistry;
  width?: number;
}) {
  const d = answer as PolarisPethResponse;
  const fill = buildPethMapFill(d, pethMapContext(d.address));
  return (
    <ProvReceiptsScope registry={registry}>
      <div style={width ? { width } : undefined}>
        <ProtocolMap
          layout={POLARIS_MAP_LAYOUT}
          fill={fill}
          selection={null}
          onSelect={() => {}}
          holder={{
            face: <Facehash address={d.address} size={44} />,
            faceSmall: <Facehash address={d.address} size={22} />,
            name: pethMapHolderName(d.address),
            timelineHref: "#peth-timeline",
          }}
          edgesHref={pethMapExplainContext(d.address).edgesHref}
        />
      </div>
    </ProvReceiptsScope>
  );
}

/** The places section (C24·polaris) from a saved answer. */
export function PethPlacesTree({ answer, registry }: { answer: unknown; registry: ReceiptRegistry }) {
  const d = answer as PolarisPethResponse;
  return (
    <ProvReceiptsScope registry={registry}>
      <PolarisPethPlaces places={pethPlaces(d)} headRead headBlock={d.ledger?.head_block ?? null} />
    </ProvReceiptsScope>
  );
}

export { ReceiptRegistry };
export { pethSvpethRewardsProv } from "@/lib/polaris/peth-provenance";
