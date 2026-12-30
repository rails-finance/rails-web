// The receipts whose formula names an operand with no row (scripts/check-receipt-operands.mjs),
// by file: how many, and why they stay (ui-jobs 1320). A number only falls.
const MAP = "The map's receipts are left as they are.";
const BASE = "Base's explorers are paused.";
const ARBITRUM = "Arbitrum's explorers are paused.";

export const PENDING = {
  "components/shared/arbitrum-positions-listing.tsx": { n: 3, why: ARBITRUM },
  "lib/aave-v3/rail-map.ts": { n: 1, why: MAP },
  "lib/aave-v4/rail-map-third.ts": { n: 1, why: MAP },
  "lib/aerodrome/provenance.ts": { n: 3, why: BASE },
  "lib/balancer/provenance.ts": { n: 4, why: "No new work goes into Balancer but its closing notice." },
  "lib/fluid-base/provenance.ts": { n: 1, why: BASE },
  "lib/morpho/rail-map.ts": { n: 1, why: MAP },
  "lib/wallet/deposit-claim.ts": { n: 2, why: "The wallet page's receipts are written in a pass of their own." },
};
