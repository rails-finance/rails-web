"use client";

// The terms an Alchemist position runs on, at the head of the Lifetime flows
// Explanation: how the vault's yield reaches it, the debt set aside for
// redemptions and what clearing it would take, the redemption fee and the
// market's liquidations.

import type { ReactNode } from "react";
import { receipted } from "@/components/protocol/alchemix/alchemix-first-view";
import { formatSharePrice } from "@/components/protocol/alchemix/alchemix-position-card";
import { Prov } from "@/components/shared/provenance";
import {
  lineLiquidationsProv,
  liveFigureProv,
  sharePriceProv,
  type AlchemixCoords,
} from "@/lib/alchemix/event-provenance";
import { ALCHEMIX_FIRST_VIEW } from "@/lib/alchemix/first-view-words";
import { feePercent, protocolFeeNow } from "@/lib/alchemix/protocol-fee";
import { explorerUrl, type ChainId } from "@/lib/shared/chains";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatUnitsExact } from "@/lib/utils/format";
import type { AlchemixLiveState } from "@/types/api/alchemix";

// check:prov reads this.
const PROV_EXEMPT =
  "the Lifetime flows Explanation's opening lines: the panel (components/shared/lifetime-flows-panel.tsx) holds the receipts scope they draw in";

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
  const under = u?.symbol ?? "underlying";
  const vault = live.collateral.mytAddress;
  const price = u?.sharePriceRaw ? Number(u.sharePriceRaw) / 10 ** u.decimals : null;
  const fee = protocolFeeNow(coords.chainId, coords.lineKey);
  const earmarked = live.earmarked && live.earmarked.formatted > 0 ? live.earmarked : null;
  // The cost takes the fee in, so with no fee read there is no cost.
  const shares = earmarked && price && fee ? (earmarked.formatted / price) * (1 + fee.bps / 10_000) : null;
  const costUnread = earmarked != null && !!price && !fee;
  const liquidations = live.health?.lineLiquidations ?? null;
  const lines: ReactNode[] = [];
  if (u && price != null)
    lines.push(
      fillNodes(
        W.price,
        {
          vault: vault ? (
            <a
              href={explorerUrl(coords.chainId as ChainId, "address", vault)}
              target="_blank"
              rel="noopener"
              className="link"
            >
              {mytSymbol}
            </a>
          ) : (
            mytSymbol
          ),
          price: (
            <Prov
              info={sharePriceProv(
                mytSymbol,
                under,
                u.sharePriceRaw,
                u.decimals,
                u.sharePriceAsOfBlock,
                vault ?? null,
                coords,
              )}
              value={String(price)}
              symbol={under}
            >
              {formatSharePrice(price, u.decimals)} {under}
            </Prov>
          ),
        },
        NAME,
      ),
    );
  if (earmarked)
    lines.push(
      fillNodes(
        shares != null ? W.earmarkedCost : costUnread ? W.earmarkedCostUnread : W.earmarked,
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
              : costUnread
                ? feePercent(null)
                : null,
        },
        NAME,
      ),
    );
  if (!fee) lines.push(fillNodes(W.feeUnread, { fee: feePercent(null) }, NAME));
  else if (fee.bps > 0)
    lines.push(
      fillNodes(
        W.fee,
        {
          fee: (
            <Prov
              info={{
                kind: "chain",
                pclass: "state",
                summary: "Redemption fee. The market's protocolFee, in hundredths of a percent.",
                contract: { name: "Alchemist V3" },
                via: fee.read,
                verify: { kind: "recompute", text: "Call protocolFee() on the Alchemist" },
              }}
              value={String(fee.bps / 100)}
            >
              {feePercent(fee.bps)}
            </Prov>
          ),
        },
        NAME,
      ),
    );
  if (liquidations) {
    const n = liquidations.count;
    lines.push(
      fillNodes(
        n > 0 ? W.liquidations : W.noLiquidations,
        {
          market: sym,
          count: (
            <Prov info={lineLiquidationsProv(n, liquidations.throughBlock, coords)} value={String(n)}>
              {n === 0 ? "No position" : `${n.toLocaleString("en-US")} ${n === 1 ? "liquidation" : "liquidations"}`}
            </Prov>
          ),
        },
        NAME,
      ),
    );
  }
  if (lines.length === 0) return null;
  return (
    <div className="space-y-2" data-alchemix-terms="">
      {lines.map((l, i) => (
        <p key={i}>{l}</p>
      ))}
    </div>
  );
}
