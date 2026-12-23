import type { Metadata } from "next";
import { ALCHEMIX_ETHEREUM } from "@/lib/alchemix/lines";
import {
  AlchemixPositionPage,
  alchemixPositionMetadata,
  type AlchemixPositionParams,
} from "@/lib/alchemix/position-route";

// One Alchemist position on Ethereum. Both explorers run the same route body
// (lib/alchemix/position-route.tsx); this file is the deployment it is given,
// which is what carries the chain — and the chain is half of the position's
// identity.
//
// `robots` is not written here: `positionMetadata` reads it off the roster
// entry.
//
// force-dynamic because the page states current figures and every backend read
// is `no-store`. Serving a position page from a previous request's read would
// be a different decision, and on this protocol a sharper one: the amount set
// aside for repayment grows every block.

interface Props {
  params: Promise<AlchemixPositionParams>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  return alchemixPositionMetadata(ALCHEMIX_ETHEREUM, await params, (await searchParams).fixture);
}

export default async function EthereumAlchemixPositionPage({ params, searchParams }: Props) {
  return (
    <AlchemixPositionPage deployment={ALCHEMIX_ETHEREUM} params={await params} fixture={(await searchParams).fixture} />
  );
}
