// Run by scripts/test/tip-receipts.test.mjs through tsx: the receipts the
// overview tips list under their words, built for each family's figure.
// Prints them as JSON.
const { branchMcr, branchMcrProvOf } = await import("@/lib/liquity/branch-mcr-provenance");
const { moonwellCollateralFactorProv } = await import("@/lib/moonwell/position-provenance");
const { compoundV2CollateralFactorProv } = await import("@/lib/compound-v2/position-provenance");
const { MOONWELL_ADDRESSES } = await import("@/lib/moonwell/asset-catalog");
const { COMPOUND_V2_ADDRESSES, COMPOUND_V2_MARKET_BY_KEY } = await import("@/lib/compound-v2/asset-catalog");
const { marketLltvProv } = await import("@/lib/lido-lend/provenance");
const { WETH_WSTETH_MARKET } = await import("@/lib/lido-lend/deployment");
const { EBISU_BRANCHES } = await import("@/lib/ebisu/asset-catalog");
const { ASYMMETRY_BRANCHES } = await import("@/lib/asymmetry/asset-catalog");
const { BASEDOLLAR_BRANCHES } = await import("@/lib/basedollar/asset-catalog");
const { LIQUITY_V2_BRANCHES } = await import("@/lib/liquity/asset-catalog");

const readBy = { block: 24_000_000, readAt: "2026-12-23T10:00:00Z", leg: "primary" };
const branches = (family, catalog) =>
  Object.fromEntries(
    Object.values(catalog).map((b) => [
      b.symbol,
      { mcr: branchMcr(family, b.symbol), prov: branchMcrProvOf(family, b.symbol) },
    ]),
  );

process.stdout.write(
  JSON.stringify({
    addresses: {
      moonwellComptroller: MOONWELL_ADDRESSES.COMPTROLLER,
      compoundComptroller: COMPOUND_V2_ADDRESSES.COMPTROLLER,
      cdai: COMPOUND_V2_MARKET_BY_KEY.dai?.ctoken,
    },
    moonwell: moonwellCollateralFactorProv("WETH"),
    moonwellStamped: moonwellCollateralFactorProv("WETH", undefined, readBy),
    compoundV2: compoundV2CollateralFactorProv("DAI", "dai"),
    lidoLend: marketLltvProv(WETH_WSTETH_MARKET),
    mcr: {
      "liquity-v2": branches("liquity-v2", LIQUITY_V2_BRANCHES),
      asymmetry: branches("asymmetry", ASYMMETRY_BRANCHES),
      basedollar: branches("basedollar", BASEDOLLAR_BRANCHES),
      ebisu: branches("ebisu", EBISU_BRANCHES),
    },
  }),
);
