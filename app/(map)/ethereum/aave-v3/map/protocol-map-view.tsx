"use client";

// Aave V3's protocol map (ui-jobs 1027): the one map drawn for no address,
// taking the whole page, its name and the way to the protocol's info page
// top left.

import Link from "next/link";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { AaveV3OneMap } from "@/components/protocol/aave-v3/aave-v3-one-map";
import type { AaveOneMapPageState } from "@/lib/aave-v3/rail-map-page";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: the map is drawn for no address, so it holds no chain figures; its sheets hold their receipts";

const INFO = "/ethereum/aave-v3/info";

export default function ProtocolMapView({ state, fixture }: { state: AaveOneMapPageState; fixture: string | null }) {
  const registry = useReceiptRegistry();
  const corner = (
    <div className="space-y-1" data-aave-protocol-map-corner="">
      <p className="font-semibold text-foreground">Aave V3 protocol map</p>
      <p className="max-w-xs leading-relaxed text-rb-500">
        Every market and line Aave V3 offers on Ethereum. A position page draws one address on its market.
      </p>
      <Link href={INFO} className="text-rb-500 hover:text-foreground">
        ← Aave V3 info
      </Link>
      {fixture && <p className="text-rb-500">{`Fixture data (${fixture}).`}</p>}
    </div>
  );
  if (state.kind !== "ok")
    return (
      <div className="space-y-3 px-4 py-8 md:px-8">
        {corner}
        <p className="text-sm text-rb-500">The markets did not read. Reload to try again.</p>
      </div>
    );
  return (
    <ProvReceiptsScope registry={registry}>
      <section data-aave-protocol-map="" data-prov-scope="aave-protocol-map">
        <AaveV3OneMap
          one={state.one}
          model={state.model}
          parts={state.parts}
          reserves={state.reserves}
          closeHref={INFO}
          corner={corner}
        />
      </section>
      <ProvInspectorLayer />
    </ProvReceiptsScope>
  );
}
