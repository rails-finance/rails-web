import type { Metadata } from "next";
import { ALCHEMIX_ETHEREUM } from "@/lib/alchemix/lines";
import { alchemixV2EventMetadata, type AlchemixV2EventParams } from "@/lib/alchemix/v2-route";
import EthereumAlchemixV2PositionPage from "../../page";

interface Props {
  params: Promise<AlchemixV2EventParams>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Restated (Next reads segment options from this file alone): the route renders
// per request, as the parent does.
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// This segment names the event, which the parent's metadata does not know.
// The read is the parent's `cache()`-wrapped one, so it costs no second
// backend request.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  return alchemixV2EventMetadata(ALCHEMIX_ETHEREUM, await params, (await searchParams).fixture);
}

// The event's address: the position's page with that event chosen
// (lib/shared/event-landing.ts).
export default async function EthereumAlchemixV2EventPage({ params, searchParams }: Props) {
  return EthereumAlchemixV2PositionPage({ params, searchParams });
}
