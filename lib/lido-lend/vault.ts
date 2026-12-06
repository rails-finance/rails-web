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

/** What a depositor put into the vault and took out, from its timeline rows,
 *  in loan-token base units: deposits' assets in; withdrawals' assets out,
 *  and a fallback exit's settled part out at the debt it cancelled (paid in
 *  collateral at the oracle's price). */
export interface VaultLedger {
  putIn: bigint;
  takenOut: bigint;
  /** The part of `takenOut` a fallback exit paid in collateral. */
  takenAsCollateral: bigint;
  /** wstETH base units the fallback exits paid. */
  collateralPaid: bigint;
}

export function vaultLedger(
  rows: readonly { src: string; side: string; vassets: string; detail: Record<string, unknown> | null }[],
): VaultLedger {
  let putIn = ZERO;
  let takenOut = ZERO;
  let takenAsCollateral = ZERO;
  let collateralPaid = ZERO;
  for (const r of rows) {
    if (r.side !== "vault") continue;
    const a = big(r.vassets) ?? ZERO;
    if (r.src === "vault_deposit" && a > ZERO) putIn += a;
    else if (r.src === "vault_withdraw") takenOut += a < ZERO ? -a : a;
    else if (r.src === "fallback_exit") {
      const d = big(r.detail?.debtCanceled) ?? ZERO;
      takenOut += d;
      takenAsCollateral += d;
      collateralPaid += big(r.detail?.collateralSeized) ?? ZERO;
    }
  }
  return { putIn, takenOut, takenAsCollateral, collateralPaid };
}
