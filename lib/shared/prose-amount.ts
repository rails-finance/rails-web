// A raw 1e18 amount as an event's sentence states it: two places from one up,
// four significant digits below it. The sheet beside the sentence keeps every
// digit in its receipt.

const E18 = 1e18;

/** "1,240.75", "5,000", "0.1748". */
export function proseAmount(raw: bigint): string {
  const n = Math.abs(Number(raw)) / E18;
  if (n > 0 && n < 1) return n.toLocaleString("en-US", { maximumSignificantDigits: 4 });
  const places = Number.isInteger(n) ? 0 : 2;
  return n.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places });
}
