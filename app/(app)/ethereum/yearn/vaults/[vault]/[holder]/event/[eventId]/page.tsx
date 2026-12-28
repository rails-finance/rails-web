// ONE EVENT — /ethereum/yearn/vaults/<vault>/<holder>/event/<id>.
// ----------------------------------------------------------------------------
// The holding's page one segment up, opened on this event
// (lib/shared/event-landing.ts).
//
// THE ID IS A CHAIN COORDINATE — `txHash:logIndex`, percent-encoded into one
// opaque segment.
//
// The holding's page draws its events only where the replayed balance equalled
// `balanceOf` at the page's block, so a check that failed draws no card here
// either.
//
// ── THERE IS NO SHARE IMAGE ON THIS ROUTE, AND IT IS A FACT, NOT AN OMISSION ─
// The other two vault families' event cards are drawn from the STORED TAIL —
// one read through this deployment's own proxy, no chain call — because an
// image route must not run the timeline's own log sweeps on a free parameter
// (lib/vaults/event-share-card.ts). Yearn keeps NO stored tail, deliberately:
// it sweeps the whole life every request (see the "NO STORED TAIL, AND THAT IS
// A CHOICE" block in lib/sources/chain/yearn-ethereum-vault-timeline.ts). So
// there is nothing here an image route could read cheaply, and the half it
// could not read is not invented: a Yearn event link unfurls with Yearn's own
// explorer card, which `eventMetadata`'s `image: "explorer"` asks for.
//
// This is a DIFFERENT absence from the holding page's missing position card.
// That one is about the daily census, which Yearn has none of
// (TO-DO-infra-and-backend §5.4); this one is about the history store, which
// Yearn has none of by choice. The day a Yearn life earns a
// `YEARN_VAULT_TAIL_VERSION`, this route gets the same three files the other
// two carry and nothing else here changes.

import type { Metadata } from "next";

import { eventMetadata, decodeEventId } from "@/lib/shared/page-metadata";
import { vaultEventPageDescription } from "@/lib/vaults/explorer";
import { yearnVaultHref } from "@/lib/vaults/routes";
import { yearnRosterEntry } from "@/lib/yearn/vault-roster";
import YearnVaultHoldingPage from "../../page";

interface Props {
  params: Promise<{ vault: string; holder: string; eventId: string }>;
  searchParams: Promise<{ fixture?: string | string[] }>;
}

// Restated rather than re-exported (Next reads this segment option by static
// analysis of THIS file): the route renders per request, same as the parent.
export const dynamic = "force-dynamic";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

// The EVENT's own canonical, and the vault's name off the static catalogue —
// no call of any kind. The verb is NOT in the title: naming it would mean
// finding the event, and finding a Yearn event means sweeping its whole life,
// which is not something a title is worth. So this states the holding, on the
// event's own path, which is what `eventMetadata` answers with when no event
// was found — the same words a windowed family's older event gets.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { vault, holder, eventId } = await params;
  const address = vault.toLowerCase();
  const decoded = decodeEventId(eventId);
  const vaultName = (await yearnRosterEntry(address))?.name;
  return eventMetadata({
    session: "yearn",
    subject: ADDRESS.test(holder) ? holder.toLowerCase() : decodeURIComponent(holder),
    market: vaultName,
    canonicalPath: `${yearnVaultHref(address, holder)}/event/${encodeURIComponent(decoded)}`,
    event: null,
    description: vaultEventPageDescription(
      "yearn",
      "ethereum",
      vaultName ?? null,
      address,
      ADDRESS.test(holder) ? holder.toLowerCase() : holder,
      null,
    ),
    image: "explorer",
  });
}

export default async function YearnVaultEventPage({ params, searchParams }: Props) {
  const { vault, holder } = await params;
  return YearnVaultHoldingPage({ params: Promise.resolve({ vault, holder }), searchParams });
}
