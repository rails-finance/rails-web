// The lines of a side's sum in cents (ui-jobs 743), for the flows verifiers:
// every priced line carries its cents; a line holding an unpriced leg draws
// "—", names its assets and is left out of the sum. Returns the sum in whole
// cents. Where no balancing line is drawn, a gap to `total` counts as added only if
// it is one `marketDrawn` leaves out (ui-jobs 1215).
import assert from "node:assert/strict";
import { marketDrawn } from "@/lib/shared/flows-sum";

export function centsOfLines(
  lines: readonly { cents?: number; unpriced?: string[]; amount: string; kind: string; none?: string }[],
  label: string,
  total: number,
): number {
  let sum = 0;
  for (const l of lines) {
    if (l.amount === "—") {
      assert.ok(l.unpriced?.length || l.none, `${label}: a line with no figure says why`);
      continue;
    }
    assert.ok(l.cents != null, `${label}: a priced ${l.kind} line carries its cents`);
    sum += l.cents;
  }
  const cents = Math.round(sum * 100) || 0;
  const whole = Math.round(total * 100) || 0;
  const gap = (whole - cents) / 100;
  const faces = lines.map((l) => l.cents ?? 0);
  return !lines.some((l) => l.kind === "rest" || l.amount === "—") && !marketDrawn(gap, faces, total) ? whole : cents;
}
