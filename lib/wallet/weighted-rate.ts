// The Debt tile's rate over several borrowed legs: each leg's rate weighted by
// its dollars at the row's oracle price, as the Aave-family cards average it
// (lib/aave-v3/chain-truth-tower.ts, computeAaveV3CardCaptions). A leg with no
// price or no rate leaves the average unknown.
//
// Pure, with no imports, so scripts/test/wallet-rate-matches-page.test.mjs runs it.

export function weightedRate(
  legs: { address: string; amount: number }[],
  price: Record<string, number> | undefined,
  rateOf: (address: string) => number | undefined,
): number | undefined {
  let usd = 0;
  let weighted = 0;
  for (const l of legs) {
    if (l.amount <= 0) continue;
    const p = price?.[l.address.toLowerCase()];
    const r = rateOf(l.address.toLowerCase());
    if (p == null || r == null) return undefined;
    usd += l.amount * p;
    weighted += l.amount * p * r;
  }
  return usd > 0 ? weighted / usd : undefined;
}
