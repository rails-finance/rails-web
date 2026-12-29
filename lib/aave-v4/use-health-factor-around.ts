"use client";

import { CARD_READS } from "@/lib/shared/card-reads";
import { useMemo } from "react";
import { usePageFixture } from "@/components/shared/page-fixture";
import { usePageRead } from "@/hooks/usePageRead";
import { fetchParsed, pageRead } from "@/lib/shared/page-read";
import type { AaveV4PremiumAt } from "@/lib/aave-v4/position-provenance";
import { healthFactorFromWad } from "@/lib/aave-family/health";

/** One end of an event's health-factor read: the spoke's figure at the end of a
 *  block, as a WAD string, or null when the position held no debt there. */
export interface HealthFactorRead {
  block: number;
  wad: string | null;
  /** The collateral factor of the position's collateral at that block (value-
   *  weighted over more than one), null with none; absent on an older answer. */
  collateralFactor?: number | null;
  collateralCount?: number;
  /** The position's risk premium at that block, in basis points; absent on an
   *  older answer. */
  riskPremiumBps?: number;
}

export type HealthFactorAround =
  | { status: "loading" }
  | { status: "miss" }
  | {
      status: "ok";
      before: HealthFactorRead;
      after: HealthFactorRead;
      /** Whether the event's reserve counted as collateral either side of the
       *  block, when the read was asked for it and found it. */
      collateral?: { before: boolean; after: boolean };
      /** The premium debt on the event's reserve either side of the block, in
       *  token units, when the read was asked for it and found it. */
      premiumDebt?: { before: string; after: string };
      /** The spoke's id of the reserve those two are of. */
      reserveId?: number;
    };

type Loaded = {
  before: HealthFactorRead;
  after: HealthFactorRead;
  collateral?: { before: boolean; after: boolean };
  premiumDebt?: { before: string; after: string };
  reserveId?: number;
};

// One request per (spoke, wallet, block): the opened card's grid and its
// explanation both read the figure, and a past block's answer never changes.
const reads = pageRead<Loaded>(
  fetchParsed((body) => {
    const d = body as Partial<Loaded>;
    return d.before && d.after
      ? {
          before: d.before,
          after: d.after,
          collateral: d.collateral,
          premiumDebt: d.premiumDebt,
          reserveId: d.reserveId,
        }
      : null;
  }),
);

const urlOf = (spoke: string, wallet: string, block: number, asset?: string, reserveId?: number) =>
  `/api/chain/aave-v4/health-factor?spoke=${spoke}&wallet=${wallet}&block=${block}${asset ? `&asset=${encodeURIComponent(asset)}` : ""}${asset && reserveId != null ? `&reserve=${reserveId}` : ""}`;

/** Start the read a card will make when it opens (pointer-over or focus of
 *  its row), so the opened grid finds it in the cache. */
export function prefetchHealthFactorAround(
  spoke: string | undefined,
  wallet: string | undefined,
  blockNumber?: number,
  asset?: string,
  reserveId?: number,
): void {
  if (!spoke || !wallet || blockNumber == null) return;
  void reads.load(urlOf(spoke, wallet, blockNumber, asset, reserveId));
}

/** The read a card has made, as the page holds it; nothing is asked for. */
export function heldHealthFactorAround(
  spoke: string | undefined,
  wallet: string | undefined,
  blockNumber?: number,
  asset?: string,
  reserveId?: number,
): HealthFactorAround {
  if (!spoke || !wallet || blockNumber == null) return { status: "miss" };
  const held = reads.get(urlOf(spoke, wallet, blockNumber, asset, reserveId));
  return held ? { status: "ok", ...held } : { status: "loading" };
}

/** The health factor at the end of the block before an event and of its own
 *  block, read from the spoke, with the position's risk premium. Read when
 *  `enabled`, once the reader has rested on the event (hooks/usePageRead.ts). `asset` (the event's reserve symbol) also reads its
 *  collateral flag and premium debt, on the reserve `reserveId` names; the grid and the explanation pass the same
 *  one so they share the request. */
export function useHealthFactorAround(
  enabled: boolean,
  spoke: string | undefined,
  wallet: string | undefined,
  blockNumber?: number,
  asset?: string,
  reserveId?: number,
): HealthFactorAround {
  // A page fixture reads nothing live.
  const fixture = usePageFixture() != null;
  const url =
    fixture || !enabled || !spoke || !wallet || blockNumber == null
      ? null
      : urlOf(spoke, wallet, blockNumber, asset, reserveId);
  const state = usePageRead(reads, url, true, CARD_READS.aaveV4Health);
  return useMemo(() => (state.status === "ok" ? { status: "ok", ...state.value } : state), [state]);
}

export const hfOf = (wad: string | null): number | null => (wad == null ? null : healthFactorFromWad(BigInt(wad)));

/** Whether the read's reserve is the event's. A server that does not take the
 *  id finds it by its token, which a spoke can list once per hub. */
export const readsReserve = (hf: HealthFactorAround, reserveId: number | undefined): boolean =>
  hf.status === "ok" && hf.reserveId != null && hf.reserveId === reserveId;

/** The read as the event's sentences take it, undefined until it lands. */
export const healthPairOf = (read: HealthFactorAround, reserveId: number | undefined) =>
  read.status === "ok"
    ? {
        before: hfOf(read.before.wad),
        after: hfOf(read.after.wad),
        collateral: readsReserve(read, reserveId) ? read.collateral : undefined,
      }
    : undefined;

/** The position's premium at one end of the read, for a debt receipt: its risk
 *  premium and, where the read is of the receipt's reserve, its premium debt
 *  there. Undefined until the read lands or where an older answer lacks the
 *  premium. */
export function premiumAt(
  hf: HealthFactorAround,
  end: "before" | "after",
  reserveId: number | undefined,
): AaveV4PremiumAt | undefined {
  if (hf.status !== "ok") return undefined;
  const bps = hf[end].riskPremiumBps;
  if (bps == null) return undefined;
  const at = { block: hf[end].block, riskPremiumBps: bps };
  return readsReserve(hf, reserveId) && hf.premiumDebt
    ? { ...at, premiumDebt: hf.premiumDebt[end] }
    : { ...at, premiumDebt: null };
}
