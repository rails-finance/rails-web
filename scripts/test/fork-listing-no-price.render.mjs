// Run by scripts/test/fork-listing-no-price.test.mjs through tsx: what each
// Liquity V2 fork's listing says of a collateral with no recent price.
import "./market-loaders.mjs";

const { EBISU_POSITIONS_TABLE } = await import("@/components/protocol/ebisu/positions-table");
const { ASYMMETRY_POSITIONS_TABLE } = await import("@/components/protocol/asymmetry/positions-table");
const { EBISU_BRANCHES } = await import("@/lib/ebisu/asset-catalog");
const { shutdownDay } = await import("@/lib/shared/liquity-family-shutdown");

const missing = (parts) => parts.sides[0].value.missing;
process.stdout.write(
  `${JSON.stringify({
    ebisu: missing(EBISU_POSITIONS_TABLE),
    asymmetry: missing(ASYMMETRY_POSITIONS_TABLE),
    days: Object.values(EBISU_BRANCHES).map((b) => b.shutdownRecord && shutdownDay(b.shutdownRecord.shutdown.at)),
  })}\n`,
  () => process.exit(0),
);
