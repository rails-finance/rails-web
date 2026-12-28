// A vault holder's page with no holding to draw: what was typed named no
// address, or the vault did not answer. The heading stands, and the page says
// which.

import Link from "next/link";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { VaultHolderTerms } from "@/components/vaults/holder-terms";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";
import { searchedNameOf } from "@/lib/wallet/searched-name";

/** What the address in the path resolved to. */
export interface HolderLookup {
  address: string | null;
  /** The name typed in the path, where it resolved to the address. */
  ensName?: string | null;
  typed: string;
  error: string | null;
}

/** What a holding cannot be stated without: the vault's answer, its share
 *  token's decimals, the address's balance, or its place in Rails's list of vaults. */
export type HoldingUnread = "vault" | "decimals" | "balance" | "roster";

const UNREAD_WHY: Record<HoldingUnread, string> = {
  vault: "Ethereum did not answer for this vault just now, so no figure is stated for this address.",
  decimals: "The decimals of this vault's shares were not read just now, so no figure is stated for this address.",
  balance:
    "The vault did not answer how many shares this address holds just now, so whether the holding is open or closed is not known and no figure is stated.",
  roster: "Rails could not read its list of vaults just now, so no figure is stated for this address.",
};

export function VaultHolderUnread({
  session,
  vaultHref,
  vaultName,
  lookup,
  why = "vault",
}: {
  session: VaultHolderTerms["session"];
  vaultHref: string;
  vaultName: string;
  lookup: HolderLookup;
  /** What was not read, where the address was found. */
  why?: HoldingUnread;
}) {
  return (
    <div className="space-y-6 py-8">
      <DetailTopRow
        session={session}
        fallbackHref={vaultHref}
        wallet={lookup.address ?? undefined}
        owner={{
          wallet: lookup.address,
          searchedName: searchedNameOf(lookup.ensName),
          filterProtocol: null,
          bookmark: false,
        }}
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
          <>
            No address is recorded for {lookup.typed} on {lookup.error === "unresolved-basename" ? "Base" : "Ethereum"}{" "}
            at the time of this read.
          </>
        ) : (
          <>{UNREAD_WHY[why]}</>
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
