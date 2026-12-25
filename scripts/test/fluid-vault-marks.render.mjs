// Run by scripts/test/fluid-vault-marks.test.mjs through tsx: the marks a Fluid
// vault's page draws beside its sizes, on legs in ETH, WETH and both.
import { h, markup, n, stub } from "./market-loaders.mjs";

stub({ totalVaults: n(1), vaultType: n(10_000) });
const { loadFluidVaultFromChain } = await import("@/lib/sources/chain/fluid-vaults");
const { FluidVaultPage } = await import("@/lib/fluid/product");
const data = await loadFluidVaultFromChain(1);
const vault = {
  ...data.vault,
  supplySymbol: "ETH",
  borrowSymbol: null,
  supplyLegTokens: null,
  borrowLegTokens: ["WETH", "ETH"].map((symbol) => ({ symbol, amount: 2 })),
};
const html = markup(h(FluidVaultPage, { data: { ...data, vault }, vaultId: 1 }));
const marks = [...html.matchAll(/data-asset-unit="(\w+)".*?src="([^"]+)"/g)].map(([, symbol, src]) => [symbol, src]);
process.stdout.write(`${JSON.stringify(marks)}\n`, () => process.exit(0));
