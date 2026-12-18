"use client";

// Liquity V2's protocol map (ui-jobs 1028): the one map drawn for no address,
// taking the whole page as an address's map page does (./[address]/map-view),
// its name and the way to the protocol's info page top left.

import Link from "next/link";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { LiquityOneMap } from "@/components/protocol/liquity/liquity-one-map";
import type { RailModel } from "@/lib/shared/rail-map/types";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: the map is drawn for no address, so it holds no chain figures; its sheets hold their receipts";

const INFO = "/ethereum/liquity-v2/info";

export default function ProtocolMapView({ model }: { model: RailModel }) {
  const registry = useReceiptRegistry();
  const corner = (
    <div className="space-y-1" data-liquity-protocol-map-corner="">
      <p className="font-semibold text-foreground">Liquity V2 protocol map</p>
      <p className="max-w-xs leading-relaxed text-rb-500">
        Every branch and line Liquity V2 has on Ethereum. A Trove's map shows one address in one branch.
      </p>
      <Link href={INFO} className="text-rb-500 hover:text-foreground" data-liquity-protocol-map-back="">
        ← Liquity V2 info
      </Link>
    </div>
  );
  return (
    <div data-liquity-protocol-map-page="">
      <ProvReceiptsScope registry={registry}>
        <section
          data-liquity-protocol-map=""
          data-prov-scope="liquity-protocol-map"
          data-anatomy="O12·liquity-v2-protocol"
        >
          <LiquityOneMap model={model} anyone corner={corner} closeHref={INFO} />
        </section>
      </ProvReceiptsScope>
      <ProvInspectorLayer />
    </div>
  );
}
