import type { Metadata } from "next";
import { eventMetadata, decodeEventId } from "@/lib/shared/page-metadata";
import { accountNumberId, dolomiteNameParts, normalizeAccountNumber } from "@/lib/dolomite/asset-catalog";
import { loadDolomitePositionTail } from "@/lib/dolomite/position-page-data";
import { dolomitePageFixturePath } from "@/lib/dolomite/position-page-fixture";
import { dolomiteEventHeading, dolomiteEventPageDescription } from "@/lib/dolomite/explorer";
import DolomitePositionPage from "../../page";

interface Props {
  params: Promise<{ owner: string; accountNumber: string; eventId: string }>;
  /** The parent page reads `?fixture=` off this. */
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Restated (not re-exported — see twitter-image.tsx's own header on why Next
// needs the literal declaration in every file that carries it): the route
// renders per request over a `no-store` backend read, same as the parent.
export const dynamic = "force-dynamic";

// NOT reused from the parent (`../../page`'s own `generateMetadata`) — this
// segment names the EVENT, which the parent's metadata knows nothing about.
// `loadDolomitePositionTail` is the same `cache()`-wrapped read the parent
// page and its own opengraph-image already call, so finding the event here
// costs no second backend round trip within one request.
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { owner: rawOwner, accountNumber: rawAccount, eventId } = await params;
  const decoded = decodeEventId(eventId);
  const accountNumber = normalizeAccountNumber(rawAccount);
  const owner = rawOwner.toLowerCase();
  // A fixture page reads nothing live, for its title either.
  const sp = await searchParams;
  const fixtureName = Array.isArray(sp.fixture) ? sp.fixture[0] : sp.fixture;
  const fixture = dolomitePageFixturePath(fixtureName, process.env, process.cwd());
  const tail =
    !fixture && ADDRESS.test(rawOwner) && accountNumber != null
      ? await loadDolomitePositionTail(owner, accountNumber)
      : null;
  const event = tail?.events?.find((e) => e.id === decoded) ?? null;
  return eventMetadata({
    session: "dolomite",
    positionNoun: accountNumber != null ? dolomiteNameParts(accountNumber).noun : undefined,
    subject: accountNumberId(rawAccount),
    canonicalPath: `/ethereum/dolomite/${rawOwner}/${rawAccount}/event/${encodeURIComponent(decoded)}`,
    event: event ? { actionLabel: dolomiteEventHeading(event), timestamp: event.timestamp } : null,
    description: event ? dolomiteEventPageDescription(owner, accountNumber ?? rawAccount, event.timestamp) : undefined,
  });
}

// The event page (rails-ops TO-DO-ui-jobs 236): the parent account page's
// server half, same params; its client half (`DolomitePositionView`) reads
// `eventId` from the route and draws the sub-nav and the event's card in page
// mode with the shared column (`ChainTruthTimeline`'s `eventPage`). The card
// reads the account's history, so the read is the parent's.
export default async function DolomiteEventPage({ params, searchParams }: Props) {
  return DolomitePositionPage({ params, searchParams });
}
