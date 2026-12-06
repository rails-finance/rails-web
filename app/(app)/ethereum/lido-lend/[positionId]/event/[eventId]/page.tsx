// The event page: the parent position page's server half, same params; its
// client half reads `eventId` from the route and draws the event's card in
// page mode with the shared column (`ChainTruthTimeline`'s `eventPage`). An
// activation step attached to its core action (lib/lido-lend/same-tx.ts) has
// no page of its own: its id answers with a 308 to the action's page.
import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { decodeEventId, eventMetadata } from "@/lib/shared/page-metadata";
import { shortAddress } from "@/lib/shared/vault-amount-text";
import { LIDO_LEND_POSITION_ID, lidoLendPositionHref, splitLidoLendPositionId } from "@/lib/lido-lend/deployment";
import { lidoLendEventPageDescription, lidoLendEventPageTitle } from "@/lib/lido-lend/explorer";
import { loadLidoLendPosition } from "@/lib/lido-lend/page-data";
import LidoLendPositionPage from "../../page";

interface Props {
  params: Promise<{ positionId: string; eventId: string }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { positionId, eventId } = await params;
  const id = decodeURIComponent(positionId).toLowerCase();
  const { market, account } = splitLidoLendPositionId(id);
  const decoded = decodeEventId(eventId);
  const data = LIDO_LEND_POSITION_ID.test(id) ? await loadLidoLendPosition(id).catch(() => null) : null;
  const shown = data?.timeline?.attached[decoded] ?? decoded;
  const event = data?.timeline?.events.find((e) => e.id === shown) ?? null;
  return eventMetadata({
    session: "lido-lend",
    subject: shortAddress(account),
    canonicalPath: `${lidoLendPositionHref(market, account)}/event/${encodeURIComponent(shown)}`,
    event: event ? { actionLabel: lidoLendEventPageTitle(event), timestamp: event.timestamp } : null,
    description: event ? lidoLendEventPageDescription(account, event.timestamp) : undefined,
  });
}

export default async function LidoLendEventPage({ params }: Props) {
  const { positionId, eventId } = await params;
  const id = decodeURIComponent(positionId).toLowerCase();
  if (LIDO_LEND_POSITION_ID.test(id)) {
    const data = await loadLidoLendPosition(id).catch(() => null);
    const core = data?.timeline?.attached[decodeEventId(eventId)];
    if (core) {
      const { market, account } = splitLidoLendPositionId(id);
      permanentRedirect(`${lidoLendPositionHref(market, account)}/event/${encodeURIComponent(core)}`);
    }
  }
  return LidoLendPositionPage({ params: Promise.resolve({ positionId }) });
}
