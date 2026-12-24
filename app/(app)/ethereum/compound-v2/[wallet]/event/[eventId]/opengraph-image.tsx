// This event's immutable share card — reads the same server tail the event's
// page does (`loadCompoundV2EventTail`: the newest rows, and the rows round an
// older event), and maps the event with the family-agnostic `eventCardModel`.
// An event the backend does not answer for falls back to the static roster
// card.

import { loadCompoundV2EventTail } from "@/lib/compound-v2/position-page-data";
import { decodeEventId, shortSubject } from "@/lib/shared/page-metadata";
import { eventCardModel } from "@/lib/share/event-model";
import { eventImage } from "@/lib/share/event-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "This event's immutable Compound V2 share card";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

interface Props {
  params: Promise<{ wallet: string; eventId: string }>;
}

export default async function Image({ params }: Props) {
  const { wallet: raw, eventId } = await params;
  const wallet = raw.toLowerCase();
  return eventImage({
    session: "compound-v2",
    load: async () => {
      if (!ADDRESS.test(raw)) return null;
      const decoded = decodeEventId(eventId);
      const { event: found } = await loadCompoundV2EventTail(wallet, false, decoded);
      if (!found) return null;
      return eventCardModel(found.event, { session: "compound-v2", subject: shortSubject(wallet) });
    },
  });
}
