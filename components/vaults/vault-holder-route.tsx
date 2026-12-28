// A vault holder's page around the holding its route reads, on every family.
// The heading paints at once and the holding streams in, since a long history
// takes seconds to read.

import { Suspense } from "react";
import { FocusSourceGate } from "@/components/shared/aim-gate";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { SkeletonBlock } from "@/components/shared/skeleton-card";
import type { VaultHolderTerms } from "@/components/vaults/holder-terms";
import { VaultHolderPositionPage } from "@/components/vaults/vault-holder-position-page";
import { VaultHolderUnread, type HolderLookup, type HoldingUnread } from "@/components/vaults/vault-holder-unread";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { VaultHolderData } from "@/lib/vaults/holder-data";
import { searchedNameOf } from "@/lib/wallet/searched-name";

interface Props {
  session: VaultHolderTerms["session"];
  vaultHref: string;
  vaultName: string;
  vaultSymbol: string | null;
  /** The vault as read, which says whether it can be focused. */
  source: Parameters<typeof FocusSourceGate>[0]["source"];
  lookup: HolderLookup;
  /** What was not read, where nothing can be stated of the address. */
  holding: Promise<VaultHolderData | HoldingUnread>;
}

async function Holding(p: Props) {
  const data = await p.holding;
  if (typeof data === "string") return <VaultHolderUnread {...p} why={data} />;
  return (
    <VaultHolderPositionPage key={`${data.vault.address}:${data.holder}`} data={data} typedName={p.lookup.ensName} />
  );
}

/** Whether the page's reads found the address in the vault, for its name and
 *  kind (`HolderFactsGate`). */
export const holdingFound = (holding: Props["holding"]): Promise<boolean> =>
  holding.then(
    (d) => typeof d !== "string" && (BigInt(d.shares.raw) > BigInt(0) || d.events.rows.length > 0),
    () => false,
  );

export function VaultHolderRoute(p: Props) {
  return (
    <FocusSourceGate source={p.source} chain={1} what="This vault">
      <Suspense
        fallback={
          <div className="space-y-10 py-8" data-skel-section="vault-holder-pending">
            <DetailTopRow
              session={p.session}
              fallbackHref={p.vaultHref}
              wallet={p.lookup.address ?? undefined}
              owner={{
                wallet: p.lookup.address,
                searchedName: searchedNameOf(p.lookup.ensName),
                filterProtocol: null,
                position: { market: p.vaultSymbol, noun: POSITION_NOUN[p.session] },
              }}
              tools={false}
              showPrices={false}
              showStamp={false}
            />
            <SkeletonBlock height={260} />
            <SkeletonBlock height={480} />
          </div>
        }
      >
        <Holding {...p} />
      </Suspense>
    </FocusSourceGate>
  );
}
