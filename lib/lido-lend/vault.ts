// A Lido Lend vault depositor's shares in WETH. LidoLendERC4626 converts
// shares to assets as assets = shares × (totalAssets + 1) ÷ (totalSupply +
// 10^offset), rounded down, where totalAssets is the vault's core supply
// shares at the market's supply totals (rounded down) and the offset is 18
// less the loan token's decimals (lidofinance/lend-markets,
// LidoLendERC4626.sol). The server sends the four figures at the end of each
// vault row's transaction and, for the position, at its sealed block.
// Relative imports only, so the unit tests read it.

import { big } from "./view";
import { VAULT_SHARE_DECIMALS } from "./deployment";

const ZERO = BigInt(0);
const ONE = BigInt(1);
const VIRTUAL_SHARES = BigInt(1_000_000);

export interface VaultRate {
  /** The market's totalSupplyAssets and totalSupplyShares. */
  tsa: string | null | undefined;
  tss: string | null | undefined;
  /** The vault share token's totalSupply. */
  vaultSupply: string | null | undefined;
  /** The vault's supply shares in the core. */
  coreShares: string | null | undefined;
  loanDecimals: number;
}

/** The vault's assets: its core supply shares at the market's totals, rounded down. */
export function vaultTotalAssets(r: VaultRate): bigint | null {
  const tsa = big(r.tsa);
  const tss = big(r.tss);
  const core = big(r.coreShares);
  if (tsa == null || tss == null || core == null) return null;
  return (core * (tsa + ONE)) / (tss + VIRTUAL_SHARES);
}

/** `shares` vault shares in loan-token base units, or null where a figure is missing. */
export function vaultAssetsOf(shares: bigint, r: VaultRate): bigint | null {
  const total = vaultTotalAssets(r);
  const supply = big(r.vaultSupply);
  if (total == null || supply == null || shares < ZERO) return null;
  const offset = BigInt(10) ** BigInt(Math.max(0, VAULT_SHARE_DECIMALS - r.loanDecimals));
  return (shares * (total + ONE)) / (supply + offset);
}
