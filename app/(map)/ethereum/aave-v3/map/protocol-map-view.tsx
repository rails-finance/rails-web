"use client";

// Aave V3's protocol map (ui-jobs 1027): the one map drawn for no address,
// taking the whole page as an address's map page does
// (components/protocol/aave-v3/aave-one-map-page.tsx), its name and the way
// to the protocol's info page top left.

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
        Every market and line Aave V3 has on Ethereum. A position’s map shows one address in one market.
      </p>
      <Link href={INFO} className="text-rb-500 hover:text-foreground" data-aave-protocol-map-back="">
        ← Aave V3 info
      </Link>
    </div>
  );
  // That a fixture's roster is drawn: over the map at every width, in the
  // strip's place (the corner shows from md).
  const lines = fixture ? (
    <p className="text-rb-500" data-one-fixture={fixture}>
      {`Fixture data (${fixture}).`}
    </p>
  ) : null;
  return (
    <div data-aave-protocol-map-page="">
      {state.kind !== "ok" && (
        <div className="space-y-3 px-4 py-8 md:px-8">
          {corner}
          {lines}
          <p className="text-sm text-rb-500" data-aave-protocol-map-unread="">
            The markets could not be read. Reload to try again.
          </p>
        </div>
      )}
      {state.kind === "ok" && (
        <ProvReceiptsScope registry={registry}>
          <section data-aave-protocol-map="" data-prov-scope="aave-protocol-map" data-anatomy="O12·aave-v3-protocol">
            <AaveV3OneMap
              one={state.one}
              model={state.model}
              parts={state.parts}
              reserves={state.reserves}
              closeHref={INFO}
              corner={corner}
              strip={lines ?? undefined}
            />
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
