"use client";

// How one address used Morpho on Ethereum (ui-jobs 963): the wallet heading
// and its trail (H13; "Morpho map" the protocol menu's first row, ticked
// here), then the rail map (components/shared/rail-map/rail-map.tsx, the
// Morpho family over the markets and vaults the server listed) on the model
// the server built (lib/morpho/rail-map.ts). `?market=<key>` opens a
// market's or a vault's map; `?tx=<hash>` draws one transaction's.

import { Suspense, useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { morphoTrail } from "@/components/protocol/morpho/morpho-trail";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import type { RailFamily } from "@/lib/shared/rail-map/family";
import type { RailModel } from "@/lib/shared/rail-map/types";
import { morphoRailFamily } from "@/lib/morpho/rail-map-family";
import { MORPHO_VAULT_ZONES, type MorphoRailGroup } from "@/lib/morpho/rail-map-layout";
import type { MorphoMoreVault } from "@/lib/morpho/rail-map";
import { usePageFixture } from "@/components/shared/page-fixture";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (RailMap), which hold their receipts";

/** A vault past the map's bound (`MORPHO_VAULT_ZONES`), in the list under
 *  the map; `href` its holder page, none for Vault V2. */
export type MorphoMapMoreVault = MorphoMoreVault & { href: string | null };

export type MorphoMapViewState =
  | {
      kind: "ok";
      model: RailModel;
      groups: MorphoRailGroup[];
      moreVaults: MorphoMapMoreVault[];
      /** The answer's reason a vault zone draws no routes, where one does not. */
      vaultHistory: string | null;
    }
  | { kind: "unread" };

/** The line over a fixture's map (lib/morpho/rail-map-fixture.ts). */
export const MORPHO_FIXTURE_BANNER =
  "Fixture data: this account is made up, to show the map before Rails serves Morpho’s history.";

export default function MorphoMapView({ address, state }: { address: string; state: MorphoMapViewState }) {
  const registry = useReceiptRegistry();
  // The answer is a fixture's (the page set the context once the file was read): the page says so.
  const fixture = usePageFixture() != null;
  const groups = state.kind === "ok" ? state.groups : null;
  // One family object per groups list: the map keys its colours by it.
  const family = useMemo(() => (groups ? (morphoRailFamily(groups) as unknown as RailFamily) : null), [groups]);
  // A route outside the markets the address used (As liquidator).
  const outsideUsed =
    state.kind === "ok" && Object.values(state.model.routes).some((r) => r.market == null && r.state === "used");
  return (
    <div className="py-8 space-y-6" data-morpho-map-page="">
      <DetailTopRow
        session="morpho"
        wallet={address}
        owner={{ wallet: address, pending: false, trail: morphoTrail(address) }}
        // The recency alone over the map (ui-jobs 961).
        showPrices={false}
        tools={false}
      />
      {fixture && (
        <p
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          role="note"
          data-morpho-map-fixture=""
        >
          {MORPHO_FIXTURE_BANNER}
        </p>
      )}
      {state.kind === "unread" && (
        <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
      )}
      {state.kind === "ok" && family && (
        <ProvReceiptsScope registry={registry}>
          <section data-morpho-map="" data-prov-scope="morpho-map" data-anatomy="O12·morpho" className="space-y-2">
            {state.model.gap != null && (
              <p className="text-sm leading-relaxed text-rb-500" data-morpho-map-gap={state.model.gap}>
                {railGapLine(state.model.gap)}
              </p>
            )}
            {state.model.gap == null && state.groups.length === 0 && !outsideUsed && (
              <p className="text-sm leading-relaxed text-rb-500" data-morpho-map-empty="">
                This address has no Morpho market or vault on Ethereum in Rails’ index.
              </p>
            )}
            {/* A gap with no market or vault to draw: the line alone. */}
            {!(state.model.gap != null && state.groups.length === 0) && (
              <Suspense fallback={null}>
                {/* A new transaction is a new map: its pop-up closes. */}
                <RailMap key={state.model.tx?.hash ?? "all"} family={family} model={state.model} address={address} />
              </Suspense>
            )}
            {state.vaultHistory && (
              <p className="text-sm leading-relaxed text-rb-500" data-morpho-map-vault-history="">
                {state.vaultHistory}
              </p>
            )}
            {state.moreVaults.length > 0 && <MoreVaults vaults={state.moreVaults} />}
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}

/** The vaults past the map's bound, under the map (ui-jobs 963): each one's
 *  name, whether the holding is open or closed, and the holder's share of
 *  an open one. */
function MoreVaults({ vaults }: { vaults: MorphoMapMoreVault[] }) {
  const n = vaults.length;
  return (
    <div className="space-y-2 pt-2 text-sm text-rb-500" data-morpho-map-more-vaults="" data-anatomy="O12.1·morpho">
      <h3 className="font-medium text-foreground">{`${n} more ${n === 1 ? "vault" : "vaults"}`}</h3>
      <p>{`The map draws the first ${MORPHO_VAULT_ZONES} vaults. The list below names the rest.`}</p>
      <ul className="flex flex-col gap-1.5">
        {vaults.map((v) => (
          <li key={v.address} className="flex flex-wrap items-baseline gap-x-2" data-morpho-map-more-vault={v.address}>
            {v.href ? (
              <a href={v.href} className={INLINE_LINK}>
                {v.name}
              </a>
            ) : (
              <span className="text-foreground">{v.name}</span>
            )}
            <span>
              {v.live ? (v.share ? `Open · ${v.share} of the vault` : "Open") : "Closed"}
              {v.asOf && ` · ${v.asOf}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
