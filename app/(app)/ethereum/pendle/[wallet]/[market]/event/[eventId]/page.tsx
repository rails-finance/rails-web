// One Pendle router event's address: the position's page one segment up,
// opened on this event (lib/shared/event-landing.ts), from the same read.
import type { Metadata } from "next";
import { eventId as idOf } from "@/lib/pendle/event-label";
import { pendleEventDescription, pendleEventTitle } from "@/lib/pendle/explorer";
import { marketName, shortAddress } from "@/lib/pendle/format";
import { pendleTitleData, positionIn } from "@/lib/pendle/position-page-data";
import { eventTitleWords } from "@/lib/shared/event-title";
import { decodeEventId, eventMetadata } from "@/lib/shared/page-metadata";
import PendlePositionRoute from "../../page";

interface Props {
  params: Promise<{ wallet: string; market: string; eventId: string }>;
  searchParams?: Promise<{ fixture?: string | string[] }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { wallet: rawWallet, market: rawMarket, eventId } = await params;
  const wallet = rawWallet.toLowerCase();
  const market = rawMarket.toLowerCase();
  const decoded = decodeEventId(eventId);
  const data = await pendleTitleData(searchParams, wallet, market);
  const p = data && positionIn(data, market);
  const row = data?.timeline.find((r) => r.market === market && idOf(r) === decoded);
  return eventMetadata({
    session: "pendle",
    subject: shortAddress(wallet),
    market: p ? marketName(p.tokens) : undefined,
    canonicalPath: `/ethereum/pendle/${wallet}/${market}/event/${encodeURIComponent(decoded)}`,
    event:
      p && row
        ? {
            actionLabel: eventTitleWords(pendleEventTitle(row, p.tokens, data!.tokens, wallet)),
            timestamp: row.timestamp,
          }
        : null,
    description: p && row ? pendleEventDescription(wallet, marketName(p.tokens), row.timestamp) : undefined,
    image: "explorer",
  });
}

export default async function PendleEventRoute({ params, searchParams }: Props) {
  const { wallet, market } = await params;
  return PendlePositionRoute({ params: Promise.resolve({ wallet, market }), searchParams });
}
