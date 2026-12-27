import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eventMetadata, decodeEventId } from "@/lib/shared/page-metadata";
import { loadLiquityV1PositionTail } from "@/lib/liquity-v1/position-page-data";
import { readLiquityV1Fixture } from "@/lib/liquity-v1/trove-page-fixture";
import { liquityV1EventHeading, liquityV1EventPageDescription } from "@/lib/liquity-v1/explorer";
import { isLiquityV1Event } from "@/lib/shared/types/event-shape";
import LiquityV1TrovePage from "../../page";

interface Props {
  params: Promise<{ wallet: string; eventId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Restated (not re-exported — see twitter-image.tsx's own header on why Next
// needs the literal declaration in every file that carries it): the parent
// route renders per request (it also reads `?epoch=`, passed through below),
// so this segment does too.
export const dynamic = "force-dynamic";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

// NOT reused from the parent (`../../page`'s own `generateMetadata`) — this
// segment names the EVENT, which the parent's metadata knows nothing about.
// `loadLiquityV1PositionTail` is the same `cache()`-wrapped read the parent
// page and its own opengraph-image already call, so finding the event here
// costs no second backend round trip within one request. `?epoch=` is read
// the same way the parent's own `generateMetadata` does — not at all: the
// subject is the wallet, no life is named in either title, and every event
// across this wallet's whole borrowing history is found by id alone below.
async function readEvent({ params, searchParams }: Props) {
  const { wallet: raw, eventId } = await params;
  const decoded = decodeEventId(eventId);
  const wallet = raw.toLowerCase();
  // A fixture page reads nothing live, for its title either.
  const fixture = await readLiquityV1Fixture((await searchParams).fixture, wallet);
  const tail = fixture ? fixture.page : ADDRESS.test(raw) ? await loadLiquityV1PositionTail(wallet) : null;
  return { raw, wallet, decoded, tail, event: tail?.events?.find((e) => e.id === decoded) ?? null };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { raw, decoded, event } = await readEvent(props);
  return eventMetadata({
    session: "liquity-v1",
    subject: raw,
    canonicalPath: `/ethereum/liquity-v1/${raw}/event/${encodeURIComponent(decoded)}`,
    event: event ? { actionLabel: liquityV1EventHeading(event), timestamp: event.timestamp } : null,
    description: event ? liquityV1EventPageDescription(raw, event.timestamp) : undefined,
  });
}

// The Trove's page with this event chosen (lib/shared/event-landing.ts). The
// page draws one of the wallet's Troves, so an address that names another than
// the event's, or names none where the latest is not it, goes to the event's.
export default async function LiquityV1EventPage({ params, searchParams }: Props) {
  const { wallet, tail, event } = await readEvent({ params, searchParams });
  const query = await searchParams;
  const epoch = event && isLiquityV1Event(event) ? event.context.data.epoch : null;
  const latest = Math.max(...(tail?.summaries ?? []).map((s) => s.epoch));
  if (event && epoch != null && epoch !== (query.epoch == null ? latest : Number(query.epoch))) {
    const named = new URLSearchParams(Object.entries(query).flatMap(([k, v]) => [v ?? []].flat().map((x) => [k, x])));
    named.set("epoch", String(epoch));
    redirect(`/ethereum/liquity-v1/${wallet}/event/${encodeURIComponent(event.id)}?${named}`);
  }
  return LiquityV1TrovePage({ params, searchParams });
}
