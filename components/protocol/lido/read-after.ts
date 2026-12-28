"use client";

// The Chart tab's read after a Lido transfer: the stake its Figures total
// (lib/lido/stake-after.ts), so there is no request. A stake has no debt.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { AfterRead } from "@/lib/shared/after-event";
import type { FlowUnit } from "@/lib/shared/flows-timeline";
import { eventRowId, weiNumber, type LidoHistoryRow } from "@/lib/lido/history";
import { shareMove, type LidoStakes } from "@/lib/lido/stake-after";
import { stakeAtProv } from "@/lib/lido/stake-provenance";
import { FLOWS } from "@/lib/lido/words";

export function useLidoReadAfter(
  rows: readonly LidoHistoryRow[],
  stakes: LidoStakes | null,
  unit: FlowUnit | undefined,
): ReadAfter {
  return useMemo(() => {
    const byId = new Map<string, AfterRead>();
    rows.forEach((row, i) => {
      const after = stakes?.rows[i]?.after;
      if (stakes?.accounts && after == null && shareMove(row) == null)
        byId.set(eventRowId(row), { status: "none", why: FLOWS.heldUnrecorded });
      if (!unit || after?.eth == null) return;
      const amount = weiNumber(after.eth.toString());
      const usd = amount * 10 ** unit.scale;
      byId.set(eventRowId(row), {
        status: "ready",
        sides: {
          collateral: {
            usd,
            prov: stakeAtProv("after", after, row),
            assets: amount > 0 ? [{ symbol: "stETH", amount, usd }] : [],
          },
        },
      });
    });
    const none: AfterRead = { status: "none", why: FLOWS.heldUnread };
    return {
      held: () => true,
      useRead: (event) => (event ? (byId.get(event.id) ?? none) : null),
    };
  }, [rows, stakes, unit]);
}
