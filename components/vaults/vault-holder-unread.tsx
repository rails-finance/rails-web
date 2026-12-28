// A vault holder's page with no holding to draw: what was typed named no
// address, or the vault did not answer. The heading stands, and the page says
// which.

import Link from "next/link";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { VaultHolderTerms } from "@/components/vaults/holder-terms";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";

/** What the address in the path resolved to. */
export interface HolderLookup {
  address: string | null;
  typed: string;
  error: string | null;
}

export function VaultHolderUnread({
  session,
  vaultHref,
  vaultName,
  lookup,
}: {
  session: VaultHolderTerms["session"];
  vaultHref: string;
  vaultName: string;
  lookup: HolderLookup;
}) {
  return (
    <div className="space-y-6 py-8">
      <DetailTopRow
        session={session}
        fallbackHref={vaultHref}
        wallet={lookup.address ?? undefined}
        owner={{ wallet: lookup.address, filterProtocol: null, bookmark: false }}
        tools={false}
        showPrices={false}
        showStamp={false}
      />
      <p className="max-w-3xl text-sm leading-relaxed text-rb-500" data-lookup-error={lookup.error ?? undefined}>
        {lookup.error === "invalid" ? (
          <>
            That names no address. A holding opens with a 20-byte address starting <code>0x</code>, or an ENS name
            ending <code>.eth</code>.
          </>
        ) : lookup.error ? (
          <>No address is recorded for {lookup.typed} on Ethereum at the time of this read.</>
        ) : (
          <>This vault could not be read from chain just now, so no figure is stated for this address in it.</>
        )}
      </p>
      <p className="text-sm">
        <Link href={vaultHref} className={FOOT_LINK} prefetch={false} data-link="vault-market">
          Open {vaultName}
        </Link>
      </p>
    </div>
  );
}
