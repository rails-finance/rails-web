// ONE HOLDING — /ethereum/aave-v3/vaults/<vault>/<holder>.
// ----------------------------------------------------------------------------
// A holding is the pair `(vault, holder)`, drawn on the shared position page
// (components/vaults/vault-holder-position-page.tsx).
//
// WHAT THE SEGMENT ACCEPTS. An address, or an ENS name, resolved here through
// mainnet before any read runs. A name that resolves to nothing, and an input
// that is neither, are stated rather than 404ing: the vault is real, and the
// answer is that no address was found for what was typed. An address holding
// nothing is a reading too.
//
// THREE READS, ONE BLOCK. The vault and this address's balance are calls at one
// pinned block. The history is the part Rails has stored for this holder and a
// log sweep from there to the same block. Then the store's daily share price
// from the first event on, which the Chart tab values the shares at.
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
import { cooldownWords } from "@/lib/aave-vaults/cooldown-words";
import { resolveAaveVaultHolder } from "@/lib/aave-vaults/vault-holder";
import { vaultTimelineNoteProv } from "@/lib/aave-vaults/vault-timeline-provenance";
import { fetchVaultTail, putVaultTail } from "@/lib/api/fetch-vault-tail";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { ssrHop } from "@/lib/shared/listing-ssr";
import { sectionPositionMetadata } from "@/lib/shared/page-metadata";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { shortAddress } from "@/lib/shared/vault-amount-text";
import { AAVE_VAULT_TAIL_VERSION, type AaveVaultNote } from "@/lib/shared/vault-holder-timeline";
import { loadAaveEthereumVault, type AaveEthereumVaultResponse } from "@/lib/sources/chain/aave-ethereum-vault";
import { loadAaveEthereumVaultTimelineWithTail } from "@/lib/sources/chain/aave-ethereum-vault-timeline";
import { vaultLifeChanges } from "@/lib/sources/chain/block-timestamps";
import {
  sharesHeld,
  vaultHolderData,
  vaultHolderUnread,
  type VaultHolderData,
  type VaultHolderFacts,
} from "@/lib/vaults/holder-data";
import { vaultHolderFixture } from "@/lib/vaults/holder-fixture";
import { loadHolderDailyPrices } from "@/lib/vaults/holding-worth-read";
import { ethereumVaultHref } from "@/lib/vaults/routes";

// Every figure is a call at the head with the holder in the path — nothing
// about this is cacheable across requests.
export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ vault: string; holder: string }>;
  searchParams?: Promise<{ fixture?: string | string[] }>;
}

/** One read per request: `generateMetadata` and the page both await this, and
 *  React's cache() collapses the two into one chain read. The key is lowercased,
 *  so the metadata's typed address and the page's resolved one are one key. Under
 *  an ENS name the metadata reads the vault without a holder, a second read. */
const loadVault = cache((vault: string, holder: string | undefined) => loadAaveEthereumVault(vault, holder));
const load = (vault: string, holder: string | undefined) => loadVault(vault.toLowerCase(), holder?.toLowerCase());

/** The part of the holder's history Rails has stored, one GET per request. It
 *  needs only the two addresses, so the page starts it beside the vault read. */
const loadTailCached = cache(async (vault: string, holder: string) =>
  fetchVaultTail({
    chainId: MAINNET_CHAIN_ID,
    vault,
    holder,
    loaderVersion: AAVE_VAULT_TAIL_VERSION,
    ...((await ssrHop()) ?? undefined),
  }),
);
const loadTail = (vault: string, holder: string) => loadTailCached(vault.toLowerCase(), holder.toLowerCase());

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** The holder's whole history in this vault, at the block the vault was read
 *  at. A stored part that is absent, stale or wrong costs a sweep of the whole
 *  life; the check against the balance runs on all the events either way. */
async function historyOf(data: AaveEthereumVaultResponse, holder: string, shareDecimals: number) {
  const { vault } = data;
  const hop = (await ssrHop()) ?? undefined;
  const { timeline, store, allEvents, continueBuild } = await loadAaveEthereumVaultTimelineWithTail(
    vault.address,
    holder,
    {
      blockNumber: data.blockNumber,
      family: vault.family,
      shareDecimals,
      assetDecimals: vault.asset.decimals,
      tail: await loadTail(vault.address, holder),
    },
  );
  // Stored after the response, which is not held for it: a failure is a log
  // line, and the next request offers it again.
  //
  // A HEAVY LIFE KEEPS BUILDING BEHIND THE RESPONSE. `continueBuild` is set only
  // while one is being built: it builds the next chunk from logs in hand and
  // stores it, until the head is built or its budget is spent. It runs once the
  // first PUT was accepted, since a chunk stored on top of one the store refused
  // would skip events, or at once where this request had nothing to PUT.
  if (store || continueBuild)
    after(async () => {
      if (store && !(await putVaultTail(store, { ...hop })).ok) return;
      if (continueBuild) await continueBuild((next) => putVaultTail(next, { ...hop }));
    });
  return { timeline, allEvents };
}

/** The holding as the page draws it, or what was not read. A history that
 *  throws is one that was not read: what the vault answered still stands.
 *
 *  Without the vault's own `decimals()` there is no exponent to ask a share
 *  price with, and inventing one would print a 6-decimal price 1e12 too large. */
async function holdingOf(data: AaveEthereumVaultResponse): Promise<VaultHolderData | HoldingUnread> {
  const { vault, holder } = data;
  if (data.chainStale || !holder) return "vault";
  if (vault.shareDecimals == null) return "decimals";
  const facts: Omit<VaultHolderFacts, "shares"> = {
    family: vault.family,
    holder: holder.address,
    block: data.blockNumber,
    readBy: serverReadOf(data),
    vault: {
      address: vault.address,
      name: vault.name || shortAddress(vault.address),
      symbol: vault.symbol ?? shortAddress(vault.address),
      release: null,
      endorsed: null,
    },
    asset: vault.asset,
    shareDecimals: vault.shareDecimals,
    claim: holder.claim,
    maxWithdraw: holder.maxWithdraw,
    totalSupply: data.totalSupply,
    totalAssets: data.totalAssets,
    sharePrice: data.sharePrice,
    cooldown: holder.cooldown ? { state: holder.cooldown.state, text: cooldownWords(holder.cooldown) } : undefined,
    reserveSymbol: data.umbrella?.reserve?.symbol,
    catalogued: holder.catalogued ?? undefined,
  };
  try {
    const { timeline, allEvents } = await historyOf(data, holder.address, vault.shareDecimals);
    const shares = sharesHeld(holder.shares, timeline, vault.shareDecimals);
    if (!shares) return "balance";
    const coords = {
      blockNumber: data.blockNumber,
      vault: vault.address,
      vaultName: vault.name ?? undefined,
      assetSymbol: vault.asset.symbol,
      shareSymbol: vault.symbol ?? undefined,
      holder: holder.address,
    };
    // The daily share prices come from Rails's store and a change's day from its
    // block's time. Without them the chart keeps the price read at each event,
    // and marks no change.
    const [daily, changes] = await Promise.all([
      loadHolderDailyPrices(allEvents, { chainId: MAINNET_CHAIN_ID, vault: vault.address }).catch((error) => {
        console.error("Aave vault holding: its daily share prices did not come back —", error);
        return [];
      }),
      vaultLifeChanges(MAINNET_CHAIN_ID, timeline.notes, allEvents, (note) =>
        vaultTimelineNoteProv(coords, note as AaveVaultNote),
      ).catch((error) => {
        console.error("Aave vault holding: the days of the vault's changes did not come back —", error);
        return [];
      }),
    ]);
    return vaultHolderData({ ...facts, shares }, timeline, allEvents, daily, changes);
  } catch (error) {
    console.error("Aave vault holding: its history did not come back —", error);
    return holder.shares ? vaultHolderUnread({ ...facts, shares: holder.shares }) : "balance";
  }
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { vault, holder } = await params;
  const address = vault.toLowerCase();
  const subject = ADDRESS.test(holder) ? shortAddress(holder.toLowerCase()) : decodeURIComponent(holder);
  const meta = (name: string) =>
    sectionPositionMetadata({
      section: { label: "Vaults", chainId: MAINNET_CHAIN_ID },
      market: name,
      subject,
      canonicalPath: ethereumVaultHref(address, holder),
      description: `A Rails reading of this address's holding in the ${name} vault: shares, claim, earned, what is redeemable now, lifetime flows and every one of its own events, read from chain at one block.`,
      // The route's own opengraph-image.tsx draws this position's census row.
      image: "dynamic",
    });
  // A fixture page reads nothing live, for its title either.
  const fixture = await vaultHolderFixture("aave", searchParams, address, holder);
  if (fixture) return fixture.data ? meta(fixture.data.vault.name) : { title: "Vault · Ethereum" };
  if (!ADDRESS.test(address)) return { title: "Vault · Ethereum" };
  // Metadata is about the VAULT and the address AS TYPED: metadata must not
  // make a network call of its own, so no name is resolved here. A typed address
  // is the page's own read key, so the two share one vault read.
  const data = await load(address, ADDRESS.test(holder) ? holder : undefined);
  if (!data.served) return { title: "Vault · Ethereum" };
  return meta(data.vault.name || shortAddress(address));
}

export default async function AaveEthereumVaultPositionPage({ params, searchParams }: Props) {
  const { vault, holder } = await params;
  const address = vault.toLowerCase();
  const typed = decodeURIComponent(holder);
  if (!ADDRESS.test(address)) notFound();

  const fixture = await vaultHolderFixture("aave", searchParams, address, typed);
  if (fixture)
    return (
      <PageFixtureProvider value={{ name: fixture.name }}>
        <VaultHolderPositionPage data={fixture.data ?? notFound()} />
      </PageFixtureProvider>
    );

  const lookup = await resolveAaveVaultHolder(typed);
  if (lookup.address) void loadTail(address, lookup.address);
  // The holder's name and kind, read beside the page's reads.
  const facts = startHolderFacts(lookup.address, 1, { explorer: "aave-v3", sample: null });
  const data = await load(address, lookup.address ?? undefined);
  // `served: false` is a CHAIN answer — the enumerators ran and did not name
  // this address. A read that FAILED leaves it true, so a bad minute on the RPC
  // never turns a real vault into a 404.
  if (!data.served) notFound();

  const holding = holdingOf(data);
  return (
    <HolderFactsGate read={facts} found={holdingFound(holding)}>
      <VaultHolderRoute
        session="aave-v3"
        vaultHref={ethereumVaultHref(address)}
        vaultName={data.vault.name || shortAddress(address)}
        vaultSymbol={data.vault.symbol}
        source={data.vault}
        lookup={lookup}
        holding={holding}
      />
    </HolderFactsGate>
  );
}
