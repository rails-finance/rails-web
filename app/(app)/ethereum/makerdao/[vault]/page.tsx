import { PositionReadProvider } from "@/components/shared/position-read";
import { indexReadAt, timedRead } from "@/lib/shared/position-read-server";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { MakerFixtureReadsProvider } from "@/lib/makerdao/fixture-reads";
import { loadMakerVaultTail } from "@/lib/makerdao/position-page-data";
import { makerFixturePath, readMakerFixture } from "@/lib/makerdao/position-page-fixture";
import { resolveEnsAddress, resolveEnsNames } from "@/lib/ens/resolve-ens";
import { SEARCHED_NAME_PARAM } from "@/lib/wallet/searched-name";
import {
  resolveSearchedName,
  searchedBesideReverse,
  SEARCHED_NAME_TIMEOUT_MS,
  withinMs,
} from "@/lib/wallet/searched-name-server";
import MakerVaultDetailView from "./position-view";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ vault: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The vault's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// The [vault] param is a cdp id — a decimal integer — or a urn ADDRESS, for the
// LockStake engine urns that have no cdp (decision 0013). A vault id the index
// has never seen is a legitimate empty answer for this page to render; a string
// that is neither of those two forms names nothing.
const CDP_ID = /^\d{1,20}$/;
const URN_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { vault } = await params;
  // The ilk names the market, as the card's listing tag does. The same
  // `cache()`-wrapped read the page body makes, so it costs no second request.
  const valid = CDP_ID.test(vault) || URN_ADDRESS.test(vault);
  const query = await searchParams;
  // A fixture page's title reads its file, as its body does.
  const file = makerFixturePath(one(query.fixture), process.env, process.cwd());
  const tail = !valid
    ? null
    : file
      ? await readMakerFixture(file, vault)
      : await loadMakerVaultTail(vault, servedFoldersFromParam(query.folders)).catch(() => null);
  return positionMetadata({
    session: "makerdao",
    subject: vault,
    market: tail?.chain?.ilk ?? tail?.summary?.ilk,
    canonicalPath: `/ethereum/makerdao/${vault}`,
    // This route carries its own opengraph-image.tsx, rendering this vault's
    // live card — the static per-explorer PNG stays only its fallback.
    image: "dynamic",
  });
}

export default async function MakerVaultPage({ params, searchParams }: Props) {
  const { vault } = await params;
  if (!CDP_ID.test(vault) && !URN_ADDRESS.test(vault)) notFound();

  const query = await searchParams;
  // `?fixture=<name>`: on a preview or in local dev, every read from
  // scripts/fixtures/makerdao-position-page. One composed for another vault is
  // a 404: a fixture page never falls through to live reads.
  const fixtureName = one(query.fixture);
  const fixtureFile = makerFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readMakerFixture(fixtureFile, vault) : null;
  if (fixtureFile && !fixture) notFound();
  if (fixture && fixtureName)
    return (
      <PageFixtureProvider value={{ name: fixtureName }}>
        <MakerFixtureReadsProvider value={fixture.reads}>
          <PositionReadProvider focus={{ source: fixture.summary }} read={readOfHeadAnswer(fixture.chain)}>
            <MakerVaultDetailView
              vault={vault}
              initialSummary={fixture.summary}
              initialChain={fixture.chain}
              initialEvents={fixture.events}
              initialCutoffBlock={null}
              initialOpening={null}
              initialGrouped={null}
            />
          </PositionReadProvider>
        </MakerFixtureReadsProvider>
      </PageFixtureProvider>
    );
  // Rows by default; `?folders=0` reads the flat window.
  const grouped = servedFoldersFromParam(query.folders);
  // `?ens=`: the name the reader searched on the wallet page, resolved here; the
  // owner line shows it where it resolves to the owner and the address's
  // reverse record does not name it (ui-jobs 892).
  const ens = query[SEARCHED_NAME_PARAM];
  const searchedRead = resolveSearchedName(typeof ens === "string" ? ens : null, resolveEnsAddress).then(async (s) => {
    if (!s) return null;
    const names = await withinMs(
      resolveEnsNames([s.address]).catch(() => null),
      SEARCHED_NAME_TIMEOUT_MS,
    );
    return searchedBesideReverse(s.name, names?.[s.address]) ? s : null;
  });
  // The card states the Vat read where the figures stand on it, else the index head (ui-jobs 512).
  // The holder's name and kind, read once the page's read names the holder.
  const facts = startHolderFacts(
    () => loadMakerVaultTail(vault, grouped).then((t) => t.summary?.owner),
    MAINNET_CHAIN_ID,
    { explorer: "makerdao", sample: null },
  );
  const [tail, indexRead, searched] = await Promise.all([
    loadMakerVaultTail(vault, grouped),
    indexReadAt(MAINNET_CHAIN_ID),
    searchedRead,
  ]);
  const read = await timedRead(tail.summary ? (readOfHeadAnswer(tail.chain) ?? indexRead) : null, MAINNET_CHAIN_ID);

  return (
    <HolderFactsGate read={facts} found>
      <PositionReadProvider
        focus={{ source: tail.summary }}
        key={`${vault}:${grouped ? "rows" : "events"}`}
        read={read}
      >
        <MakerVaultDetailView
          // Keyed on the vault so a client-side navigation to another one remounts
          // with that vault's server tail as its initial state.
          key={`${vault}:${grouped ? "rows" : "events"}`}
          vault={vault}
          initialSummary={tail.summary}
          initialChain={tail.chain}
          initialEvents={tail.events}
          initialCutoffBlock={tail.cutoffBlock}
          initialOpening={tail.opening}
          initialGrouped={tail.grouped}
          initialPositionsFailed={tail.positionsFailed}
          searched={searched}
        />
      </PositionReadProvider>
    </HolderFactsGate>
  );
}
