import { indexReadAt } from "@/lib/shared/position-read-server";
import { PositionReadProvider } from "@/components/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { normalizeAddressParam } from "@/lib/llamalend/asset-catalog";
import { loadLlamalendPositionTail } from "@/lib/llamalend/position-page-data";
import LlamalendPositionView from "./position-view";

interface Props {
  params: Promise<{ controller: string; user: string }>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched. Titled on the user (an address, so
// the helper truncates it) in its market, the pair off the index row the page
// body reads (the same `cache()` entry); no market where the index holds none.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { controller, user } = await params;
  const c = normalizeAddressParam(controller ?? "");
  const u = normalizeAddressParam(user ?? "");
  const tail = c && u ? await loadLlamalendPositionTail(c, u).catch(() => null) : null;
  // This route carries its own opengraph-image.tsx, rendering this account's
  // live card — the static per-explorer PNG stays only its fallback.
  return positionMetadata({
    session: "llamalend",
    subject: user,
    market: tail?.position?.marketLabel,
    canonicalPath: `/ethereum/llamalend/${controller}/${user}`,
    image: "dynamic",
  });
}

export default async function LlamalendPositionPage({ params }: Props) {
  const { controller: rawController, user: rawUser } = await params;
  // The position grain is the (controller, user) pair — each controller is an
  // isolated market. A pair the market has never seen is a legitimate empty
  // answer for this page to render; a segment that is not an address is not.
  const controller = normalizeAddressParam(rawController ?? "");
  const user = normalizeAddressParam(rawUser ?? "");
  if (!controller || !user) notFound();

  // The index head beside the tail: the block the card states (ui-jobs 512).
  const [tail, read] = await Promise.all([loadLlamalendPositionTail(controller, user), indexReadAt(MAINNET_CHAIN_ID)]);

  return (
    <PositionReadProvider
      focus={{ source: tail.position }}
      key={`${controller}:${user}`}
      read={tail.position ? read : null}
    >
      <LlamalendPositionView
        // Keyed on the pair so a client-side navigation to another position
        // remounts with that position's server tail as its initial state.
        key={`${controller}:${user}`}
        controller={controller}
        user={user}
        initialPosition={tail.position}
        initialEvents={tail.events}
        initialCutoffBlock={tail.cutoffBlock}
        initialOpening={tail.opening}
        initialPositionsFailed={tail.positionsFailed}
      />
    </PositionReadProvider>
  );
}
