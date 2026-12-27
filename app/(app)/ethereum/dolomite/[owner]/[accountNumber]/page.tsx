import { indexReadAt } from "@/lib/shared/position-read-server";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { PositionReadProvider } from "@/components/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { accountNumberId, dolomiteNameParts, normalizeAccountNumber } from "@/lib/dolomite/asset-catalog";
import { loadDolomitePositionTail } from "@/lib/dolomite/position-page-data";
import { dolomitePageFixturePath, readDolomitePageFixture } from "@/lib/dolomite/position-page-fixture";
import DolomitePositionView from "./position-view";
import { foundPosition } from "@/lib/shared/holder-facts";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ owner: string; accountNumber: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// The position grain is Account.Info — (owner, accountNumber). An account
// Dolomite has never seen is a legitimate empty answer for this page to render;
// an owner that is not an address, or a number that is not a uint256, names
// nothing the contract could answer to.
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched. The id is the account number
// "Dolomite · Account #0", "Dolomite · Borrow position #12".
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { owner, accountNumber } = await params;
  // This route carries its own opengraph-image.tsx, rendering this account's
  // live card — the static per-explorer PNG stays only its fallback.
  return positionMetadata({
    session: "dolomite",
    subject: accountNumberId(accountNumber),
    ...dolomiteNameParts(accountNumber),
    canonicalPath: `/ethereum/dolomite/${owner}/${accountNumber}`,
    image: "dynamic",
  });
}

export default async function DolomitePositionPage({ params, searchParams }: Props) {
  const { owner: rawOwner, accountNumber: rawAccount } = await params;
  if (!ADDRESS.test(rawOwner)) notFound();
  // Canonical decimal form — the URL accepts decimal or 0x-hex; the API speaks
  // decimal strings. NEVER Number(): uint256, hash-derived past 2^53.
  const accountNumber = normalizeAccountNumber(rawAccount);
  if (accountNumber == null) notFound();
  const owner = rawOwner.toLowerCase();

  // The index head beside the tail: the block the card states (ui-jobs 512).
  //
  // `?fixture=<name>`: on a preview or in local dev, the tail and the client's
  // live reads from scripts/fixtures/dolomite-position-page. A fixture made
  // for another account is a 404: a fixture page never falls through to live
  // reads.
  const sp = await searchParams;
  const fixtureName = Array.isArray(sp.fixture) ? sp.fixture[0] : sp.fixture;
  const fixtureFile = dolomitePageFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readDolomitePageFixture(fixtureFile, owner, accountNumber) : null;
  if (fixtureFile && !fixture) notFound();
  // The holder's name and kind, read beside the page's reads.
  const holder = startHolderFacts(owner, MAINNET_CHAIN_ID, { explorer: "dolomite", sample: fixture });
  const [tail, read] = await Promise.all([
    fixture ? { ...fixture, opening: null, positionsFailed: false } : loadDolomitePositionTail(owner, accountNumber),
    // A fixture page states its newest event's block in place of the index head.
    fixture ? null : indexReadAt(MAINNET_CHAIN_ID),
  ]);
  const fixtureRead = fixture ? fixtureReadOf(fixture) : null;

  return (
    // Under a fixture the client reads nothing keyed on the page's address
    // (components/shared/page-fixture.tsx).
    <PageFixtureProvider value={fixture && fixtureName ? { name: fixtureName } : null}>
      <HolderFactsGate read={holder} found={foundPosition(tail)}>
        <PositionReadProvider
          focus={{ source: tail.position }}
          key={`${owner}:${accountNumber}`}
          read={tail.position ? (fixture ? fixtureRead && { kind: "index", ...fixtureRead } : read) : null}
        >
          <DolomitePositionView
            // Keyed on the pair so a client-side navigation to another account
            // remounts with that account's server tail as its initial state.
            key={`${owner}:${accountNumber}`}
            owner={owner}
            accountNumber={accountNumber}
            initialPosition={tail.position}
            initialEvents={tail.events}
            initialCutoffBlock={tail.cutoffBlock}
            initialOpening={tail.opening}
            initialPositionsFailed={tail.positionsFailed}
            fixtureChain={fixture ? fixture.chain : undefined}
            fixturePrices={fixture?.prices}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
