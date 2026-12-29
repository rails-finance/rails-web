// The roster of Yearn V3 vaults on Ethereum — /ethereum/yearn/vaults.
// ----------------------------------------------------------------------------
// The VAULTS tab of the Yearn V3 rail, and what /ethereum/yearn opens on: this
// protocol's whole product is vaults, so its roster IS the explorer's landing
// page (rails-ops decisions 0027 point 2 and 0028 point 1). Every vault the five
// V3 factories had deployed at the census block, with its name, totals, share
// price and endorsement read from chain at one block, and each row opening that
// vault's factsheet one segment down.
//
// IT IS A PAGE, not a drawer: a Multicall3 wave over 247 vaults is a reading a
// reader chooses to open, and a surface a reader chooses is a surface a reader
// can link to. The loader caches for ten minutes and never caches a failure.
//
// Holders is the position census's (family `yearn-v3`, ui-jobs 585), at the
// census block. There is no positions listing, so the figure links nowhere;
// one address's holding opens from the vault page's finder (V4). The rows are
// V1 vault rows (ui-jobs 407).
import { forReader, readerWait } from "@/lib/api/kept-hourly";
import { secondWait } from "@/lib/api/within-wait";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { RailHeader } from "@/components/shared/rail-header";
import { RosterHeadingStamp } from "@/components/vaults/roster-read-stamp";
import { YearnVaultDirectoryView } from "@/components/vaults/yearn-vault-directory-view";
import {
  yearnEthereumVaultDirectoryForReader,
  YEARN_CHAIN_ID,
} from "@/lib/sources/chain/yearn-ethereum-vault-directory";
import { listingMetadata } from "@/lib/shared/page-metadata";
import { protocolForHref } from "@/lib/shared/protocols";
import { loadYearnVaultRoster } from "@/lib/yearn/vault-roster";
import { yearnVaultSummaries } from "@/lib/vaults/summary";
import { loadYearnCensus } from "@/lib/yearn/vault-census";
import { loadVaultYields } from "@/lib/vaults/yield-read";
import { toURLSearchParams, type RawSearchParams } from "@/lib/shared/listing-ssr";

export const dynamic = "force-dynamic";
// A read that outlasts the page goes on after it, for the next reader.
export const maxDuration = 60;

const PROTOCOL = protocolForHref("/ethereum/yearn")!;

export async function generateMetadata() {
  const roster = await loadYearnVaultRoster();
  return listingMetadata({
    title: "Yearn V3 vaults",
    canonicalPath: "/ethereum/yearn/vaults",
    description: `Every vault the ${roster.factories.length} Yearn V3 factories had deployed on Ethereum at the census block, ${roster.vaults.length.toLocaleString("en-US")} of them, endorsed or not, with each one's name, asset, total assets, share price and endorsement read from chain at one block.`,
  });
}

export default async function YearnVaultRosterPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const initialSearch = toURLSearchParams(await searchParams).toString();
  const censusRead = forReader(loadYearnCensus(), () => []);
  const rest = secondWait();
  const data = await yearnEthereumVaultDirectoryForReader();
  // The yields are asked once the directory names the vaults and have what is left of the page's 20 s.
  const wait = readerWait(rest());
  const [census, yields] = await Promise.all([
    censusRead,
    wait(
      loadVaultYields(
        YEARN_CHAIN_ID,
        data.rows.map((r) => r.address),
      ),
      () => ({}),
    ),
  ]);

  const vaults = yearnVaultSummaries(data, census);

  return (
    <div className="min-h-screen">
      <div className="py-8">
        {/* The rail alone, as on IPOR Fusion's roster (ui-jobs 771); the h1 is for screen readers. */}
        <header className="mb-5" data-skel-section="page-header">
          <RailHeader
            session={PROTOCOL.session}
            venue="subPage"
            stamp={
              data.chainStale ? null : (
                <RosterHeadingStamp
                  block={data.blockNumber}
                  at={serverReadOf(data)?.blockTime}
                  timestamp={vaults.find((v) => v.readAt.block === data.blockNumber)?.readAt.timestamp}
                />
              )
            }
          />
          <h1 className="sr-only">Yearn V3 vaults</h1>
        </header>

        {/* `data-roster-panel` marks the rows for the readers that hold them to
            the chain, the same marker the two other vault rosters carry. */}
        <div data-roster-panel>
          <YearnVaultDirectoryView
            initialSearch={initialSearch}
            vaults={vaults}
            yields={yields}
            blockNumber={data.blockNumber}
            readBy={serverReadOf(data)}
            chainStale={data.chainStale}
            catalogSize={data.catalogSize}
            endorsementUnread={data.rows.filter((r) => r.endorsed == null).map((r) => r.address)}
          />
        </div>

        {/* The inspector, armed from the profile menu's switch. */}
        <ProvInspectorLayer />
      </div>
    </div>
  );
}
