// ONE EVENT — /ethereum/aave-v3/vaults/<vault>/<holder>/event/<id>.
// ----------------------------------------------------------------------------
// The holding's page one segment up, opened on this event
// (lib/shared/event-landing.ts).
//
// THE ID IS A CHAIN COORDINATE — `txHash:logIndex`, percent-encoded into one
// opaque segment.
//
// The holding's page draws its events only where the replayed balance equalled
// `balanceOf` at the page's block, so a check that failed draws no card here
// either. An event older than the newest `VAULT_TIMELINE_DRAW_ROWS` is not
// among the events the page holds, and the landing says so.

import type { Metadata } from "next";

import { eventMetadata, decodeEventId } from "@/lib/shared/page-metadata";
import { vaultEventPageDescription } from "@/lib/vaults/explorer";
import { findVaultTailEvent } from "@/lib/vaults/event-share-card";
import { vaultHolderFixture } from "@/lib/vaults/holder-fixture";
import { ethereumVaultHref } from "@/lib/vaults/routes";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { AAVE_VAULT_TAIL_VERSION } from "@/lib/shared/vault-holder-timeline";
import { vaultT1Kind } from "@/lib/vaults/head-words";
import { ssrHop } from "@/lib/shared/listing-ssr";
import AaveEthereumVaultPositionPage from "../../page";

interface Props {
  params: Promise<{ vault: string; holder: string; eventId: string }>;
  searchParams: Promise<{ fixture?: string | string[] }>;
}

// Restated rather than re-exported (Next reads this segment option by static
// analysis of THIS file): the route renders per request, same as the parent.
export const dynamic = "force-dynamic";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

// NOT reused from the parent (`../../page`'s own `generateMetadata`) — this
// segment names the EVENT, which the parent's metadata knows nothing about.
//
// It reads the STORED TAIL alone, never the chain: the parent's metadata
// already spends one `loadAaveEthereumVault` on the vault, and a second read
// here would double the cost of every unfurl to name a verb. The tail is the
// same one `opengraph-image.tsx` beside this reads, so a link's title and its
// card agree about what was found. `market` is omitted because Aave's address
// book names vault ADDRESSES, not symbols — there is no name to print without
// a read, and a title is not worth one.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { vault, holder, eventId } = await params;
  const address = vault.toLowerCase();
  const who = holder.toLowerCase();
  const decoded = decodeEventId(eventId);
  // A typed name is resolved by the page, on the server, never by metadata —
  // and the tail is keyed by address, so a name simply finds no event and the
  // title falls back to the position's own.
  // A fixture page reads nothing live, for its title either.
  const fixture = await vaultHolderFixture("aave", searchParams, address, who);
  const event =
    !fixture && ADDRESS.test(address) && ADDRESS.test(who)
      ? await findVaultTailEvent({
          chainId: MAINNET_CHAIN_ID,
          vault: address,
          holder: who,
          eventId: decoded,
          loaderVersion: AAVE_VAULT_TAIL_VERSION,
          ...(await ssrHop()),
        })
      : null;
  return eventMetadata({
    session: "aave-v3",
    subject: ADDRESS.test(who) ? who : decodeURIComponent(holder),
    canonicalPath: `${ethereumVaultHref(address, holder)}/event/${encodeURIComponent(decoded)}`,
    // The head's words (decision 0045). The Explanation's first sentence names
    // the share token, which this metadata does not read (see above).
    event: event ? { actionLabel: vaultT1Kind(event.kind), timestamp: event.timestamp } : null,
    description: event
      ? vaultEventPageDescription("aave-v3", "ethereum", null, address, who, event.timestamp)
      : undefined,
  });
}

export default async function AaveEthereumVaultEventPage({ params, searchParams }: Props) {
  const { vault, holder } = await params;
  return AaveEthereumVaultPositionPage({ params: Promise.resolve({ vault, holder }), searchParams });
}
