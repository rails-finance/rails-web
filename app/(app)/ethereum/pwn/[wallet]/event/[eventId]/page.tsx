import type { Metadata } from "next";
import { eventMetadata, decodeEventId } from "@/lib/shared/page-metadata";
import { pwnFixturePath } from "@/lib/pwn/position-page-fixture";
import { loadPwnPositionTail } from "@/lib/pwn/position-page-data";
import { isPwnEvent } from "@/lib/shared/types/event-shape";
import { pwnEventHeading, pwnEventPageDescription } from "@/lib/pwn/explorer";
import PwnLoanPage from "../../page";

interface Props {
  params: Promise<{ wallet: string; eventId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Restated (not re-exported — see twitter-image.tsx's own header on why Next
// needs the literal declaration in every file that carries it): the parent
// route renders per request (it also reads `?loan=`, passed through below),
// so this segment does too.
export const dynamic = "force-dynamic";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

// NOT reused from the parent (`../../page`'s own `generateMetadata`) — this
// segment names the EVENT, which the parent's metadata knows nothing about.
// `loadPwnPositionTail` is the same `cache()`-wrapped read the parent page
// and its own opengraph-image already call, so finding the event here costs
// no second backend round trip within one request. `?loan=` is read the same
// way the parent's own `generateMetadata` does — not at all: the subject is
// the wallet, a loan is not named in either title, and every event this
// wallet is party to (any of its loans) is found by id alone below.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { wallet: raw, eventId } = await params;
  const decoded = decodeEventId(eventId);
  // A fixture page reads nothing live, for its title either.
  const { fixture } = await searchParams;
  const file = pwnFixturePath(Array.isArray(fixture) ? fixture[0] : fixture, process.env, process.cwd());
  const tail = ADDRESS.test(raw) && !file ? await loadPwnPositionTail(raw.toLowerCase()) : null;
  const event = tail?.events?.find((e) => e.id === decoded) ?? null;
  return eventMetadata({
    session: "pwn",
    subject: raw,
    canonicalPath: `/ethereum/pwn/${raw}/event/${encodeURIComponent(decoded)}`,
    event: event
      ? {
          actionLabel: pwnEventHeading(
            event,
            tail?.events?.filter((e) => e.txHash === event.txHash),
          ),
          timestamp: event.timestamp,
        }
      : null,
    description:
      event && isPwnEvent(event)
        ? pwnEventPageDescription(event.context.data.loanId, raw.toLowerCase(), event.timestamp)
        : undefined,
  });
}

// The loan page's server half with the event chosen (lib/shared/event-landing.ts).
export default async function PwnEventPage({ params, searchParams }: Props) {
  return PwnLoanPage({ params, searchParams });
}
