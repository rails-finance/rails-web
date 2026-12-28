// "How the vault is doing" (V7) on a vault's page, from what the page read of
// the vault: its yield, its withdrawals and its losses. The page states the
// size and the steward elsewhere. A family has it here once its holder page is
// on the shared position page; until then its holder page draws the whole
// section. SERVER-ONLY.

import { VaultHealthSection } from "@/components/vaults/vault-health-section";
import type { HealthKey } from "@/lib/vaults/health";
import type { VaultHealthSeries } from "@/lib/vaults/health-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { shortAddress } from "@/lib/shared/vault-amount-text";
import type { AaveEthereumVaultResponse } from "@/lib/sources/chain/aave-ethereum-vault";
import type { YearnVaultResponse } from "@/lib/sources/chain/yearn-ethereum-vault";

/** The lines the vault's page has nowhere else. */
const VAULT_PAGE: readonly HealthKey[] = ["yield", "withdrawals", "losses"];

export function YearnVaultHealth({ data, series }: { data: YearnVaultResponse; series?: VaultHealthSeries }) {
  const { vault } = data;
  const name = vault.name ?? vault.censusName;
  return (
    <VaultHealthSection
      only={VAULT_PAGE}
      series={series}
      className=""
      chainId={MAINNET_CHAIN_ID}
      family="yearn-v3"
      vault={{ address: vault.address, name, assetSymbol: vault.asset.symbol, decimals: vault.asset.decimals }}
      totalAssetsRaw={vault.totalAssets?.raw ?? null}
      block={data.blockNumber}
      readBy={serverReadOf(data)}
      exit={
        vault.totalIdle && vault.totalAssets
          ? { kind: "idle", block: data.blockNumber, idle: vault.totalIdle.raw, total: vault.totalAssets.raw }
          : null
      }
      shutdown={vault.shutdown === true}
      steward={null}
      contracts={[{ name, address: vault.address, reads: "totalAssets(), totalIdle()" }]}
    />
  );
}

export function AaveVaultHealth({ data, series }: { data: AaveEthereumVaultResponse; series?: VaultHealthSeries }) {
  const { vault } = data;
  const name = vault.name || shortAddress(vault.address);
  const u = vault.family === "umbrella-stake" ? data.umbrella : null;
  return (
    <VaultHealthSection
      only={VAULT_PAGE}
      series={series}
      className=""
      chainId={MAINNET_CHAIN_ID}
      family={vault.family}
      vault={{ address: vault.address, name, assetSymbol: vault.asset.symbol, decimals: vault.asset.decimals }}
      totalAssetsRaw={data.totalAssets?.raw ?? null}
      block={data.blockNumber}
      readBy={serverReadOf(data)}
      exit={
        u && u.cooldownSeconds != null && u.unstakeWindowSeconds != null
          ? {
              kind: "cooldown",
              block: data.blockNumber,
              cooldownSeconds: u.cooldownSeconds,
              windowSeconds: u.unstakeWindowSeconds,
            }
          : null
      }
      paused={data.sgho?.paused === true}
      steward={null}
      contracts={[
        {
          name,
          address: vault.address,
          reads: u ? "totalAssets(), getCooldown(), getUnstakeWindow()" : "totalAssets()",
        },
      ]}
    />
  );
}
