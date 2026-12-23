"use client";

// What bears on an Alchemist position now, under its overview
// (components/shared/position-page/position-notice.tsx): an LTV at the
// liquidation threshold, one past the maximum, a position the index declined
// and a failed read of today's figures.

import { PositionNotice, type NoticeSentence } from "@/components/shared/position-page/position-notice";
import { Prov } from "@/components/shared/provenance";
import { lineRatioProv, ltvProv, type AlchemixCoords } from "@/lib/alchemix/event-provenance";
import { ALCHEMIX_FIRST_VIEW } from "@/lib/alchemix/first-view-words";
import { ltvOfCollateralization, ltvPct, ltvPrint } from "@/lib/alchemix/ltv";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import type { AlchemixLiveState } from "@/types/api/alchemix";

// check:prov reads this.
const PROV_EXEMPT = "a notice's sentences: they draw inside PositionNotice, which holds their receipts scope";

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
  const h = live?.health;
  const ltv = h ? ltvOfCollateralization(h.collateralizationRaw) : null;
  const threshold = h ? ltvOfCollateralization(h.collateralizationLowerBoundRaw) : null;
  const max = h ? ltvOfCollateralization(h.minimumCollateralizationRaw) : null;
  const ratio = (getter: "minimumCollateralization" | "collateralizationLowerBound", raw: string, block: number) => (
    <Prov info={lineRatioProv(getter, raw, block, coords)}>{ltvPct(raw)}</Prov>
  );
  const caution: NoticeSentence[] = [];
  const lines: NoticeSentence[] = [];
  if (h && ltv != null && threshold != null && ltv >= threshold) {
    const debt = live?.debt?.raw;
    caution.push({
      id: "at-threshold",
      node: fillNodes(
        W.atThreshold,
        {
          ltv:
            h.collateralValueRaw != null && debt != null ? (
              <Prov info={ltvProv(h.collateralValueRaw, debt, h.asOfBlock, coords)} value={String(ltv * 100)}>
                {ltvPrint(ltv)}
              </Prov>
            ) : (
              ltvPrint(ltv)
            ),
          threshold: ratio("collateralizationLowerBound", h.collateralizationLowerBoundRaw, h.asOfBlock),
        },
        NAME,
      ),
    });
  } else if (h && ltv != null && max != null && ltv > max)
    lines.push({
      id: "over-max",
      node: fillNodes(
        W.overMax,
        { max: ratio("minimumCollateralization", h.minimumCollateralizationRaw, h.asOfBlock) },
        NAME,
      ),
    });
  if (refusedReason) lines.push({ id: "refused", node: refusedReason });
  if (!live && !livePending) lines.push({ id: "unread", node: W.unread });
  return <PositionNotice caution={caution} lines={lines} />;
}
