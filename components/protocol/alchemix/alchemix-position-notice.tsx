"use client";

// What bears on an Alchemist position's risk now, under its overview: an LTV
// at the liquidation threshold, one past the maximum, a position the index
// declined and a failed read of today's figures.

import { AlertTriangle } from "lucide-react";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { lineRatioProv, ltvProv, type AlchemixCoords } from "@/lib/alchemix/event-provenance";
import { ALCHEMIX_FIRST_VIEW } from "@/lib/alchemix/first-view-words";
import { ltvOfCollateralization, ltvPct, ltvPrint } from "@/lib/alchemix/ltv";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import type { AlchemixLiveState } from "@/types/api/alchemix";

const W = ALCHEMIX_FIRST_VIEW.notice;
const NAME = "the Alchemix notice";

export function AlchemixPositionNotice({
  live,
  livePending,
  refusedReason,
  coords,
}: {
  live: AlchemixLiveState | null;
  livePending: boolean;
  /** Why the index states no figures for it; null where it does. */
  refusedReason: string | null;
  coords: AlchemixCoords;
}) {
  const registry = useReceiptRegistry();
  const h = live?.health;
  const ltv = h ? ltvOfCollateralization(h.collateralizationRaw) : null;
  const threshold = h ? ltvOfCollateralization(h.collateralizationLowerBoundRaw) : null;
  const max = h ? ltvOfCollateralization(h.minimumCollateralizationRaw) : null;
  const atThreshold = ltv != null && threshold != null && ltv >= threshold;
  const overMax = !atThreshold && ltv != null && max != null && ltv > max;
  const lines = [
    overMax && h
      ? fillNodes(
          W.overMax,
          {
            max: (
              <Prov
                info={lineRatioProv("minimumCollateralization", h.minimumCollateralizationRaw, h.asOfBlock, coords)}
              >
                {ltvPct(h.minimumCollateralizationRaw)}
              </Prov>
            ),
          },
          NAME,
        )
      : null,
    refusedReason,
    !live && !livePending ? W.unread : null,
  ].filter((l) => l != null && l !== "");
  if (!atThreshold && lines.length === 0) return null;
  return (
    <ProvReceiptsScope registry={registry} bounds={false}>
      <div className="space-y-3">
        {atThreshold && h && live?.debt && h.collateralValueRaw != null && ltv != null && (
          <div
            className="notice-caution flex items-start gap-2 p-3 text-caution-700 dark:text-caution-400"
            data-alchemix-caution=""
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="min-w-0 flex-1 text-sm leading-relaxed">
              {fillNodes(
                W.atThreshold,
                {
                  ltv: (
                    <Prov
                      info={ltvProv(h.collateralValueRaw, live.debt.raw, h.asOfBlock, coords)}
                      value={String(ltv * 100)}
                    >
                      {ltvPrint(ltv)}
                    </Prov>
                  ),
                  threshold: (
                    <Prov
                      info={lineRatioProv(
                        "collateralizationLowerBound",
                        h.collateralizationLowerBoundRaw,
                        h.asOfBlock,
                        coords,
                      )}
                    >
                      {ltvPct(h.collateralizationLowerBoundRaw)}
                    </Prov>
                  ),
                },
                NAME,
              )}
            </p>
          </div>
        )}
        {lines.map((l, i) => (
          <p key={i} className="text-sm text-rb-500" data-alchemix-notice="">
            {l}
          </p>
        ))}
      </div>
    </ProvReceiptsScope>
  );
}
