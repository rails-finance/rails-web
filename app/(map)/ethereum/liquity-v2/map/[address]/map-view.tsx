"use client";

// How one address used Liquity V2 (ui-jobs 875): the one map
// (components/protocol/liquity/liquity-one-map.tsx, ui-jobs 997) on the model
// the server built (lib/liquity-v2/rail-map.ts), taking the whole page
// (app/(map), ui-jobs 1000) with its controls floating over it: the wallet's
// name and the way back to it top left, the recency by the Key; `?tx=`'s
// routes lit under the transaction's strip (O13.5).

import Link from "next/link";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RecencyStamp } from "@/components/shared/recency-stamp";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { shortAddress } from "@/lib/shared/asset-roster";
import { TxStrip } from "@/components/shared/rail-map/rail-map";
import { liquityV2MapHref } from "@/lib/liquity-v2/map-routes";
import { LiquityOneMap } from "@/components/protocol/liquity/liquity-one-map";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import type { RailModel } from "@/lib/shared/rail-map/types";
import type { LiquityMapMark } from "@/lib/liquity-v2/rail-map-page";
import type { LiquityUnservedParty } from "@/lib/liquity-v2/rail-one-map";
import { walletHref } from "@/lib/wallet/wallet-filters";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the one map's sheets (RailOneMap), which hold their receipts";

export type LiquityMapViewState = { kind: "ok"; model: RailModel } | { kind: "unread" };

export default function LiquityMapView({
  address,
  state,
  mark = { focus: null, marked: [], tx: null, notice: null },
  unserved = [],
  fixture = null,
}: {
  address: string;
  state: LiquityMapViewState;
  /** What `?tx=` and `?focus=` mark (`liquityMapMark`). */
  mark?: LiquityMapMark;
  /** A fixture's third parties the answer does not serve yet. */
  unserved?: LiquityUnservedParty[];
  /** The fixture's name, where the page reads one. */
  fixture?: string | null;
}) {
  const registry = useReceiptRegistry();
  const ens = useEnsName(address);
  const back = walletHref(address, "liquity-v2");
  // Top left from md up: the wallet, the way back to it, and what the map
  // says about its reading.
  const corner = (
    <div className="space-y-1" data-liquity-map-corner="">
      <p className="font-semibold text-foreground" data-liquity-map-wallet={address}>
        {ens ?? shortAddress(address)}
      </p>
      <Link href={back} className="text-rb-500 hover:text-foreground" data-liquity-map-back="">
        ← back to the wallet
      </Link>
      {state.kind === "ok" && state.model.gap != null && (
        <p className="max-w-xs leading-relaxed text-rb-500" data-liquity-map-gap={state.model.gap}>
          {railGapLine(state.model.gap)}
        </p>
      )}
      {fixture && (
        <p className="text-rb-500" data-one-fixture={fixture}>
          Fixture data ({fixture}); the rows are made up.
        </p>
      )}
    </div>
  );
  return (
    <div data-liquity-map-page="">
      {state.kind === "unread" && (
        <div className="space-y-3 px-4 py-8 md:px-8">
          {corner}
          <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
        </div>
      )}
      {state.kind === "ok" && (
        <ProvReceiptsScope registry={registry}>
          <section data-liquity-map="" data-prov-scope="liquity-map" data-anatomy="O12·liquity-v2">
            <LiquityOneMap
              model={state.model}
              address={address}
              unserved={unserved}
              focus={mark.focus}
              marked={mark.marked}
              bright={mark.bright}
              corner={corner}
              recency={<RecencyStamp compact />}
              strip={
                mark.tx ? (
                  <TxStrip
                    tx={mark.tx}
                    clearHref={`${liquityV2MapHref(address)}${fixture ? `?fixture=${fixture}` : ""}`}
                    chainId={1}
                    zapLine={null}
                  />
                ) : mark.notice ? (
                  <p className="text-rb-500" data-rail-tx-notice="">
                    {mark.notice}
                  </p>
                ) : undefined
              }
              closeHref={back}
            />
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
