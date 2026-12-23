// The event page: the parent position page's server half, same params; its
// client half reads `eventId` from the route and draws the event's card in
// page mode with the shared column (`ChainTruthTimeline`'s `eventPage`). An
// activation step attached to its core action (lib/lido-lend/same-tx.ts) has
// no page of its own: its id redirects (307) to the action's page.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { decodeEventId, eventMetadata } from "@/lib/shared/page-metadata";
import { shortAddress } from "@/lib/shared/vault-amount-text";
import { LIDO_LEND_POSITION_ID, lidoLendPositionHref, splitLidoLendPositionId } from "@/lib/lido-lend/deployment";
import { lidoLendEventPageDescription, lidoLendEventPageTitle } from "@/lib/lido-lend/explorer";
import { loadLidoLendPosition } from "@/lib/lido-lend/page-data";
import { lidoLendPageFixturePath } from "@/lib/lido-lend/position-page-fixture";
import LidoLendPositionPage from "../../page";

interface Props {
  params: Promise<{ positionId: string; eventId: string }>;
  /** The parent position page reads `?fixture=` off this. */
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The request asks for a page fixture this deployment serves: such a page
 *  reads nothing live, for its title and its redirect either. */
const fixtured = async (searchParams: Props["searchParams"]) => {
  const { fixture } = await searchParams;
  return lidoLendPageFixturePath(Array.isArray(fixture) ? fixture[0] : fixture, process.env, process.cwd()) != null;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { positionId, eventId } = await params;
  const id = decodeURIComponent(positionId).toLowerCase();
  const { market, account } = splitLidoLendPositionId(id);
  const decoded = decodeEventId(eventId);
  const data =
    LIDO_LEND_POSITION_ID.test(id) && !(await fixtured(searchParams))
      ? await loadLidoLendPosition(id).catch(() => null)
      : null;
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

export default async function LidoLendEventPage({ params, searchParams }: Props) {
  const { positionId, eventId } = await params;
  const id = decodeURIComponent(positionId).toLowerCase();
  if (LIDO_LEND_POSITION_ID.test(id) && !(await fixtured(searchParams))) {
    const data = await loadLidoLendPosition(id).catch(() => null);
    const core = data?.timeline?.attached[decodeEventId(eventId)];
    if (core) {
      const { market, account } = splitLidoLendPositionId(id);
      redirect(`${lidoLendPositionHref(market, account)}/event/${encodeURIComponent(core)}`);
    }
  }
  return LidoLendPositionPage({ params: Promise.resolve({ positionId }), searchParams });
}
