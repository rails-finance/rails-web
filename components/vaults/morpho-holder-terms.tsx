"use client";

// MetaMorpho's terms on a vault holder's page (components/vaults/holder-terms.tsx).
//
// Each row carries an allocation band: the markets the vault's asset sat in at
// that row's block, divided by this address's proportional slice of each
// (components/protocol/morpho-base/vault-allocation-band.tsx). The band is
// never stored: it is read again on every request, over the newest rows.

import { VaultAllocationBand, VaultAllocationDetail } from "@/components/protocol/morpho-base/vault-allocation-band";
import type { EventCellSpec } from "@/components/shared/event-cells";
import type { SheetRow } from "@/components/shared/event-sheet";
import { NotLoaded } from "@/components/shared/not-loaded";
import { Prov } from "@/components/shared/provenance";
import type { VaultHolderTerms } from "@/components/vaults/holder-terms";
import { rawAmount as raw } from "@/components/vaults/vault-timeline-row";
import { vaultSharePriceProv } from "@/lib/morpho-base/vault-provenance";
import {
  morphoVaultTimelineAccrualProv,
  morphoVaultTimelineAssetsProv,
  morphoVaultTimelineBalanceAfterProv,
  morphoVaultTimelineBuildingProv,
  morphoVaultTimelineExponentProv,
  morphoVaultTimelineGateProv,
  morphoVaultTimelineHorizonProv,
  morphoVaultTimelineNoteProv,
  morphoVaultTimelineShareOfVaultProv,
  morphoVaultTimelineSharePriceProv,
  morphoVaultTimelineSharesProv,
} from "@/lib/morpho-base/vault-timeline-provenance";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { numberText } from "@/lib/utils/format";
import { vaultEventContent } from "@/lib/shared/learn-more-content";
import { vaultTermsNotes, type MarketNote } from "@/lib/shared/market-note";
import { pctText, shareText } from "@/lib/shared/vault-amount-text";
import {
  tailMaxRows,
  type MorphoVaultNote,
  type VaultHolderEvent,
  type VaultNote,
  type VaultTimelineCoords,
} from "@/lib/shared/vault-holder-timeline";
import { withScaleNote } from "@/lib/vaults/asset-scale-words";
import { HOLDING_REWARDS } from "@/lib/vaults/card-words";
import type { VaultHolderFacts } from "@/lib/vaults/holder-data";
import { metaMorphoVaultHref, metaMorphoVaultsListingHref } from "@/lib/vaults/routes";

/** The loader emits these three configuration events and no others. */
const isMorphoNote = (note: VaultNote): note is MorphoVaultNote =>
  note.kind === "fee" || note.kind === "vault-name" || note.kind === "vault-symbol";

/** The supply this address's balance was a share of at a row's block. */
const supplyAt = (event: VaultHolderEvent): string | null =>
  event.extra?.kind === "metamorpho" ? event.extra.totalSupplyAtBlock : null;

export const morphoHolderTerms = (f: VaultHolderFacts): VaultHolderTerms => ({
  session: "morpho",
  vaultHref: metaMorphoVaultHref(MAINNET_CHAIN_ID, f.vault.address),
  holderHref: metaMorphoVaultHref(MAINNET_CHAIN_ID, f.vault.address, f.holder),
  holdersHref: metaMorphoVaultsListingHref(MAINNET_CHAIN_ID, { vault: f.vault.address }),
  persistPrefix: "morpho-base-vault",
  learnMore: vaultEventContent("morpho"),
  rewards: HOLDING_REWARDS.morpho,
  row: {
    shares: morphoVaultTimelineSharesProv,
    balanceAfter: morphoVaultTimelineBalanceAfterProv,
    assets: morphoVaultTimelineAssetsProv,
    sharePrice: morphoVaultTimelineSharePriceProv,
  },
  sharePrice: (x) =>
    withScaleNote(
      vaultSharePriceProv({
        chainId: MAINNET_CHAIN_ID,
        readBy: x.readBy,
        blockNumber: x.block,
        vault: x.vault.address,
        vaultName: x.vault.name,
        assetSymbol: x.asset.symbol,
        shareSymbol: x.vault.symbol,
      }),
      x.scaleNote ?? null,
    ),
  gate: morphoVaultTimelineGateProv,
  maxRows: tailMaxRows(MAINNET_CHAIN_ID),
  horizon: morphoVaultTimelineHorizonProv,
  building: morphoVaultTimelineBuildingProv,
  accrual: (coords) => (
    <>
      <Prov info={morphoVaultTimelineAccrualProv(coords)}>
        The vault&rsquo;s interest and its moves between markets change the share price, and are not events of this
        address.
      </Prov>{" "}
      <Prov info={morphoVaultTimelineExponentProv(coords, f.shareDecimals, f.asset.decimals, f.decimalsOffset ?? null)}>
        Each share price is what 10^{f.shareDecimals} of the share&rsquo;s smallest units convert to
      </Prov>
      .
    </>
  ),
  notes: morphoVaultTermsNotes,
  rowExtras: ({ event, earlier, first, coords, shareUnit }) => ({
    band: (
      <VaultAllocationBand
        event={event}
        coords={{ ...coords, blockNumber: event.blockNumber, txHash: event.txHash }}
        assetSymbol={f.asset.symbol}
        // The newest row states the rule.
        first={first}
        withheld={f.withheld}
      />
    ),
    extraCells: (rowCoords) => [shareOfVaultCell(event, rowCoords, shareUnit)],
    extraRows: (rowCoords) => [shareOfVaultRow(event, rowCoords, shareUnit)],
    detailNotes: (rowCoords) =>
      event.extra?.kind === "metamorpho" && event.extra.allocation ? (
        <VaultAllocationDetail
          event={event}
          earlier={earlier}
          coords={rowCoords}
          assetSymbol={f.asset.symbol}
          withheld={f.withheld}
        />
      ) : (
        <p className="mt-3 text-[12px] leading-relaxed text-rb-500" data-figure="row-markets-unread">
          Not read: the markets this address&rsquo;s claim sat in at block {event.blockNumber.toLocaleString("en-US")}.
          The page reads them for its newest events, and tries a failed read again on the next visit.
        </p>
      ),
  }),
});

/** What proportion of the vault this address held after the row — the page's
 *  central question, asked at a block the address chose by transacting. */
export function shareOfVaultCell(
  event: VaultHolderEvent,
  coords: VaultTimelineCoords,
  shareUnit: string,
): EventCellSpec {
  const supply = supplyAt(event);
  const balance = BigInt(event.balanceAfter);
  return {
    kind: "stat",
    key: "share-of-vault",
    label: "Share of the vault after this",
    figure: "row-share-of-vault",
    tip: supply
      ? `This address's balance over the ${shareText(raw(supply, event.shareDecimals), event.shareDecimals)} ${shareUnit} in existence at block ${event.blockNumber.toLocaleString("en-US")}.`
      : "The vault's supply at this block was not read, so no proportion is stated.",
    // Derived from the balance and the supply at the row's block.
    changed: event.sharesDelta !== "0",
    inputs: ["balance"],
    value:
      supply && BigInt(supply) > BigInt(0)
        ? {
            after: {
              text: pctText(Number(balance) / Number(BigInt(supply))),
              info: morphoVaultTimelineShareOfVaultProv(coords, {
                balanceAfter: event.balanceAfter,
                totalSupply: supply,
              }),
            },
          }
        : { after: { text: <NotLoaded className="text-sm font-semibold text-rb-500" /> } },
  };
}

/** The same proportion as a row of the sheet's breakdown: the balance over
 *  the supply at the row's block, with the receipt the cell has. */
export function shareOfVaultRow(event: VaultHolderEvent, coords: VaultTimelineCoords, shareUnit: string): SheetRow {
  const supply = supplyAt(event);
  const read = supply && BigInt(supply) > BigInt(0);
  return {
    key: "share-of-vault",
    label: "Share of the vault after this",
    amount: read
      ? {
          text: pctText(Number(BigInt(event.balanceAfter)) / Number(BigInt(supply))),
          info: morphoVaultTimelineShareOfVaultProv(coords, {
            balanceAfter: event.balanceAfter,
            totalSupply: supply,
          }),
        }
      : { text: "Not read on this page" },
    tip: supply
      ? `This address's balance over the ${shareText(raw(supply, event.shareDecimals), event.shareDecimals)} ${shareUnit} in existence at block ${event.blockNumber.toLocaleString("en-US")}.`
      : "The vault's supply at this block was not read, so no proportion is stated.",
  };
}

/** The vault's terms that changed for every holder at once, as notes the list
 *  places among the rows by block and counts in nothing. What a performance fee
 *  or a rename means is MetaMorpho's mechanic, so the words are built here
 *  (`VaultTermsNote`, lib/shared/market-note.ts). */
/** The vault's terms that changed for every holder at once, as notes the list
 *  places among the rows by block and counts in nothing (`VaultTermsNote`,
 *  lib/shared/market-note.ts). */
export function morphoVaultTermsNotes(
  coords: VaultTimelineCoords,
  notes: readonly VaultNote[],
  shareUnit: string,
): MarketNote[] {
  return vaultTermsNotes(
    notes.filter(isMorphoNote),
    {
      address: coords.vault ?? "",
      shareSymbol: shareUnit,
      protocolId: coords.chainId === 1 ? "morpho" : "morpho-base",
    },
    (note) => {
      const prov = morphoVaultTimelineNoteProv(coords, note);
      switch (note.kind) {
        case "fee": {
          // The WAD is the contract's unit; the percentage is the same
          // number read in the units the fee is quoted in everywhere else.
          const pct = numberText(Number(note.fields.newFee) / 1e16, { maximumFractionDigits: 4 });
          return {
            headline: `${pct}%`,
            quantity: "performance fee",
            statement: `the vault's performance fee was set to ${pct}% of the interest its markets earn, which the contract stores as ${note.fields.newFee}`,
            says: "The vault's share of the interest its markets earn changed for every holder at once.",
            prov,
          };
        }
        case "vault-name":
          return {
            headline: note.fields.name,
            quantity: "share token name",
            statement: `the share token was named "${note.fields.name}"`,
            says: "The vault's share token was given its name.",
            prov,
          };
        case "vault-symbol":
          return {
            headline: note.fields.symbol,
            quantity: "share token symbol",
            statement: `the share token's symbol was set to "${note.fields.symbol}"`,
            says: "The vault's share token was given its symbol.",
            prov,
          };
      }
    },
  );
}
