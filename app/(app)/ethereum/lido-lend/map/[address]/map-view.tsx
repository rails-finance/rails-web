"use client";

// How one address used Lido Lend on Ethereum: the wallet heading and its
// trail ("Lido Lend map" the protocol menu's first row, ticked here), then
// Morpho's rail map family over the market and the vault the server listed,
// on the model the server built (lib/lido-lend/rail-map.ts).

import { Suspense, useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { lidoLendTrail } from "@/components/protocol/lido-lend/lido-lend-trail";
import { LidoLendFixtureNote } from "@/components/protocol/lido-lend/lido-lend-fixture-note";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import type { RailFamily } from "@/lib/shared/rail-map/family";
import { morphoRailFamily } from "@/lib/morpho/rail-map-family";
import { LIDO_LEND_RAIL_COPY } from "@/lib/lido-lend/rail-copy";
import type { MorphoMapViewState } from "@/app/(app)/ethereum/morpho/map/[address]/map-view";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (RailMap), which hold their receipts";

export default function LidoLendMapView({
  address,
  state,
  fixture = false,
}: {
  address: string;
  state: MorphoMapViewState;
  fixture?: boolean;
}) {
  const registry = useReceiptRegistry();
  const groups = state.kind === "ok" ? state.groups : null;
  // One family object per groups list: the map keys its colours by it.
  // Morpho's family under Lido Lend's name: the centre, the key, the
  // holder's words and the pop-ups name Lido Lend.
  const family = useMemo(() => {
    if (!groups) return null;
    const f = morphoRailFamily(groups, LIDO_LEND_RAIL_COPY);
    return {
      ...f,
      id: "lido-lend",
      protocol: { icon: "lido-lend", name: "Lido Lend" },
      keySwatches: (group: string | null) =>
        f.keySwatches(group).map((x) => (x.colour === "outside" ? { ...x, name: "Outside Lido Lend" } : x)),
      words: {
        ...f.words,
        mapLabel: "Lido Lend rail map",
        holderEmpty: "This map shows how this address used Lido Lend.",
      },
    } as unknown as RailFamily;
  }, [groups]);
  const outsideUsed =
    state.kind === "ok" && Object.values(state.model.routes).some((r) => r.market == null && r.state === "used");
  return (
    <div className="py-8 space-y-6" data-lido-lend-map-page="">
      <DetailTopRow
        session="lido-lend"
        wallet={address}
        owner={{ wallet: address, pending: false, trail: lidoLendTrail(address) }}
        showPrices={false}
        tools={false}
      />
      {fixture && <LidoLendFixtureNote />}
      {state.kind === "unread" && (
        <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
      )}
      {state.kind === "ok" && family && (
        <ProvReceiptsScope registry={registry}>
          <section
            data-lido-lend-map=""
            data-prov-scope="lido-lend-map"
            data-anatomy="O12·lido-lend"
            className="space-y-2"
          >
            {state.model.gap != null && (
              <p className="text-sm leading-relaxed text-rb-500" data-lido-lend-map-gap={state.model.gap}>
                {railGapLine(state.model.gap)}
              </p>
            )}
            {state.model.gap == null && state.groups.length === 0 && !outsideUsed && (
              <p className="text-sm leading-relaxed text-rb-500" data-lido-lend-map-empty="">
                This address has no Lido Lend position or vault shares on Ethereum in Rails’ index.
              </p>
            )}
            {!(state.model.gap != null && state.groups.length === 0) && (
              <Suspense fallback={null}>
                <RailMap key={state.model.tx?.hash ?? "all"} family={family} model={state.model} address={address} />
              </Suspense>
            )}
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
