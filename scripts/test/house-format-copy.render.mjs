// Prints the house rules and the verifiers' copies side by side, as JSON, for
// scripts/test/house-format-copy.test.mjs. Run through tsx: the originals are
// TypeScript importing without extensions.
import { formatCompact } from "../../lib/shared/format-compact";
import { formatDate } from "../../lib/date";
import { formatCompact as copyCompact, formatDate as copyDate } from "../verify/lib/house-format.mjs";

// Tiny, negative, zero, two-decimal, rollover at each unit, T and Q, past Q,
// and the Frankencoin specimen's collateral (174.266 → "174.27").
const FIGURES = [
  174.266, 150, 0, 0.4, 3, 932.594, 999.996, 1000, 999960, 2.1e6, 50000, 4.2e12, 3.45e16, 0.00512, 5e-7, -12.345,
  -0.003, 1234567.89, 999_999_999,
];
const SECONDS = [1806451200, 1735689600, 1757000000];

process.stdout.write(
  JSON.stringify({
    compact: FIGURES.map((v) => ({ v, house: formatCompact(v), copy: copyCompact(v) })),
    date: SECONDS.map((s) => ({ s, house: formatDate(s), copy: copyDate(s) })),
  }),
);
