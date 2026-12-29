// What an Alchemist card's bullets need beyond its legs, from what the page
// holds: read by the card (components/protocol/alchemix/alchemix-event-card.tsx)
// and the page's copy (lib/alchemix/export-events.ts).

import type { AlchemixCardProse } from "@/lib/alchemix/card-clauses";
import type { AlchemistEvent } from "@/lib/alchemix/explainer-clauses";
import { lineProtocolFeeStep } from "@/lib/alchemix/lines";
import { collateralTakenRaw, type AlchemixReading, type AlchemixUnderlyingUnit } from "@/lib/alchemix/readings-before";
import { redemptionNet } from "@/lib/alchemix/redemption-net";

export interface AlchemixCardFacts {
  mytSymbol: string;
  underlyingDecimals: number | null;
  /** The reading before the card's block. */
  before: AlchemixReading | null;
  unit: AlchemixUnderlyingUnit | null;
  /** A line-scope row shares the card's block. */
  lineEventInBlock: boolean;
}

export function alchemixCardProse(
  lead: AlchemistEvent,
  { mytSymbol, underlyingDecimals, before, unit, lineEventInBlock }: AlchemixCardFacts,
): AlchemixCardProse {
  const { chainId, lineKey, eventType } = lead.context.data;
  const isRedemption = eventType === "redemption";
  // The fee in force at this card's block (lib/alchemix/protocol-fee.ts).
  const fee = lineProtocolFeeStep(chainId, lineKey, lead.blockNumber);
  return {
    underlyingDecimals,
    mytSymbol,
    protocolFeeBps: fee?.bps ?? null,
    collateralTakenRaw: isRedemption ? collateralTakenRaw(lead, before) : null,
    readingBefore: before,
    lineEventInBlock,
    redemptionNet: isRedemption
      ? redemptionNet(lead, before, unit?.decimals ?? null, fee?.bps ?? null, fee?.read ?? null)
      : null,
    underlyingSymbol: unit?.symbol ?? null,
  };
}
