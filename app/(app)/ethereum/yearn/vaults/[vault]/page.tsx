// ONE YEARN V3 VAULT'S PAGE — /ethereum/yearn/vaults/<vault>.
// ----------------------------------------------------------------------------
// The vault card (V2) and the grid of tiles under it (V13; rails-ops ui-jobs
// 407, 584), drawn by components/vaults/yearn-vault-page.tsx from one block's
// read of the vault; Holders and Who holds it are the census's. A fund factsheet (decision 0017, which 0028
// left standing). `?holder=` is the finder's submit and is sent on to the
// holder's own page one segment down.
//
// WHICH VAULTS THIS SERVES. Every vault the catalogue holds — 247 at the census
// block — and every other address 404s. The catalogue is a floor, so a 404 here
// means "not in this census" and never "not a Yearn vault".
//
// WHERE IT LIVES. Under the Vaults tab of the Yearn V3 explorer (decision 0028
// point 1): a Yearn V3 factory deployed this contract, so Yearn is the door, and
// the rail above the H1 says so. The line under the H1 names the release and the
// asset, and carries no link to the protocol.

import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { ProtocolPageHeading } from "@/components/shared/protocol-page-heading";
import { YearnVaultPage } from "@/components/vaults/yearn-vault-page";
import { YearnVaultHealth } from "@/components/vaults/vault-health-by-family";
import { VaultProtectsSection } from "@/components/vaults/vault-protects-section";
import { listingMetadata } from "@/lib/shared/page-metadata";
import { metaMorphoVaultHref, yearnVaultHref, yearnVaultRosterHref } from "@/lib/vaults/routes";
import { metaMorphoRosterEntry } from "@/lib/metamorpho/vault-roster";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { loadYearnEthereumVault } from "@/lib/sources/chain/yearn-ethereum-vault";
import { VaultRosterUnread } from "@/components/vaults/vault-roster-unread";
import { isYearnRosterVault, loadYearnVaultRoster, yearnRosterEntry } from "@/lib/yearn/vault-roster";
import { YEARN_CHAIN_ID } from "@/lib/sources/chain/yearn-ethereum-vault-directory";
import { yearnVaultPageFixture } from "@/lib/vaults/page-fixture";
import { loadVaultPageSeries } from "@/lib/vaults/yield-read";
import { loadVaultHolders } from "@/lib/vaults/holders-read";
import { loadVaultCensusRow } from "@/lib/vaults/census-read";
import { FocusSourceGate } from "@/components/shared/aim-gate";

// Every figure is a slot read at the head — nothing about this is cacheable
// across requests.
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ vault: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

const firstParam = (v: string | string[] | undefined): string | null =>
  Array.isArray(v) ? (v[0] ?? null) : (v ?? null);

/** One read per request: `generateMetadata` and the page both await this, and
 *  React's cache() collapses the two into one chain read. */
const load = cache((vault: string) => loadYearnEthereumVault(vault));

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { vault } = await params;
  const address = vault.toLowerCase();
  const fixture = await yearnVaultPageFixture(firstParam((await searchParams).fixture), address);
  if (fixture) return { title: `${fixture.data.vault.censusName} · Yearn V3` };
  if (!(await isYearnRosterVault(address))) return { title: "Yearn V3 vault" };
  const data = await load(address);
  const name = data.vault.name ?? data.vault.censusName;
  return listingMetadata({
    title: `${name} · Yearn V3`,
    description: `What the ${name} vault holds, how it splits between idle and deployed, the strategies its withdrawal queue walks and who holds the roles over it, read from the contract at one block.`,
    canonicalPath: yearnVaultHref(address),
  });
}

export default async function YearnVaultRoute({ params, searchParams }: Props) {
  const { vault } = await params;
  const address = vault.toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(address)) notFound();

  // `?fixture=sample`: a made-up vault, on a preview or in local dev
  // (lib/vaults/page-fixture.ts).
  const fixture = await yearnVaultPageFixture(firstParam((await searchParams).fixture), address);
  if (fixture)
    return (
      <PageFixtureProvider value={{ name: "sample" }}>
        <div className="min-h-screen py-8">
          <header className="mb-5" data-skel-section="page-header">
            <ProtocolPageHeading session="yearn" venue="subPage" title="Vaults" item />
          </header>
          <YearnVaultPage
            data={fixture.data}
            strip={null}
            census={null}
            holders={null}
            health={<YearnVaultHealth data={fixture.data} series={fixture.series} />}
          />
          <ProvInspectorLayer />
        </div>
      </PageFixtureProvider>
    );

  const entry = await yearnRosterEntry(address);
  if (!entry) {
    const roster = await loadYearnVaultRoster();
    if (roster.source === "served") notFound();
    return <VaultRosterUnread session="yearn" backHref={yearnVaultRosterHref()} censusBlock={roster.censusBlock} />;
  }

  // The finder's submit (V4), sent on to the holder's own path as typed; the
  // holder route resolves a name and states every outcome. `redirect()`
  // throws, so it sits before every read.
  const typed = firstParam((await searchParams).holder)?.trim();
  if (typed) redirect(yearnVaultHref(address, typed));

  const [data, series, census, holders] = await Promise.all([
    load(address),
    loadVaultPageSeries(YEARN_CHAIN_ID, address),
    loadVaultCensusRow(YEARN_CHAIN_ID, address, "yearn-v3"),
    loadVaultHolders(YEARN_CHAIN_ID, address, "yearn-v3"),
  ]);
  // The strategies that are roster vaults with a page here (a Yearn V3 vault,
  // a MetaMorpho vault on Ethereum): "Where the assets are" opens them.
  const strategyPages: Record<string, string> = {};
  await Promise.all(
    data.strategies.map(async (s) => {
      const a = s.address.toLowerCase();
      if (await isYearnRosterVault(a)) strategyPages[a] = yearnVaultHref(a);
      else if (await metaMorphoRosterEntry(MAINNET_CHAIN_ID, a))
        strategyPages[a] = metaMorphoVaultHref(MAINNET_CHAIN_ID, a);
    }),
  );

  return (
    <FocusSourceGate source={data.vault} chain={1} what="This vault">
      <div className="min-h-screen">
        <div className="py-8">
          <header className="mb-5" data-skel-section="page-header">
            <ProtocolPageHeading session="yearn" venue="subPage" title="Vaults" item />
          </header>

          {data.chainStale ? (
            <p className="max-w-3xl text-[13px] leading-relaxed text-rb-500">
              This vault could not be read from chain just now, so no figure is stated for it.
            </p>
          ) : (
            <YearnVaultPage
              data={data}
              yieldFigure={series.yieldFigure}
              strip={series.strip}
              strategyPages={strategyPages}
              census={census}
              holders={holders}
              health={
                <Suspense fallback={null}>
                  <YearnVaultHealth data={data} />
                </Suspense>
              }
              protects={
                <Suspense fallback={null}>
                  <VaultProtectsSection
                    subject={{ chainId: YEARN_CHAIN_ID, address, kind: "yearn-v3", createdBlock: entry.createdBlock }}
                    vaultName={entry.name}
                    look="paragraph"
                  />
                </Suspense>
              }
            />
          )}

          {/* The inspector, armed from the profile menu's switch. */}
          <ProvInspectorLayer />
        </div>
      </div>
    </FocusSourceGate>
  );
}
