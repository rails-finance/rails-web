// A Maker vault's last life as its overview tells it, read from the
// Lifetime flows replay (`replayMaker`): when it filled and emptied, the
// stability fee its debt built, and what liquidations seized and cleared.
// A vault that emptied can take a new deposit; the life is the last. Collateral
// an auction handed back, put into the emptied vault and taken out again, is
// the end of the life the liquidation closed.

import { MK, type MakerReplayed } from "@/lib/makerdao/flows";
import type { Provenance } from "@/components/shared/provenance";
import { lastLife } from "@/lib/shared/last-life";

const DUST = 1e-9;
/** Collateral too small to be a balance left in the vault. */
const TRACE = 1e-6;

export interface MakerLife {
  /** Unix seconds of the row that filled the vault. */
  from: number;
  /** Unix seconds of the row that emptied it; null while open. */
  to: number | null;
  /** The stability fee the debt built between the life's rows. */
  fee: number;
  /** What the life's liquidations (grabs) seized and cleared. */
  seized: number;
  cleared: number;
  grabs: number;
  rows: number;
}

const sum = (rows: readonly MakerReplayed[], bucket: string) =>
  rows.reduce((t, r) => t + r.legs.filter((l) => l.bucket === bucket).reduce((a, l) => a + l.amount, 0), 0);

/** The rows put in what an auction returned and took it out, a trace aside,
 *  and nothing else. */
const onlyReturned = (life: readonly MakerReplayed[]) =>
  life[0].ev.returned &&
  life[life.length - 1].ev.inkAfter < TRACE &&
  life.every((r) => r.ev.debtAfter <= DUST && (r.ev.returned || r.ev.dink <= 0));

export function makerLife(replayed: readonly MakerReplayed[]): MakerLife | null {
  const span = lastLife(replayed, (r) => r.ev.inkAfter > DUST || r.ev.debtAfter > DUST);
  if (!span) return null;
  const life = replayed.slice(span.start, span.end + 1);
  if (span.start > 0 && onlyReturned(life)) return makerLife(replayed.slice(0, span.start));
  return {
    from: life[0].ev.ts,
    to: span.emptied ? life[life.length - 1].ev.ts : null,
    fee: sum(life, MK.fee),
    seized: sum(life, MK.seized),
    cleared: sum(life, MK.cleared),
    grabs: life.filter((r) => r.ev.kind === "grab").length,
    rows: life.length,
  };
}

// The overview's lifetime figures' receipts.
const replayProv = (summary: string, formula: string): Provenance => ({
  kind: "derived",
  via: "added up across the vault's Lifetime flows replay",
  summary,
  formula,
});
export const FEE_PROV = replayProv(
  "Stability fee paid. What the debt grew by between the vault's rows beyond what it drew or repaid: the art at each row times the growth of the Vat's rate since the row before.",
  "Σ (art × rate at the row − debt after the row before)",
);
export const SEIZED_PROV = replayProv(
  "Collateral seized. The collateral the vault's liquidations (Vat grabs) took, added up.",
  "Σ grab collateral moves",
);
export const CLEARED_PROV = replayProv(
  "Debt cleared. The debt the vault's liquidations (Vat grabs) took off it, added up.",
  "Σ grab debt moves",
);
