// This event's share card: the position page's own server read
// (`loadLidoLendPosition`, cached per request), the event found in it and
// mapped by the family-agnostic `eventCardModel`. No new read path. An event
// older than the served timeline falls back to the roster card.

import { LIDO_LEND_POSITION_ID, splitLidoLendPositionId } from "@/lib/lido-lend/deployment";
import { loadLidoLendPosition } from "@/lib/lido-lend/page-data";
import { decodeEventId, shortSubject } from "@/lib/shared/page-metadata";
import { eventCardModel } from "@/lib/share/event-model";
import { eventImage } from "@/lib/share/event-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "This event's Lido Lend share card";

interface Props {
  params: Promise<{ positionId: string; eventId: string }>;
}

export default async function Image({ params }: Props) {
  const { positionId, eventId } = await params;
  const id = decodeURIComponent(positionId).toLowerCase();
  return eventImage({
    session: "lido-lend",
    load: async () => {
      if (!LIDO_LEND_POSITION_ID.test(id)) return null;
      const data = await loadLidoLendPosition(id);
      const decoded = decodeEventId(eventId);
      const shown = data?.timeline?.attached[decoded] ?? decoded;
      const event = data?.timeline?.events.find((e) => e.id === shown);
      if (!data || !event) return null;
      return eventCardModel(event, {
        session: "lido-lend",
        subject: shortSubject(splitLidoLendPositionId(id).account),
        market: data.market.label,
      });
    },
  });
}
