// This event's share card: the event as its page reads it (`loadAaveV3EventTail`),
// mapped with the family-agnostic `eventCardModel`. An event inside a group is
// not among those rows, and falls back to the static roster card.

import { AAVE_V3_MARKETS, DEFAULT_V3_MARKET } from "@/lib/aave-v3/asset-catalog";
import { loadAaveV3EventTail } from "@/lib/aave-v3/position-page-data";
import { decodeEventId, shortSubject } from "@/lib/shared/page-metadata";
import { eventCardModel } from "@/lib/share/event-model";
import { eventCardFromId, eventImage } from "@/lib/share/event-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "This event's immutable Aave V3 share card";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

interface Props {
  params: Promise<{ wallet: string; eventId: string }>;
}

export default async function Image({ params }: Props) {
  const { wallet: raw, eventId } = await params;
  const wallet = raw.toLowerCase();
  const decoded = decodeEventId(eventId);
  const card = { session: "aave-v3", subject: shortSubject(wallet) } as const;
  return eventImage({
    session: "aave-v3",
    unread: ADDRESS.test(raw) ? eventCardFromId(decoded, card) : null,
    load: async () => {
      if (!ADDRESS.test(raw)) return null;
      // The image's address carries no `?market=`, and the event is in one
      // market alone: Core, else the others in turn.
      for (const { key, name } of AAVE_V3_MARKETS) {
        const event = (await loadAaveV3EventTail(wallet, key, false, decoded)).event?.event;
        if (event) return eventCardModel(event, key === DEFAULT_V3_MARKET ? card : { ...card, market: name });
      }
      return null;
    },
  });
}
