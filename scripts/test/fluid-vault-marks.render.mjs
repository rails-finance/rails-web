// Run by scripts/test/fluid-vault-marks.test.mjs through tsx: the marks a Fluid
// vault's page draws beside its sizes, and the vault list its rows' pairs, on legs
// in ETH and WETH.
import { h, markup, n, stub } from "./market-loaders.mjs";

stub({ totalVaults: n(1), vaultType: n(10_000) });
const { loadFluidVaultFromChain, loadFluidVaultsFromChain } = await import("@/lib/sources/chain/fluid-vaults");
const { FluidRosterPage, FluidVaultPage } = await import("@/lib/fluid/product");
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

const list = await loadFluidVaultsFromChain();
const pair = { ...vault, borrowSymbol: "WETH", borrowLegTokens: null };
const rows = markup(h(FluidRosterPage, { data: { ...list, vaults: [pair] }, open: null }));
const row = rows.slice(rows.indexOf('data-fluid-vault="'));
const srcs = [...row.matchAll(/src="([^"]+)"/g)].map(([, src]) => src.split("?")[0]);
process.stdout.write(`${JSON.stringify({ marks, pairs: srcs.slice(0, 2) })}\n`, () => process.exit(0));
