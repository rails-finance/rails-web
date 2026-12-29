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
  "each",
  "and",
  "or",
  "wei",
  "abs",
  "min",
  "max",
  "sum",
  "floor",
  "ceil",
  // Fixed-point units and the units of time.
  "wad",
  "ray",
  "rad",
  "seconds",
  "days",
]);

/** A plain number with its unit: the number is kept. So an operand with a
 *  capital in it ("LTV") is missed where no operator stands before it. */
const UNIT = /(?<![\w.^,])(\d[\d,]*(?:\.\d+)?) (?:[a-z0-9]*[A-Z]\w*|(?:second|minute|hour|day|year)s?\b)/g;

/** A constant said in words: no operand. */
const CONSTANT = /\b(?:second|minute|hour|day|week)s (?:per|a|in a) (?:year|day)\b| for the year\b/g;

/** How a figure is cut to the places it shows: no operand. */
const CUT = /, cut to \d+ decimals/g;

/** How the count row of a long sum is labelled (lib/shared/sum-receipt.ts): "events added". */
export const SUMMED = "added";
/** The label of its first date's row, which every such receipt lists. */
export const FIRST = "first";
/** The label of its last date's row, where it adds more than one. */
export const LAST = "last";
/** The label of the row in the dates' place, where all it adds stand at one block. */
export const WITHIN = "all in";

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

/** The words a formula names that no input label carries; every one
 *  where it lists no input. A sum over many events is traced by
 *  its count row in place of its terms, and is short of its dates without a
 *  first one or the one block all of them stand at. A row whose value is "—"
 *  names nothing: the page lacks that operand. */
export function untracedInputs(
  formula: string | undefined,
  rows: readonly { label: string; value?: string }[],
): string[] {
  if (!formula) return [];
  const leaves = rows.filter((r) => r.value !== "—");
  const summed = leaves.some((l) => l.label.endsWith(` ${SUMMED}`));
  const named = summed ? withoutSums(formula) : formula;
  return [
    ...(summed && !leaves.some((l) => l.label === FIRST || l.label === WITHIN) ? [FIRST] : []),
    ...(summed && rows.some((l) => l.label === LAST && l.value === "—") ? [LAST] : []),
    ...new Set(
      (
        named
          .replace(CUT, "")
          .replace(CONSTANT, "")
          .replace(UNIT, "$1")
          .match(/\b[A-Za-z_][A-Za-z0-9_]{2,}\b/g) ?? []
      ).filter((t) => {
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
