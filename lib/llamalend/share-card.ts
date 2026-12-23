// LlamaLend position → share-card model. The bridge between
// `loadLlamalendPositionTail`'s summary row (the same tail the position page
// itself awaits) and the shared card renderer — no second read; the live
// Controller read that carries the soft-liquidation band stays client-side.

import type { LlamalendPositionSummary, LlamalendPositionStatus } from "@/lib/sources/api/llamalend-positions";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { formatUsd } from "@/lib/shared/format-event";
import { shortSubject } from "@/lib/shared/page-metadata";
import { fmtHealth } from "@/lib/llamalend/event-figures";
import { llamalendConverted } from "@/lib/llamalend/held-usd";
import type { PositionCardModel } from "@/lib/share/position-card";
import { formatCompact } from "@/lib/shared/format-compact";

const STATUS_WORD: Record<LlamalendPositionStatus, string> = {
  open: "Open",
  closed: "Closed",
  liquidated: "Liquidated",
};

export function llamalendShareCardModel(
  position: LlamalendPositionSummary | null,
  user: string,
): PositionCardModel | null {
  // No row for this (controller, user) pair — `positionImage` degrades to the
  // static roster card rather than rendering an empty one.
  if (!position) return null;

  const stats: PositionCardModel["stats"] = [];

  if (position.status === "open") {
    // USD only on crvUSD-borrowed markets, same gate the detail card's own
    // headline applies; every other market states its own token stack.
    // The dollars count what the AMM converted from the collateral too.
    const converted = llamalendConverted(position.converted);
    const holds = position.collateral != null && (position.collateral > 0 || converted > 0);
    if (position.collateralUsd != null && holds) {
      stats.push({ label: CARD_VOCAB.collateral, value: formatUsd(position.collateralUsd) });
    } else if (holds) {
      stats.push({
        label: CARD_VOCAB.collateral,
        value: [
          position.collateral ? `${formatCompact(position.collateral)} ${position.collateralSymbol}` : null,
          converted > 0 ? `${formatCompact(converted)} ${position.borrowedSymbol}` : null,
        ]
          .filter(Boolean)
          .join(" + "),
      });
    }
    // `collateral == null` (the controller's unstated sentinel) draws text on
    // the detail card, so this card states no figure for it.

    if (position.debtUsd != null && position.debt > 0) {
      stats.push({ label: CARD_VOCAB.debt, value: formatUsd(position.debtUsd) });
    } else if (position.debt > 0) {
      stats.push({ label: CARD_VOCAB.debt, value: `${formatCompact(position.debt)} ${position.borrowedSymbol}` });
    }

    // The third column is the position's state: the health when anyone may
    // liquidate it, else the amount the AMM has converted while that is live.
    if (position.liquidatable && position.healthFull != null) {
      stats.push({ label: "Liquidatable", value: `health ${fmtHealth(position.healthFull)}` });
    } else if (position.inSoftLiq && position.converted != null && position.converted > 0) {
      stats.push({
        label: "In soft-liquidation",
        value: `${formatCompact(position.converted)} ${position.borrowedSymbol}`,
      });
    }
  } else {
    // Closed/liquidated: the last emitted absolutes, usually back at zero —
    // the API carries no peak figures, so the terminal card never claims
    // "Peak", matching the detail card's own labels.
    if (position.collateral != null && position.collateral > 0) {
      stats.push({
        label: CARD_VOCAB.finalCollateral,
        value: `${formatCompact(position.collateral)} ${position.collateralSymbol}`,
      });
    }
    if (position.debt > 0) {
      stats.push({ label: CARD_VOCAB.finalDebt, value: `${formatCompact(position.debt)} ${position.borrowedSymbol}` });
    }
  }

  return {
    session: "llamalend",
    subject: shortSubject(user),
    status: STATUS_WORD[position.status],
    stats,
    asOf: new Date(),
  };
}
