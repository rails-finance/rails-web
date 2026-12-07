"use client";

// How one wallet traded through CoW Protocol (ui-jobs 988): the wallet heading,
// then the rail map (components/shared/rail-map/rail-map.tsx, the CoW family
// over the token groups the server listed) on the model the server built
// (lib/cow/rail-map.ts), as the Compound V3 map page draws it. Under the map,
// the block the answer stands at, where its record of ETH sells starts where
// that is late, and what it does not count, each with its reason.
// `?group=<id>` opens a token group's map.

import { Suspense, useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import { cowRailFamily } from "@/lib/cow/rail-map";
import type { CowMapState } from "@/lib/cow/rail-map-page";
import { COW_TERMS } from "@/lib/cow/terms";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (RailMap), which hold their receipts";

const blockText = (b: number) => b.toLocaleString("en-US");

export default function CowMapView({ address, state }: { address: string; state: CowMapState }) {
  const registry = useReceiptRegistry();
  const ok = state.kind === "ok" ? state : null;
  const groups = ok?.groups ?? null;
  const ethflowRead = ok?.ethflowRead ?? false;
  // One family object per groups list: the map keys its colours by it.
  const family = useMemo(() => (groups ? cowRailFamily(groups, { ethflowRead }) : null), [groups, ethflowRead]);
  return (
    <div className="py-8 space-y-6" data-cow-map-page="">
      <DetailTopRow
        session="cow"
        wallet={address}
        owner={{ wallet: address, pending: false }}
        // The recency alone over the map (ui-jobs 961).
        showPrices={false}
        tools={false}
      />
      {state.kind === "unread" && (
        <p className="text-sm text-rb-500">The index did not answer for this wallet. Reload to try again.</p>
      )}
      {ok && family && (
        <ProvReceiptsScope registry={registry}>
          <section data-cow-map="" data-prov-scope="cow-map" data-anatomy="O12·cow" className="space-y-2">
            {ok.model.gap != null && (
              <p className="text-sm leading-relaxed text-rb-500" data-cow-map-gap={ok.model.gap}>
                {railGapLine(ok.model.gap)}
              </p>
            )}
            <Suspense fallback={null}>
              <RailMap family={family} model={ok.model} address={address} />
            </Suspense>
          </section>
          <section className="space-y-3 text-sm leading-relaxed text-rb-500" data-anatomy="O12.1·cow">
            <p data-cow-map-served={ok.block}>
              The map reads the Trade logs of {COW_TERMS.settlement} on Ethereum through block {blockText(ok.block)}.
            </p>
            {ok.ethflowFrom && (
              <p data-cow-map-ethflow-from={ok.ethflowFrom.block ?? ""}>
                {ok.ethflowFrom.reason.charAt(0).toUpperCase()}
                {ok.ethflowFrom.reason.slice(1)}.
              </p>
            )}
            {ok.notCounted.length > 0 && (
              <>
                <p>The list below names what this map does not count, each with the reason.</p>
                <ul className="list-disc space-y-1 pl-5" data-cow-map-not-counted="">
                  {ok.notCounted.map((x) => (
                    <li key={x.id} data-not-counted={x.id}>
                      {x.reason}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
