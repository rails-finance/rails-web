"use client";

// An Aave V3 family map page (ui-jobs 998): Aave V3's and SparkLend's, the
// one map (components/protocol/aave-v3/aave-v3-one-map.tsx) on the models
// the server built (lib/aave-v3/rail-map-page.ts `aaveFamilyOneState`),
// taking the whole page (app/(map), ui-jobs 1000) with its controls floating
// over it as Liquity V2's map page has them: the wallet's name and the way
// back to it top left, the recency by the Key; `?tx=`'s routes lit under the
// transaction's strip.

import Link from "next/link";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RecencyStamp } from "@/components/shared/recency-stamp";
import { TxStrip } from "@/components/shared/rail-map/rail-map";
import { AaveV3OneMap } from "@/components/protocol/aave-v3/aave-v3-one-map";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { shortAddress } from "@/lib/shared/asset-roster";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import type { AaveOneMapPageState } from "@/lib/aave-v3/rail-map-page";
import { walletHref } from "@/lib/wallet/wallet-filters";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the one map's sheets (RailOneMap), which hold their receipts";

export function AaveOneMapPage({
  address,
  state,
  session,
  clearHref,
  focus = null,
  fixture = null,
  fixtureLine,
}: {
  address: string;
  state: AaveOneMapPageState;
  /** The wallet page's protocol: "aave-v3", "spark". */
  session: string;
  /** The map with no `?tx=`, the strip's way back to all transactions. */
  clearHref: string;
  /** The page's `?focus=`. */
  focus?: string | null;
  /** The fixture's name, where the page reads one. */
  fixture?: string | null;
  /** The corner's line over a fixture's map; absent, "Fixture data (<name>)…". */
  fixtureLine?: string;
}) {
  const registry = useReceiptRegistry();
  const ens = useEnsName(address);
  const back = walletHref(address, session);
  const corner = (
    <div className="space-y-1" data-aave-map-corner="">
      <p className="font-semibold text-foreground" data-aave-map-wallet={address}>
        {ens ?? shortAddress(address)}
      </p>
      <Link href={back} className="text-rb-500 hover:text-foreground" data-aave-map-back="">
        ← back to the wallet
      </Link>
      {state.kind === "ok" && state.model.gap != null && (
        <p className="max-w-xs leading-relaxed text-rb-500" data-aave-map-gap={state.model.gap}>
          {railGapLine(state.model.gap)}
        </p>
      )}
      {fixture && (
        <p className="text-rb-500" data-one-fixture={fixture}>
          {fixtureLine ?? `Fixture data (${fixture}); the rows are made up.`}
        </p>
      )}
    </div>
  );
  const mark = state.kind === "ok" ? state.mark : null;
  return (
    <div data-aave-map-page={session}>
      {state.kind === "unread" && (
        <div className="space-y-3 px-4 py-8 md:px-8">
          {corner}
          <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
        </div>
      )}
      {state.kind === "ok" && (
        <ProvReceiptsScope registry={registry}>
          <section
            data-aave-map=""
            data-prov-scope={session === "aave-v3" ? "aave-map" : `${session}-map`}
            data-anatomy={session === "spark" ? "O12·spark" : "O12·aave-v3"}
          >
            <AaveV3OneMap
              one={state.one}
              model={state.model}
              parts={state.parts}
              reserves={state.reserves}
              address={address}
              focus={mark?.focus ?? focus}
              marked={mark?.marked}
              corner={corner}
              recency={<RecencyStamp compact />}
              strip={
                mark?.tx ? (
                  <TxStrip tx={mark.tx} clearHref={clearHref} chainId={1} zapLine={null} />
                ) : mark?.notice ? (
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
