// ONE EVENT — /ethereum/morpho/vaults/<vault>/<holder>/event/<id>.
// ----------------------------------------------------------------------------
// The holding's page one segment up, opened on this event
// (lib/shared/event-landing.ts).
//
// THE ID IS A CHAIN COORDINATE — `txHash:logIndex`, percent-encoded into one
// opaque segment.
//
// The holding's page draws its events only where the replayed balance equalled
// `balanceOf` at the page's block, so a check that failed draws no event here
// either. The title and the share image read the stored rows, no chain call.

import { metaMorphoEventMetadata, type MetaMorphoEventParams } from "@/components/vaults/metamorpho-event-metadata";
import { vaultHolderFixture } from "@/lib/vaults/holder-fixture";
import EthereumMorphoVaultPositionPage from "../../page";

interface Props extends MetaMorphoEventParams {
  searchParams: Promise<{ fixture?: string | string[] }>;
}

// Restated rather than re-exported (Next reads this segment option by static
// analysis of THIS file): the route renders per request, same as the parent.
export const dynamic = "force-dynamic";

export async function generateMetadata(props: Props) {
  // A fixture page reads nothing live, for its title either.
  const { vault, holder } = await props.params;
  if (await vaultHolderFixture("morpho", props.searchParams, vault.toLowerCase(), decodeURIComponent(holder)))
    return { title: "Vault event · Ethereum" };
  return metaMorphoEventMetadata(1, props);
}

export default async function EthereumMorphoVaultEventPage({ params, searchParams }: Props) {
  const { vault, holder } = await params;
  return EthereumMorphoVaultPositionPage({ params: Promise.resolve({ vault, holder }), searchParams });
}
