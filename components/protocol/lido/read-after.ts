"use client";

// The Chart tab's read after a Lido transfer: the stake its Figures total
// (lib/lido/stake-after.ts), so there is no request. A stake has no debt.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { AfterRead } from "@/lib/shared/after-event";
import type { FlowUnit } from "@/lib/shared/flows-timeline";
import { eventRowId, weiNumber, type LidoHistoryRow } from "@/lib/lido/history";
import type { LidoStakes } from "@/lib/lido/stake-after";
import { stakeAtProv } from "@/lib/lido/stake-provenance";
import type { LidoStakeRead } from "@/lib/lido/types";

export function useLidoReadAfter(
  rows: readonly LidoHistoryRow[],
  stakes: LidoStakes | null,
  r: LidoStakeRead,
  unit: FlowUnit | undefined,
): ReadAfter {
  return useMemo(() => {
    const byId = new Map<string, AfterRead>();
    rows.forEach((row, i) => {
      const after = stakes?.rows[i]?.after;
      if (!unit || after?.eth == null) return;
      const amount = weiNumber(after.eth.toString());
      const usd = amount * 10 ** unit.scale;
      byId.set(eventRowId(row), {
        status: "ready",
        sides: {
          collateral: {
            usd,
            prov: stakeAtProv("after", after, row, r),
            assets: amount > 0 ? [{ symbol: "stETH", amount, usd }] : [],
          },
        },
      });
    });
    const none: AfterRead = { status: "none", why: "what the wallet held then is not known" };
    return {
      held: () => true,
      useRead: (event) => (event ? (byId.get(event.id) ?? none) : null),
    };
  }, [rows, stakes, r, unit]);
}
