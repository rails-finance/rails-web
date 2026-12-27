import { indexReadAt } from "@/lib/shared/position-read-server";
import { PositionReadProvider } from "@/components/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { loadLiquityV1PositionTail } from "@/lib/liquity-v1/position-page-data";
import { readLiquityV1Fixture } from "@/lib/liquity-v1/trove-page-fixture";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { LiquityV1PositionPage } from "@/components/protocol/liquity-v1/position-page";
import { foundPosition } from "@/lib/shared/holder-facts";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ wallet: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The Trove's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// A wallet is not a Trove id: an address that never borrowed here is a
// legitimate empty answer for this page to render, not a 404. Only a string that
// cannot be an address is — nothing on chain answers to it.
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { wallet } = await params;
  return positionMetadata({
    session: "liquity-v1",
    subject: wallet,
    canonicalPath: `/ethereum/liquity-v1/${wallet}`,
    // This route carries its own opengraph-image.tsx, rendering this wallet's
    // live card — the static per-explorer PNG stays only its fallback.
    image: "dynamic",
  });
}

export default async function LiquityV1TrovePage({ params, searchParams }: Props) {
  const { wallet: raw } = await params;
  if (!ADDRESS.test(raw)) notFound();
  const wallet = raw.toLowerCase();

  // Which Trove life the page shows. Decoded here rather than from
  // `useSearchParams` on the client, so the document that renders on the server
  // is about the life the URL names — a wallet that reopened would otherwise be
  // served its latest life and swap after hydration.
  const sp = await searchParams;
  const rawEpoch = Array.isArray(sp.epoch) ? sp.epoch[0] : sp.epoch;

  // `?fixture=<name>`, on a preview or in local dev: the tail and the live
  // reads from scripts/fixtures/liquity-v1-trove-page. A fixture made for
  // another wallet is a 404: a fixture page never falls through to live reads.
  const fixture = await readLiquityV1Fixture(sp.fixture, wallet);
  if (fixture && !fixture.page) notFound();
  const drawn = fixture?.page ?? null;

  // The index head beside the tail: the block the page states.
  // The holder's name and kind, read beside the page's reads.
  const facts = startHolderFacts(wallet, MAINNET_CHAIN_ID, { explorer: "liquity-v1", sample: drawn });
  const [tail, read] = drawn
    ? [{ ...drawn, cutoffBlock: null, opening: null, positionsFailed: false }, null]
    : await Promise.all([loadLiquityV1PositionTail(wallet), indexReadAt(MAINNET_CHAIN_ID)]);
  const fixtureRead = drawn ? fixtureReadOf(drawn) : null;

  return (
    <PageFixtureProvider value={fixture ? { name: fixture.name } : null}>
      <HolderFactsGate read={facts} found={foundPosition({ events: tail.events })}>
        <PositionReadProvider
          focus={{ source: tail.summaries }}
          key={wallet}
          read={tail.summaries ? (fixtureRead ? { kind: "index", ...fixtureRead } : read) : null}
        >
          <LiquityV1PositionPage
            // Keyed on the wallet so a client-side navigation to another borrower
            // remounts with that wallet's server tail as its initial state.
            key={wallet}
            wallet={wallet}
            epochParam={rawEpoch ?? null}
            initialSummaries={tail.summaries}
            initialEvents={tail.events}
            initialCutoffBlock={tail.cutoffBlock}
            initialOpening={tail.opening}
            initialPositionsFailed={tail.positionsFailed}
            initialChain={drawn?.chain}
            initialReads={drawn?.reads}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
