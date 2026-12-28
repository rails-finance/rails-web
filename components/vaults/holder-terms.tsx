"use client";

// What a vault family adds to the holder's page
// (components/vaults/vault-holder-position-page.tsx): its receipts, the changes
// it knows of the vault's terms, what its rows show beyond the shared one, and
// what its accrual is. What a share price means is the family's mechanic, so its
// receipts stay in the family's lib folder.

import type { ReactNode } from "react";

import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import type { Provenance } from "@/components/shared/provenance";
import type { VaultTimelineProvKit, VaultTimelineRowProps } from "@/components/vaults/vault-timeline-row";
import type { MarketNote } from "@/lib/shared/market-note";
import type { SessionProtocol } from "@/lib/shared/sessions";
import type {
  VaultHistorySource,
  VaultHolderEvent,
  VaultHolderReconcile,
  VaultNote,
  VaultTimelineCoords,
  VaultWithheldBasis,
} from "@/lib/shared/vault-holder-timeline";
import type { VaultHolderFacts } from "@/lib/vaults/holder-data";
import type { VaultExplorer } from "@/lib/vaults/families";

/** What a row's extras read. */
export interface VaultRowPlace {
  event: VaultHolderEvent;
  /** The event before it in time, where the list holds it. */
  earlier: VaultHolderEvent | null;
  /** The newest row. */
  first: boolean;
  coords: VaultTimelineCoords;
  shareUnit: string;
}

export interface VaultHolderTerms {
  session: SessionProtocol & VaultExplorer;
  vaultHref: string;
  holderHref: string;
  /** The listing of the vault's holders, where there is one. */
  holdersHref?: string;
  /** Namespaces what a reader's browser remembers about the cards and the list. */
  persistPrefix: string;
  /** Why no dollar price is stated, where the explorer prices in dollars. */
  priceReason?: string;
  /** The family's "?" on an event. */
  learnMore: LearnMoreContent;
  /** The rewards paid outside the share, in the family's words. */
  rewards: string;
  /** The rows' receipts. */
  row: VaultTimelineProvKit;
  sharePrice: (facts: VaultHolderFacts) => Provenance;
  gate: (coords: VaultTimelineCoords, r: VaultHolderReconcile) => Provenance;
  /** The most rows a life may have and be drawn. */
  maxRows: number;
  horizon: (coords: VaultTimelineCoords, count: number, maxRows: number, basis: VaultWithheldBasis) => Provenance;
  /** A life the server is still storing; null where every read is whole. */
  building: ((coords: VaultTimelineCoords, building: NonNullable<VaultHistorySource["building"]>) => Provenance) | null;
  /** What the vault's accrual is, in the Lifetime flows Explanation. */
  accrual: (coords: VaultTimelineCoords) => ReactNode;
  /** The vault-wide changes it knows, placed among the rows by block. */
  notes?: (coords: VaultTimelineCoords, notes: readonly VaultNote[], shareUnit: string) => MarketNote[];
  /** What its rows add to the shared one. */
  rowExtras?: (
    place: VaultRowPlace,
  ) => Partial<Pick<VaultTimelineRowProps, "band" | "extraCells" | "extraRows" | "detailNotes" | "icon" | "withheld">>;
  /** A line about this address, under the overview (Umbrella's cooldown). */
  notice?: ReactNode;
}
