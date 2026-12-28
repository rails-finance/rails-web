// ONE HOLDING — /ethereum/yearn/vaults/<vault>/<holder>.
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
// TWO READS, ONE BLOCK. The vault and this address's balance are calls at one
// pinned block; the history's log sweeps end at that block. Then the store's
// daily share price from the first event on, which the Chart tab values the
// shares at.
//
// The rows carry a permalink each, `event/[eventId]` under this route, which
// opens this page on the event. Neither route has a share image: a Yearn event
// is found by sweeping the whole life, and an image route must not do that on a
// free parameter.
//
// `?fixture=<name>`: on a preview or in local dev, the page's answers from
// scripts/fixtures/vault-holder (lib/vaults/holder-fixture.ts).

import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { HolderFactsGate } from "@/components/shared/holder-facts-gate";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { VaultHolderPositionPage } from "@/components/vaults/vault-holder-position-page";
import { holdingFound, VaultHolderRoute } from "@/components/vaults/vault-holder-route";
import type { HoldingUnread } from "@/components/vaults/vault-holder-unread";
import { VaultRosterUnread } from "@/components/vaults/vault-roster-unread";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { sectionPositionMetadata } from "@/lib/shared/page-metadata";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { shortAddress } from "@/lib/shared/vault-amount-text";
import { loadYearnEthereumVault, type YearnVaultResponse } from "@/lib/sources/chain/yearn-ethereum-vault";
import { YEARN_CHAIN_ID } from "@/lib/sources/chain/yearn-ethereum-vault-directory";
import { loadYearnEthereumVaultTimeline } from "@/lib/sources/chain/yearn-ethereum-vault-timeline";
import {
  vaultHolderData,
  vaultHolderUnread,
  type VaultHolderData,
  type VaultHolderFacts,
} from "@/lib/vaults/holder-data";
import { vaultHolderFixture } from "@/lib/vaults/holder-fixture";
import { loadHolderDailyPrices } from "@/lib/vaults/holding-worth-read";
import { yearnVaultHref, yearnVaultRosterHref } from "@/lib/vaults/routes";
import { resolveYearnVaultHolder } from "@/lib/yearn/vault-holder";
import { isYearnRosterVault, loadYearnVaultRoster, yearnRosterEntry } from "@/lib/yearn/vault-roster";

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
const loadVault = cache((vault: string, holder: string | undefined) => loadYearnEthereumVault(vault, holder));
const load = (vault: string, holder: string | undefined) => loadVault(vault.toLowerCase(), holder?.toLowerCase());

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** The holding as the page draws it, or what was not read. A history that
 *  throws is one that was not read: what the vault answered still stands.
 *
 *  Without the vault's own `decimals()` there is no exponent to ask a share
 *  price with, and inventing one would print a 6-decimal price 1e12 too large. */
async function holdingOf(data: YearnVaultResponse): Promise<VaultHolderData | HoldingUnread> {
  const { vault, holder } = data;
  const entry = await yearnRosterEntry(vault.address);
  if (data.chainStale || !holder) return "vault";
  if (!entry) return "roster";
  if (vault.shareDecimals == null) return "decimals";
  const facts: VaultHolderFacts = {
    family: "yearn",
    holder: holder.address,
    block: data.blockNumber,
    readBy: serverReadOf(data),
    vault: {
      address: vault.address,
      name: vault.name ?? vault.censusName,
      symbol: vault.symbol ?? shortAddress(vault.address),
      release: vault.apiVersion,
      endorsed: vault.endorsed,
    },
    asset: vault.asset,
    shareDecimals: vault.shareDecimals,
    shares: holder.shares,
    claim: holder.claim,
    maxWithdraw: holder.maxWithdraw,
    totalSupply: vault.totalSupply,
    totalAssets: vault.totalAssets,
    sharePrice: vault.sharePrice,
  };
  try {
    const { timeline, allEvents } = await loadYearnEthereumVaultTimeline(vault.address, holder.address, {
      blockNumber: data.blockNumber,
      shareDecimals: vault.shareDecimals,
      assetDecimals: vault.asset.decimals,
      createdBlock: entry.createdBlock,
    });
    // The daily share price is Rails's store, not the history: without it the
    // chart keeps the price read at each event.
    const daily = await loadHolderDailyPrices(allEvents, { chainId: YEARN_CHAIN_ID, vault: vault.address }).catch(
      (error) => {
        console.error("Yearn vault holding: its daily share prices did not come back —", error);
        return [];
      },
    );
    return vaultHolderData(facts, timeline, allEvents, daily);
  } catch (error) {
    console.error("Yearn vault holding: its history did not come back —", error);
    return vaultHolderUnread(facts);
  }
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { vault, holder } = await params;
  const address = vault.toLowerCase();
  const subject = ADDRESS.test(holder) ? shortAddress(holder.toLowerCase()) : decodeURIComponent(holder);
  const meta = (name: string) =>
    sectionPositionMetadata({
      section: { label: "Vaults", chainId: YEARN_CHAIN_ID },
      market: name,
      subject,
      canonicalPath: yearnVaultHref(address, holder),
      description: `A Rails reading of this address's holding in the ${name} Yearn V3 vault: shares, claim, earned, what it can withdraw now, lifetime flows and every one of its own events, read from chain at one block.`,
    });
  // A fixture page reads nothing live, for its title either.
  const fixture = await vaultHolderFixture("yearn", searchParams, address, holder);
  if (fixture) return fixture.data ? meta(fixture.data.vault.name) : { title: "Yearn V3 vault" };
  if (!(await isYearnRosterVault(address))) return { title: "Yearn V3 vault" };
  // Metadata is about the VAULT and the address AS TYPED: metadata must not
  // make a network call of its own, so no name is resolved here. A typed address
  // is the page's own read key, so the two share one vault read.
  const data = await load(address, ADDRESS.test(holder) ? holder : undefined);
  return meta(data.vault.name ?? data.vault.censusName);
}

export default async function YearnVaultHoldingPage({ params, searchParams }: Props) {
  const { vault, holder } = await params;
  const address = vault.toLowerCase();
  const typed = decodeURIComponent(holder);
  if (!/^0x[0-9a-f]{40}$/.test(address)) notFound();

  const fixture = await vaultHolderFixture("yearn", searchParams, address, typed);
  if (fixture)
    return (
      <PageFixtureProvider value={{ name: fixture.name }}>
        <VaultHolderPositionPage data={fixture.data ?? notFound()} />
      </PageFixtureProvider>
    );

  // Catalogue membership is the served set, exactly as on the factsheet: a miss
  // means "not in this census", never "not a Yearn V3 vault".
  if (!(await isYearnRosterVault(address))) {
    const roster = await loadYearnVaultRoster();
    if (roster.source === "served") notFound();
    return <VaultRosterUnread session="yearn" backHref={yearnVaultRosterHref()} censusBlock={roster.censusBlock} />;
  }

  const lookup = await resolveYearnVaultHolder(typed);
  // The holder's name and kind, read beside the page's reads.
  const facts = startHolderFacts(lookup.address, 1, { explorer: "yearn", sample: null });
  const data = await load(address, lookup.address ?? undefined);
  const holding = holdingOf(data);
  return (
    <HolderFactsGate read={facts} found={holdingFound(holding)}>
      <VaultHolderRoute
        session="yearn"
        vaultHref={yearnVaultHref(address)}
        vaultName={data.vault.name ?? data.vault.censusName}
        vaultSymbol={data.vault.symbol}
        source={data.vault}
        lookup={lookup}
        holding={holding}
      />
    </HolderFactsGate>
  );
}
