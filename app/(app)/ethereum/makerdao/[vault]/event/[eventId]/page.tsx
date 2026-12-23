import type { Metadata } from "next";
import { eventMetadata, decodeEventId } from "@/lib/shared/page-metadata";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import { isMakerDAOEvent } from "@/lib/shared/types/event-shape";
import { makerdaoEventPageDescription, makerdaoEventPageTitle } from "@/lib/makerdao/explorer";
import { loadMakerVaultTail } from "@/lib/makerdao/position-page-data";
import { makerFixturePath, readMakerFixture } from "@/lib/makerdao/position-page-fixture";
import MakerVaultPage from "../../page";

interface Props {
  params: Promise<{ vault: string; eventId: string }>;
  /** The parent position page reads `?folders=` off this to choose which
   *  timeline read its tail makes, so this segment carries it through. */
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Restated (not re-exported — see twitter-image.tsx's own header on why Next
// needs the literal declaration in every file that carries it): the route
// renders per request over a `no-store` backend read, same as the parent.
export const dynamic = "force-dynamic";

// NOT reused from the parent (`../../page`'s own `generateMetadata`) — this
// segment names the EVENT, which the parent's metadata knows nothing about.
// `loadMakerVaultTail` is the same read the parent page and its own
// opengraph-image already call, so finding the event here costs no second
// backend round trip within one request.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { vault, eventId } = await params;
  const decoded = decodeEventId(eventId);
  // The same test the page decides on, so both reach one `cache()` entry. A
  // grouped answer names only the ungrouped events, so an event inside a
  // folder falls back to the generic metadata.
  const query = await searchParams;
  const grouped = servedFoldersFromParam(query.folders);
  // A fixture page's title reads its file, as its body does.
  const fixtureName = Array.isArray(query.fixture) ? query.fixture[0] : query.fixture;
  const file = makerFixturePath(fixtureName, process.env, process.cwd());
  const tail = file ? await readMakerFixture(file, vault) : await loadMakerVaultTail(vault, grouped);
  const event = tail?.events?.find((e) => e.id === decoded) ?? null;
  return eventMetadata({
    session: "makerdao",
    subject: vault,
    market: tail?.chain?.ilk ?? tail?.summary?.ilk,
    canonicalPath: `/ethereum/makerdao/${vault}/event/${encodeURIComponent(decoded)}`,
    event: event ? { actionLabel: makerdaoEventPageTitle(event), timestamp: event.timestamp } : null,
    description:
      event && isMakerDAOEvent(event)
        ? makerdaoEventPageDescription(event.context.data.ilk, vault, event.timestamp)
        : undefined,
  });
}

// THIN: renders the exact same parent vault page, same params — the nested
// `event/[eventId]` segment sits inside the same `[vault]` layout, so every
// provider still wraps it. `MakerVaultDetailView` reads `useParams().eventId`
// and draws the sub-nav and the event's card in page mode beside the shared
// column (`ChainTruthTimeline`'s `eventPage`, ui-jobs 236). `params` here carries an extra `eventId`
// key the parent's own `Props` type doesn't declare; passing the same promise
// through is still structurally valid (the parent only reads `vault` off it).
export default async function MakerdaoEventPage({ params, searchParams }: Props) {
  return MakerVaultPage({ params, searchParams });
}
