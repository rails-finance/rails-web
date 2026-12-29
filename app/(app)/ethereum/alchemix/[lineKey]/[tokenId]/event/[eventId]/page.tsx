import type { Metadata } from "next";
import { ALCHEMIX_ETHEREUM } from "@/lib/alchemix/lines";
import { alchemixEventMetadata, type AlchemixEventParams } from "@/lib/alchemix/position-route";
import EthereumAlchemixPositionPage from "../../page";

interface Props {
  params: Promise<AlchemixEventParams>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Restated (Next reads segment options from this file alone): the route renders
// per request over a `no-store` backend read, as the parent does.
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// This segment names the event, which the parent's metadata does not know.
// The tail read is the parent's `cache()`-wrapped one, so it costs no second
// backend request.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  return alchemixEventMetadata(ALCHEMIX_ETHEREUM, await params, (await searchParams).fixture);
}

// An event's address (ui-jobs 236, 1204): the parent position page with the
// same params. Its client half (`AlchemixPositionView`) reads `eventId` from
// the route and opens the position with that event chosen
// (lib/shared/event-landing.ts).
export default async function EthereumAlchemixEventPage({ params, searchParams }: Props) {
  return EthereumAlchemixPositionPage({ params, searchParams });
}
