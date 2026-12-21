import { indexReadAt } from "@/lib/shared/position-read-server";
import { PositionReadProvider } from "@/components/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import { loadMorphoPositionTail } from "@/lib/morpho/position-page-data";
import MorphoPositionView from "./position-view";

interface Props {
  params: Promise<{ positionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// A Morpho position is keyed (market, user) and the URL carries both in one
// segment: a 32-byte market id, a hyphen, then the account. A pair the singleton
// has never seen is a legitimate empty answer for this page to render; a segment
// that cannot be that pair names nothing.
//
// The market half's `0x` is OPTIONAL, and that is not tidiness: the backend's
// own `positionId` — the string every listing row links to — writes the market
// id bare and the account prefixed
// ("82053fe2…67ce-0xb8f0…a356"). A stricter pattern here would 404 every real
// position on the explorer.
const POSITION_ID = /^(0x)?[a-fA-F0-9]{64}-0x[a-fA-F0-9]{40}$/;

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched. The title names the user half;
// the market is the pair off the tail the page body reads (the same `cache()`
// entry, chosen by the same test).
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { positionId } = await params;
  const user = positionId.slice(positionId.indexOf("-") + 1);
  const grouped = servedFoldersFromParam((await searchParams).folders);
  const tail = POSITION_ID.test(positionId)
    ? await loadMorphoPositionTail(positionId, grouped).catch(() => null)
    : null;
  return positionMetadata({
    session: "morpho",
    subject: user,
    market: tail?.position?.marketLabel,
    canonicalPath: `/ethereum/morpho/${positionId}`,
    // This route carries its own opengraph-image.tsx, rendering this
    // position's live card — the static per-explorer PNG stays only its
    // fallback.
    image: "dynamic",
  });
}

export default async function MorphoPositionPage({ params, searchParams }: Props) {
  const { positionId } = await params;
  if (!POSITION_ID.test(positionId)) notFound();

  // Rows by default; `?folders=0` reads the flat window.
  const grouped = servedFoldersFromParam((await searchParams).folders);
  // The index head beside the tail: the block the card states (ui-jobs 512).
  const [tail, read] = await Promise.all([loadMorphoPositionTail(positionId, grouped), indexReadAt(MAINNET_CHAIN_ID)]);

  return (
    <PositionReadProvider
      focus={{ source: tail.position }}
      key={`${positionId}:${grouped ? "rows" : "events"}`}
      read={tail.position ? read : null}
    >
      <MorphoPositionView
        // Keyed on the pair so a client-side navigation to another position
        // remounts with that position's server tail as its initial state.
        key={`${positionId}:${grouped ? "rows" : "events"}`}
        positionId={positionId}
        initialPosition={tail.position}
        initialEvents={tail.events}
        initialCutoffBlock={tail.cutoffBlock}
        initialOpening={tail.opening}
        initialGrouped={tail.grouped}
        initialPositionsFailed={tail.positionsFailed}
      />
    </PositionReadProvider>
  );
}
