"use client";

// What clearing the debt set aside for redemptions would take from an Alchemist
// position now.

import { receipted } from "@/components/protocol/alchemix/alchemix-first-view";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { liveFigureProv, type AlchemixCoords } from "@/lib/alchemix/event-provenance";
import { ALCHEMIX_FIRST_VIEW } from "@/lib/alchemix/first-view-words";
import { feePercent, protocolFeeNow } from "@/lib/alchemix/protocol-fee";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatUnitsExact } from "@/lib/utils/format";
import type { AlchemixLiveState } from "@/types/api/alchemix";
import { ALCHEMIX_POSITION_NOTES } from "@/lib/alchemix/receipt-notes";

// check:prov reads this.
const PROV_EXEMPT =
  "the Lifetime flows Explanation's line on the earmarked debt: the panel (components/shared/lifetime-flows-panel.tsx) holds the receipts scope it draws in";

const W = ALCHEMIX_FIRST_VIEW.terms;
const NAME = "the Alchemix Explanation's terms";

export function AlchemixTerms({
  live,
  mytSymbol,
  syntheticSymbol: sym,
  coords,
}: {
  /** The current reading, of a position that holds something. */
  live: AlchemixLiveState;
  mytSymbol: string;
  syntheticSymbol: string;
  coords: AlchemixCoords;
}) {
  const u = live.collateral.underlying;
  const price = u?.sharePriceRaw ? Number(u.sharePriceRaw) / 10 ** u.decimals : null;
  const { earmarked } = live;
  if (!u || !price || !earmarked || !(earmarked.formatted > 0)) return null;
  const under = u.symbol ?? "underlying";
  // The cost takes the fee in, so with no fee read there is no cost.
  const fee = protocolFeeNow(coords.chainId, coords.lineKey);
  const shares = fee ? (earmarked.formatted / price) * (1 + fee.bps / 10_000) : null;
  return (
    <ExplainBullet data-alchemix-terms="">
      {fillNodes(
        shares != null ? W.earmarkedCost : W.earmarkedCostUnread,
        {
          earmarked: receipted(
            earmarked.formatted,
            sym,
            liveFigureProv("Earmarked debt", sym, earmarked.raw, live.asOfBlock, coords),
          ),
          shares:
            shares != null
              ? receipted(shares, mytSymbol, {
                  kind: "derived",
                  via: "from the reading's earmarked debt and share price",
                  words: ALCHEMIX_POSITION_NOTES.earmarkedCost,
                  summary: `Cost of the earmarked debt. The ${mytSymbol} it would take to clear it at the reading's share price, the redemption fee included.`,
                  formula: "earmarked debt ÷ share price × (1 + fee)",
                  inputs: [
                    {
                      label: "earmarked debt",
                      value: `${formatUnitsExact(earmarked.raw, 18)} ${sym}`,
                      kind: "chain",
                      pclass: "state",
                    },
                    {
                      label: "share price",
                      value: u?.sharePriceRaw ? `${formatUnitsExact(u.sharePriceRaw, u.decimals)} ${under}` : "—",
                      kind: "chain",
                      pclass: "state",
                    },
                    {
                      label: "fee",
                      value: feePercent(fee?.bps),
                      kind: "chain",
                      pclass: "state",
                      ...(fee ? { note: `protocolFee: ${fee.bps} basis points` } : {}),
                    },
                  ],
                  source: { block: live.asOfBlock },
                })
              : feePercent(null),
        },
        NAME,
      )}
    </ExplainBullet>
  );
}
