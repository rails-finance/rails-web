// A lending health factor in words, one format for every card, event, sentence,
// export and share image that prints one. Client-safe.

/** A health factor at or above this reads as a capped figure (">100"). */
export const HF_CAP = 100;

/** Four decimals, rounded down under 1 so a liquidatable 0.99997 never reads 1.0000. */
export const hf4 = (hf: number): string => (hf < 1 ? (Math.floor(hf * 1e4 + 1e-9) / 1e4).toFixed(4) : hf.toFixed(4));

const CAPPED = `>${HF_CAP}`;

/** RULE (ui-jobs 1325): "∞" means no debt (null) and nothing else. A debt's
 *  factor that would print as 100 or more is capped at ">100". Four decimals below 1.1, so
 *  1.0004 does not read as the liquidation line; two above. */
export function healthFactorText(hf: number | null): string {
  if (hf == null) return "∞";
  if (Number.isNaN(hf)) return "—";
  if (Number(hf.toFixed(2)) >= HF_CAP) return CAPPED;
  return hf < 1.1 ? hf4(hf) : hf.toFixed(2);
}

/** In a sentence: "over 100" where the label reads ">100". */
export const healthFactorProse = (hf: number | null): string => healthFactorText(hf).replace(CAPPED, `over ${HF_CAP}`);
