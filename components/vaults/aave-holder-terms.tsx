"use client";

// Aave's terms on a vault holder's page (components/vaults/holder-terms.tsx):
// Savings GHO, a static aToken and an Umbrella stake. A stake token's row
// carries the cooldown its transaction wrote, and the page states this
// address's cooldown now.

import { Fragment } from "react";
import Link from "next/link";

import { Prov } from "@/components/shared/provenance";
import { CatalogueMemberLink } from "@/components/vaults/aave-vault-holder-parts";
import { utcInstant } from "@/components/vaults/aave-vault-format";
import type { VaultHolderTerms, VaultRowPlace } from "@/components/vaults/holder-terms";
import { rawAmount as raw } from "@/components/vaults/vault-timeline-row";
import type { AaveVaultFamily } from "@/lib/aave-vaults/vault-catalog";
import {
  aaveVaultCooldownStateProv,
  aaveVaultSharePriceProv,
  type AaveVaultCoords,
} from "@/lib/aave-vaults/vault-provenance";
import {
  vaultTimelineAccrualProv,
  vaultTimelineAssetsProv,
  vaultTimelineBalanceAfterProv,
  vaultTimelineBalanceBeforeProv,
  vaultTimelineBuildingProv,
  vaultTimelineCooldownProv,
  vaultTimelineGateProv,
  vaultTimelineHorizonProv,
  vaultTimelineNoteProv,
  vaultTimelineSharePriceProv,
  vaultTimelineSharesProv,
} from "@/lib/aave-vaults/vault-timeline-provenance";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { durationWords } from "@/lib/shared/flows-changes";
import { vaultEventContent } from "@/lib/shared/learn-more-content";
import { vaultTermsNotes, type MarketNote } from "@/lib/shared/market-note";
import { AAVE_VAULT_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { shareText } from "@/lib/shared/vault-amount-text";
import {
  tailMaxRows,
  type AaveVaultNote,
  type VaultNote,
  type VaultTimelineCoords,
} from "@/lib/shared/vault-holder-timeline";
import { HOLDING_REWARDS } from "@/lib/vaults/card-words";
import type { VaultHolderFacts } from "@/lib/vaults/holder-data";
import { ethereumVaultHref, ethereumVaultsListingHref } from "@/lib/vaults/routes";

const n = (v: number) => v.toLocaleString("en-US");

/** The loader emits these three configuration events and no others. */
const isAaveNote = (note: VaultNote): note is AaveVaultNote =>
  note.kind === "target-rate" || note.kind === "cooldown-config" || note.kind === "unstake-window-config";

/** What moves the share price besides this address's events. */
const ACCRUAL: Record<AaveVaultFamily, string> = {
  sgho: "The vault's accrual moves the share price over time, and is not an event of this address.",
  stata: "This vault emits no accrual event: its share price grows with the interest on the supply it holds.",
  "umbrella-stake": "This token's assets are a stored counter.",
};

export const aaveHolderTerms = (f: VaultHolderFacts): VaultHolderTerms => {
  const family = f.family as AaveVaultFamily;
  const coordsOf = (x: VaultHolderFacts): AaveVaultCoords => ({
    readBy: x.readBy,
    blockNumber: x.block,
    vault: x.vault.address,
    vaultName: x.vault.name,
    assetSymbol: x.asset.symbol,
    shareSymbol: x.vault.symbol,
    reserveSymbol: x.reserveSymbol,
    holder: x.holder,
  });
  const c = coordsOf(f);
  const cooldown = f.cooldown && BigInt(f.shares.raw) > BigInt(0) ? f.cooldown : null;
  return {
    session: "aave-v3",
    vaultHref: ethereumVaultHref(f.vault.address),
    holderHref: ethereumVaultHref(f.vault.address, f.holder),
    holdersHref: ethereumVaultsListingHref({ vault: f.vault.address }),
    persistPrefix: "aave-vault",
    priceReason: AAVE_VAULT_USD_REASON,
    learnMore: vaultEventContent(family),
    rewards: HOLDING_REWARDS[family],
    row: {
      shares: vaultTimelineSharesProv,
      balanceAfter: vaultTimelineBalanceAfterProv,
      balanceBefore: vaultTimelineBalanceBeforeProv,
      assets: vaultTimelineAssetsProv,
      sharePrice: vaultTimelineSharePriceProv,
    },
    sharePrice: (x) => aaveVaultSharePriceProv(coordsOf(x), x.shareDecimals),
    gate: vaultTimelineGateProv,
    maxRows: tailMaxRows(MAINNET_CHAIN_ID),
    horizon: vaultTimelineHorizonProv,
    building: vaultTimelineBuildingProv,
    accrual: (coords) => <Prov info={vaultTimelineAccrualProv(coords, family)}>{ACCRUAL[family]}</Prov>,
    notes: aaveVaultTermsNotes,
    rowExtras,
    notice:
      cooldown || f.catalogued ? (
        <>
          {cooldown && (
            <p className="text-sm text-rb-500" data-holder-cooldown-state={cooldown.state}>
              Cooldown{" "}
              <span className="text-foreground" data-figure="holder-cooldown">
                <Prov info={aaveVaultCooldownStateProv(c)}>{cooldown.text}</Prov>
              </span>
            </p>
          )}
          {f.catalogued && (
            <p className="max-w-3xl text-sm leading-relaxed text-rb-500" data-figure="holder-catalogued">
              This address is itself one of Aave&rsquo;s vaults,{" "}
              <CatalogueMemberLink vault={f.catalogued} coords={c} what="This holder" />, with{" "}
              <Link
                href={ethereumVaultsListingHref({ vault: f.catalogued.address })}
                className={INLINE_LINK}
                prefetch={false}
                data-link="holder-vault-holders"
                data-holder-vault-holders={f.catalogued.address}
              >
                holders of its own
              </Link>
              .
            </p>
          )}
        </>
      ) : undefined,
  };
};

/** The cooldown a stake token wrote in the row's transaction, and the clock on
 *  the spine of a cooldown, which moves no shares. */
function rowExtras({ event, shareUnit }: VaultRowPlace): ReturnType<NonNullable<VaultHolderTerms["rowExtras"]>> {
  const cooldowns = event.extra?.kind === "umbrella" ? event.extra.cooldown : [];
  const sd = event.shareDecimals;
  return {
    ...(event.kind === "cooldown" ? { icon: "extend" } : {}),
    detailNotes: (rowCoords) =>
      cooldowns.length > 0 ? (
        <p className="mt-3 max-w-3xl text-[12px] leading-relaxed text-rb-500" data-figure="row-cooldown">
          {cooldowns.map((c, i) => (
            <Fragment key={`${c.endOfCooldown}:${i}`}>
              {i > 0 && " "}
              <Prov info={vaultTimelineCooldownProv(rowCoords)}>
                The token recorded a cooldown over {shareText(raw(c.amount, sd), sd)} {shareUnit}, ending{" "}
                {utcInstant(c.endOfCooldown)}, with {n(c.unstakeWindow)} seconds of window after it
              </Prov>
              .
            </Fragment>
          ))}{" "}
          That is what was written then. What this address&rsquo;s cooldown is now is the reading under the overview, at
          the page&rsquo;s block.
        </p>
      ) : null,
  };
}

/** The vault's terms that changed for every holder at once, as notes the list
 *  places among the rows by block and counts in nothing (`VaultTermsNote`,
 *  lib/shared/market-note.ts). */
export function aaveVaultTermsNotes(
  coords: VaultTimelineCoords,
  notes: readonly VaultNote[],
  shareUnit: string,
): MarketNote[] {
  return vaultTermsNotes(
    notes.filter(isAaveNote),
    { address: coords.vault ?? "", shareSymbol: shareUnit, protocolId: "aave-v3" },
    (note) => {
      const prov = vaultTimelineNoteProv(coords, note);
      switch (note.kind) {
        case "target-rate":
          return {
            headline: `${n(Number(note.fields.newRate))} bp`,
            quantity: "target rate",
            statement: `the vault's target rate was set to ${n(Number(note.fields.newRate))} basis points`,
            says: "The rate the vault pays changed for every holder at once.",
            prov,
          };
        case "cooldown-config":
          return {
            headline: durationWords(Number(note.fields.newCooldown)),
            quantity: "cooldown",
            statement: `the cooldown was set to ${n(Number(note.fields.newCooldown))} seconds, from ${n(Number(note.fields.oldCooldown))}`,
            says: `The wait before a holder can redeem changed for everyone at once, from ${durationWords(Number(note.fields.oldCooldown))}.`,
            prov,
          };
        case "unstake-window-config":
          return {
            headline: durationWords(Number(note.fields.newUnstakeWindow)),
            quantity: "redemption window",
            statement: `the redemption window was set to ${n(Number(note.fields.newUnstakeWindow))} seconds, from ${n(Number(note.fields.oldUnstakeWindow))}`,
            says: `The time a holder has to redeem after the cooldown changed for everyone at once, from ${durationWords(Number(note.fields.oldUnstakeWindow))}.`,
            prov,
          };
      }
    },
  );
}
