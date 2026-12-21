import { indexReadAt } from "@/lib/shared/position-read-server";
import { PositionReadProvider } from "@/components/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { loadCompoundV2PositionTail } from "@/lib/compound-v2/position-page-data";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import CompoundV2PositionView from "./position-view";

interface Props {
  params: Promise<{ wallet: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// A wallet is not a position id: an account Compound V2 has never seen is a
// legitimate empty answer for this page to render, not a 404. Only a string that
// cannot be an address is — nothing on chain answers to it.
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { wallet } = await params;
  return positionMetadata({
    session: "compound-v2",
    subject: wallet,
    canonicalPath: `/ethereum/compound-v2/${wallet}`,
    // This route carries its own opengraph-image.tsx, rendering this
    // account's live card — the static per-explorer PNG stays only its
    // fallback.
    image: "dynamic",
  });
}

export default async function CompoundV2PositionPage({ params, searchParams }: Props) {
  const { wallet: raw } = await params;
  if (!ADDRESS.test(raw)) notFound();
  const wallet = raw.toLowerCase();

  // Rows by default; `?folders=0` reads the flat window.
  const grouped = servedFoldersFromParam((await searchParams).folders);
  // The index head beside the tail: the block the card states (ui-jobs 512).
  const [tail, read] = await Promise.all([loadCompoundV2PositionTail(wallet, grouped), indexReadAt(MAINNET_CHAIN_ID)]);

  return (
    <PositionReadProvider
      focus={{ source: tail.position }}
      key={`${wallet}:${grouped ? "rows" : "events"}`}
      read={tail.position ? read : null}
    >
      <CompoundV2PositionView
        // Keyed on the wallet so a client-side navigation to another account
        // remounts with that account's server tail as its initial state.
        key={`${wallet}:${grouped ? "rows" : "events"}`}
        wallet={wallet}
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
