// The receipt's untraced-input self-audit (components/shared/provenance.tsx):
// every identifier a formula names should match one of its input rows. Matching
// is lenient (substring, either direction: "shares" ↔ "borrowShares"), so only
// a wholly missing operand flags. A unit after a number ("12 USDC", "30 days")
// is no operand: a word with a capital in it, as a token's symbol has, or a
// time. Pure, so a unit test runs the same rule.

/** Formula words that are not operands. */
const FORMULA_STOPWORDS = new Set([
  "rounded",
  "rounding",
  "up",
  "down",
  "the",
  "of",
  "at",
  "to",
  "per",
  "and",
  "or",
  "wei",
  "abs",
  "min",
  "max",
  "sum",
  "floor",
  "ceil",
]);

/** A plain number with its unit: the number is kept. So an operand with a
 *  capital in it ("LTV") is missed where no operator stands before it. */
const UNIT = /(?<![\w.^,])(\d[\d,]*(?:\.\d+)?) (?:[a-z0-9]*[A-Z]\w*|(?:second|minute|hour|day|year)s?\b)/g;

/** How the count row of a long sum is labelled (lib/shared/sum-receipt.ts): "events added". */
export const SUMMED = "added";

/** The formula without its sums and counts: each "Σ" or "count" goes with its
 *  term, up to the next sign outside brackets. */
function withoutSums(formula: string): string {
  let out = "";
  for (let i = 0; i < formula.length; ) {
    if (formula[i] !== "Σ" && !/^count\(/.test(formula.slice(i))) {
      out += formula[i++];
      continue;
    }
    for (let depth = 0; i < formula.length; i++) {
      const c = formula[i];
      if (c === "(") depth++;
      else if (c === ")" && --depth < 0) break;
      else if (depth === 0 && /^ [−+÷·] /.test(formula.slice(i))) break;
    }
  }
  return out;
}

/** The words a formula names that no input label carries; none where the
 *  receipt has no formula or no input rows. A sum over many events is traced by
 *  its count row in place of its terms. */
export function untracedInputs(formula: string | undefined, leaves: readonly { label: string }[]): string[] {
  if (!formula || leaves.length === 0) return [];
  const named = leaves.some((l) => l.label.endsWith(` ${SUMMED}`)) ? withoutSums(formula) : formula;
  return [
    ...new Set(
      (named.replace(UNIT, "$1").match(/\b[A-Za-z_][A-Za-z0-9_]{2,}\b/g) ?? []).filter((t) => {
        const lt = t.toLowerCase();
        if (FORMULA_STOPWORDS.has(lt)) return false;
        return !leaves.some((l) => {
          const ll = l.label.toLowerCase();
          return ll.includes(lt) || lt.includes(ll);
        });
      }),
    ),
  ];
}
