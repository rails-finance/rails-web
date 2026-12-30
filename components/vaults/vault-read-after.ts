"use client";

// The Chart tab's read after a vault holder's event. The row holds the shares
// after it and the share price of its block, so there is no request: the claim
// is the one its figures total (vault-sheet.tsx), in the chart's unit.

import { HOLDER_EVENT_NOTES } from "@/lib/vaults/receipt-notes";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { Provenance } from "@/components/shared/provenance";
import type { AfterRead } from "@/lib/shared/after-event";
import type { VaultHolderEvent } from "@/lib/shared/vault-holder-timeline";
import { useMemo } from "react";

/** The claim right after `e`, in grains of the asset (`FlowUnit`). */
export function vaultAfter(
  e: VaultHolderEvent,
  o: { shareSymbol: string; assetSymbol: string; scale: number },
): AfterRead {
  if (e.sharePriceAtBlock == null) return { status: "none", why: `the share price was not read at this event` };
  const shares = Number(e.balanceAfter) / 10 ** e.shareDecimals;
  const usd = ((shares * Number(e.sharePriceAtBlock)) / 10 ** e.assetDecimals) * 10 ** o.scale;
  const prov: Provenance = {
    kind: "chain-derived",
    words: HOLDER_EVENT_NOTES.after,
    pclass: "state",
    source: { block: e.blockNumber, txHash: e.txHash },
    summary: `Claim after this event. The shares held then, valued in ${o.assetSymbol} at the vault's share price at its block.`,
    via: "the replay of this address's transfers × convertToAssets(1 share) at the event's block",
    formula: "shares held after ÷ 10^share decimals × share price ÷ 10^asset decimals",
    inputs: [
      { label: "shares held after", value: e.balanceAfter, kind: "chain-derived", pclass: "emitted" },
      { label: "share price", value: e.sharePriceAtBlock, kind: "chain", pclass: "state" },
      { label: "share decimals", value: String(e.shareDecimals), kind: "chain", pclass: "state" },
      { label: "asset decimals", value: String(e.assetDecimals), kind: "chain", pclass: "state" },
    ],
  };
  return {
    status: "ready",
    sides: { collateral: { usd, prov, assets: shares > 0 ? [{ symbol: o.shareSymbol, amount: shares, usd }] : [] } },
  };
}

export const vaultReadAfter = (
  byId: ReadonlyMap<string, VaultHolderEvent>,
  o: { shareSymbol: string; assetSymbol: string; scale: number },
): ReadAfter => ({
  held: () => true,
  useRead: (event) =>
    useMemo(() => {
      const row = event && byId.get(event.id);
      return row ? vaultAfter(row, o) : null;
    }, [event]),
});
