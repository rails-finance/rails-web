// ONE HOLDING — /ethereum/morpho/vaults/<vault>/<holder>.
// ----------------------------------------------------------------------------
// A holding is the pair `(vault, holder)`, drawn on the shared position page
// (components/vaults/vault-holder-position-page.tsx). Base's holder page is the
// MetaMorpho route of components/vaults/metamorpho-holder-route.tsx.
//
// WHAT THE SEGMENT ACCEPTS. An address, an ENS name or a Basename, resolved here
// before any read runs. A name that resolves to nothing, and an input that is
// neither, are stated rather than 404ing.
//
// ONE BLOCK. The vault and this address's balance are calls at one pinned block;
// the history ends at that block, and each row's share price is called at the
// row's own block. Then the store's daily share price from the first event on,
// which the Chart tab values the shares at.
//
// THE HISTORY IS STORED BELOW FINALITY. Rows at or under the chain's `finalized`
// block never change, so the page offers them to Rails's store once its gate has
// passed, and a later request sweeps only what is above that cut. The gate runs
// on the merged rows every time; one that fails drops the stored rows and sweeps
// the whole life. A life refused on its size has no rows, so nothing is stored.
//
// `?fixture=<name>`: on a preview or in local dev, the page's answers from
// scripts/fixtures/vault-holder (lib/vaults/holder-fixture.ts).

import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after } from "next/server";

import { HolderFactsGate } from "@/components/shared/holder-facts-gate";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { VaultHolderPositionPage } from "@/components/vaults/vault-holder-position-page";
import { holdingFound, VaultHolderRoute } from "@/components/vaults/vault-holder-route";
import type { HoldingUnread } from "@/components/vaults/vault-holder-unread";
import { VaultRosterUnread } from "@/components/vaults/vault-roster-unread";
import { fetchVaultTail, putVaultTail } from "@/lib/api/fetch-vault-tail";
import { loadMetaMorphoVaultRoster, metaMorphoRosterEntry } from "@/lib/metamorpho/vault-roster";
import { resolveHolder } from "@/lib/morpho-base/vault-holder";
import { morphoVaultTimelineNoteProv } from "@/lib/morpho-base/vault-timeline-provenance";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { ssrHop } from "@/lib/shared/listing-ssr";
import { sectionPositionMetadata } from "@/lib/shared/page-metadata";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { shortAddress } from "@/lib/shared/vault-amount-text";
import { MORPHO_BASE_VAULT_TAIL_VERSION, type MorphoVaultNote } from "@/lib/shared/vault-holder-timeline";
import { vaultLifeChanges } from "@/lib/sources/chain/block-timestamps";
import { loadMorphoBaseVault, type MorphoBaseVaultResponse } from "@/lib/sources/chain/morpho-base-vault";
import { loadMorphoBaseVaultTimelineWithTail } from "@/lib/sources/chain/morpho-base-vault-timeline";
import { loadAssetScales } from "@/lib/vaults/asset-scale";
import { assetScaleAbsentTip, assetScaleReceiptNote } from "@/lib/vaults/asset-scale-words";
import {
  vaultHolderData,
  vaultHolderUnread,
  type VaultHolderData,
  type VaultHolderFacts,
} from "@/lib/vaults/holder-data";
import { vaultHolderFixture } from "@/lib/vaults/holder-fixture";
import { loadHolderDailyPrices } from "@/lib/vaults/holding-worth-read";
import { metaMorphoVaultHref, metaMorphoVaultRosterHref } from "@/lib/vaults/routes";

// Every figure is a call at the head with the holder in the path — nothing
// about this is cacheable across requests.
export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ vault: string; holder: string }>;
  searchParams?: Promise<{ fixture?: string | string[] }>;
}

const CHAIN = MAINNET_CHAIN_ID;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** One read per request: React's cache() hands every caller one promise. */
const load = cache((vault: string, holder: string | undefined) =>
  loadMorphoBaseVault(vault, holder, { chainId: CHAIN }),
);

/** The holder's whole history in the vault, from the stored rows and a sweep of
 *  what is above them. What is new to the store is written behind the response,
 *  and a heavy life goes on being stored there once its first part is accepted. */
async function historyOf({ vault, blockNumber }: MorphoBaseVaultResponse, holder: string) {
  const hop = (await ssrHop()) ?? undefined;
  const tail = await fetchVaultTail({
    chainId: CHAIN,
    vault: vault.address,
    holder,
    loaderVersion: MORPHO_BASE_VAULT_TAIL_VERSION,
    ...hop,
  });
  const { timeline, store, allEvents, continueBuild } = await loadMorphoBaseVaultTimelineWithTail(
    vault.address,
    holder,
    {
      chainId: CHAIN,
      blockNumber,
      fromBlock: vault.createdBlock,
      shareDecimals: vault.decimals,
      assetDecimals: vault.asset.decimals,
      tail,
    },
  );
  if (store || continueBuild)
    after(async () => {
      if (store && !(await putVaultTail(store, { ...hop })).ok) return;
      if (continueBuild) await continueBuild((next) => putVaultTail(next, { ...hop }));
    });
  return { timeline, allEvents };
}

/** The holding as the page draws it, or what was not read. A history that
 *  throws is one that was not read: what the vault answered still stands. */
async function holdingOf(data: MorphoBaseVaultResponse): Promise<VaultHolderData | HoldingUnread> {
  const { vault, holder, blockNumber } = data;
  if (data.chainStale || !holder) return "vault";
  // Asked for beside the scale; awaited, and caught, below.
  const history = historyOf(data, holder.address);
  history.catch(() => {});
  const scale = (await loadAssetScales(CHAIN, [vault.asset.address]))[vault.asset.address.toLowerCase()];
  const facts: VaultHolderFacts = {
    family: "morpho",
    holder: holder.address,
    block: blockNumber,
    readBy: serverReadOf(data),
    vault: {
      address: vault.address,
      name: vault.name || shortAddress(vault.address),
      symbol: vault.symbol || shortAddress(vault.address),
      release: null,
      endorsed: null,
    },
    asset: { address: vault.asset.address, symbol: vault.asset.symbol, decimals: vault.asset.decimals },
    shareDecimals: vault.decimals,
    shares: holder.shares,
    claim: holder.claim,
    maxWithdraw: holder.maxWithdraw,
    totalSupply: data.totalSupply,
    totalAssets: data.totalAssets,
    sharePrice: data.sharePrice,
    decimalsOffset: vault.decimalsOffset,
    // An asset whose decimals disagree: no amount in it is printed (ui-jobs 664).
    ...(scale
      ? {
          withheld: assetScaleAbsentTip(vault.asset.symbol, scale),
          scaleNote: assetScaleReceiptNote(vault.asset.symbol, scale),
        }
      : {}),
  };
  const coords = {
    chainId: CHAIN,
    blockNumber,
    vault: vault.address,
    vaultName: facts.vault.name,
    assetSymbol: vault.asset.symbol,
    shareSymbol: facts.vault.symbol,
    holder: holder.address,
  };
  try {
    const { timeline, allEvents } = await history;
    // Neither is the history: without the daily share price the chart keeps the
    // price read at each event, without the changes it marks none.
    const [daily, changes] = await Promise.all([
      loadHolderDailyPrices(allEvents, { chainId: CHAIN, vault: vault.address }).catch((error) => {
        console.error("Morpho vault holding: its daily share prices did not come back —", error);
        return [];
      }),
      vaultLifeChanges(CHAIN, timeline.notes, allEvents, (n) =>
        morphoVaultTimelineNoteProv(coords, n as MorphoVaultNote),
      ).catch((error) => {
        console.error("Morpho vault holding: the times of the vault's changes did not come back —", error);
        return [];
      }),
    ]);
    return vaultHolderData(facts, timeline, allEvents, daily, changes);
  } catch (error) {
    console.error("Morpho vault holding: its history did not come back —", error);
    return vaultHolderUnread(facts);
  }
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { vault, holder } = await params;
  const address = vault.toLowerCase();
  const typed = decodeURIComponent(holder);
  const subject = ADDRESS.test(typed) ? shortAddress(typed.toLowerCase()) : typed;
  const meta = (name: string) =>
    sectionPositionMetadata({
      section: { label: "Vaults", chainId: CHAIN },
      market: name,
      subject,
      canonicalPath: metaMorphoVaultHref(CHAIN, address, holder),
      description: `A Rails reading of this address's holding in the ${name} vault on Ethereum: shares, claim, earned, what is redeemable now, lifetime flows and every one of its own events, read from chain at one block.`,
      // The route's own opengraph-image.tsx draws this position's census row.
      image: "dynamic",
    });
  // A fixture page reads nothing live, for its title either.
  const fixture = await vaultHolderFixture("morpho", searchParams, address, typed);
  if (fixture) return fixture.data ? meta(fixture.data.vault.name) : { title: "Vault · Ethereum" };
  if (!(await metaMorphoRosterEntry(CHAIN, address))) return { title: "Vault · Ethereum" };
  // About the vault and the address as typed: no name is resolved here. A typed
  // address is the page's read key, so the two share one vault read.
  const data = await load(address, ADDRESS.test(typed) ? typed.toLowerCase() : undefined);
  return meta(data.vault.name || shortAddress(address));
}

export default async function EthereumMorphoVaultPositionPage({ params, searchParams }: Props) {
  const { vault, holder } = await params;
  const address = vault.toLowerCase();
  const typed = decodeURIComponent(holder);
  if (!/^0x[0-9a-f]{40}$/.test(address)) notFound();

  const fixture = await vaultHolderFixture("morpho", searchParams, address, typed);
  if (fixture)
    return (
      <PageFixtureProvider value={{ name: fixture.name }}>
        <VaultHolderPositionPage data={fixture.data ?? notFound()} typedName={ADDRESS.test(typed) ? null : typed} />
      </PageFixtureProvider>
    );

  if (!(await metaMorphoRosterEntry(CHAIN, address))) {
    const roster = await loadMetaMorphoVaultRoster(CHAIN);
    if (roster.source === "served") notFound();
    return (
      <VaultRosterUnread
        session="morpho"
        backHref={metaMorphoVaultRosterHref(CHAIN)}
        censusBlock={roster.censusBlock}
      />
    );
  }

  const found = await resolveHolder(typed);
  // A transaction names no holder.
  const lookup = found.kind === "txhash" ? { ...found, error: "invalid" as const } : found;
  // The holder's name and kind, read beside the page's reads.
  const facts = startHolderFacts(lookup.address, CHAIN, { explorer: "morpho", sample: null });
  const data = await load(address, lookup.address?.toLowerCase());
  const holding = holdingOf(data);
  return (
    <HolderFactsGate read={facts} found={holdingFound(holding)}>
      <VaultHolderRoute
        session="morpho"
        vaultHref={metaMorphoVaultHref(CHAIN, address)}
        vaultName={data.vault.name || shortAddress(address)}
        vaultSymbol={data.vault.symbol || null}
        source={data.vault}
        lookup={lookup}
        holding={holding}
      />
    </HolderFactsGate>
  );
}
