// Run by scripts/test/bar-price-receipt.test.mjs through tsx.
const { barPriceProv } = await import("@/lib/aave-v4/position-provenance");
console.log(
  JSON.stringify([barPriceProv("WETH", "iaave-oracle", 23_000_000), barPriceProv("frxUSD", "chainlink", null)]),
);
