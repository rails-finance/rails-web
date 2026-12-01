"use client";

// How one address used Polaris (ui-jobs 931): the page head, then the map
// with two hubs (components/shared/protocol-map/two-hub-map.tsx) in the
// family panel's frame, on the model the server built
// (lib/polaris/peth-hub.ts). The head names the address by its face, the
// heading and the full address, and links up to the wallet and across to
// the pETH account. Each box's "tx" link opens the account's timeline filtered
// to the box's transactions.

import Link from "next/link";
import { Facehash } from "@/components/shared/facehash";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { TwoHubMap } from "@/components/shared/protocol-map/two-hub-map";
import { CARD_PAD_X, INLINE_LINK, SECTION_HEADING } from "@/lib/shared/ui-grammar";
import { POLARIS_BASE_PATH, polarisPethAccountHref } from "@/lib/polaris/routes";
import { pethMapHolderName } from "@/lib/polaris/peth-map-layout";
import type { HubModel } from "@/lib/shared/protocol-map/two-hub";
import type { PethRefusal } from "@/lib/polaris/peth-page-data-shared";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the map (TwoHubMap), whose boxes hold the receipts in this page's scope; the head states only the address";

const POLARIS_MAP_HEADING = "How this address used Polaris";

export type MapViewState =
  | { kind: "ok"; model: HubModel; gap: "reading" | "too_heavy" | null }
  | { kind: "refused"; refusal: PethRefusal }
  | { kind: "unread" };

function MapHead({ address }: { address: string }) {
  return (
    <header className="space-y-2" data-polaris-map-head="" data-anatomy="O12.1·polaris">
      <nav aria-label="Breadcrumb" className="text-sm text-rb-500" data-polaris-map-crumbs="">
        <span>Sepolia</span>
        <span aria-hidden="true"> · </span>
        <Link href={POLARIS_BASE_PATH} prefetch={false} className={INLINE_LINK}>
          Polaris
        </Link>
        <span aria-hidden="true"> · </span>
        <span aria-current="page">Map</span>
      </nav>
      <div className="flex items-center gap-3">
        <Facehash address={address} size={40} />
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-foreground">{POLARIS_MAP_HEADING}</h1>
          <p className="break-all font-mono text-sm text-rb-500" data-polaris-map-address="">
            {address}
          </p>
        </div>
      </div>
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <Link href={`/wallet/${address}`} prefetch={false} className={INLINE_LINK} data-polaris-map-wallet="">
          All protocols for this wallet →
        </Link>
        <Link href={polarisPethAccountHref(address)} prefetch={false} className={INLINE_LINK} data-polaris-map-peth="">
          pETH account and timeline →
        </Link>
      </p>
    </header>
  );
}

export default function MapView({ address, state }: { address: string; state: MapViewState }) {
  const registry = useReceiptRegistry();
  return (
    <div className="py-8 space-y-6" data-polaris-map-page="">
      <MapHead address={address} />
      {state.kind === "refused" && (
        <p className="text-sm text-rb-500" data-polaris-map-refused={state.refusal.code ?? state.refusal.status}>
          {/contract|protocol/i.test(`${state.refusal.code ?? ""} ${state.refusal.reason ?? ""}`)
            ? "This address is a Polaris contract, so it has no map."
            : state.refusal.reason
              ? `The index refused this address: ${state.refusal.reason}`
              : "The index refused this address."}
        </p>
      )}
      {state.kind === "unread" && (
        <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
      )}
      {state.kind === "ok" && (
        <ProvReceiptsScope registry={registry}>
          <section
            className={`rounded-2xl bg-raised ${CARD_PAD_X} py-4`}
            data-polaris-map=""
            data-prov-scope="polaris-map"
            data-anatomy="O12·polaris"
            aria-labelledby="polaris-map-heading"
          >
            <h2 id="polaris-map-heading" className={`${SECTION_HEADING} text-rb-500`}>
              Polaris map
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-rb-500">
              This address sits between the protocols it used: Polaris to its right, other protocols to its left, other
              addresses above. Each box shows a name and one figure; hover for what it does, press to open the rest.
              What moved is written on the line between two places; press a label for every amount on that leg and the
              transactions behind it.
            </p>
            {state.gap != null && (
              <p className="mt-1 text-sm leading-relaxed text-rb-500" data-polaris-map-gap={state.gap}>
                {state.gap === "too_heavy"
                  ? "This address has too many transactions for one page, so the map gives what each place holds now."
                  : "The history of this address is still being read, so the map gives what each place holds now."}
              </p>
            )}
            {state.model.partial && (
              <p className="mt-1 text-sm leading-relaxed text-rb-500" data-polaris-map-partial="">
                The PSM and POLAR legs count the newest transactions the page reads; the other legs count every one.
              </p>
            )}
            <div className="mt-4">
              <TwoHubMap
                model={state.model}
                face={<Facehash address={address} size={34} />}
                name={pethMapHolderName(address)}
                legend={{
                  lines: "A label’s glyph points the way the value moved: ▸ right, ◂ left, ▾ down, ▴ up.",
                  toward:
                    "Blue labels carry value to this address, or back to the zap router from the places it trades with.",
                  labels: "A label opens every amount on its leg and its transactions.",
                }}
              />
            </div>
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
