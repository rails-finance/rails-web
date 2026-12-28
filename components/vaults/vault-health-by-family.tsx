// "How the vault is doing" (V7) on the vault's own page, from what the page
// read of the vault: its yield, its withdrawals and its losses. The page states
// the size and the steward elsewhere. Base's MetaMorpho holder page still draws
// the whole section, with that holder's part. SERVER-ONLY.

import { VaultHealthSection } from "@/components/vaults/vault-health-section";
import type { HealthInput, HealthKey } from "@/lib/vaults/health";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { shortAddress } from "@/lib/shared/vault-amount-text";
import type { AaveEthereumVaultResponse } from "@/lib/sources/chain/aave-ethereum-vault";
import { MORPHO_BLUE } from "@/lib/sources/chain/metamorpho-illiquid";
import type { MorphoBaseVaultResponse } from "@/lib/sources/chain/morpho-base-vault";
import type { YearnVaultResponse } from "@/lib/sources/chain/yearn-ethereum-vault";
import { illiquidSentence } from "@/lib/vaults/illiquid";
import { metaMorphoVaultHref } from "@/lib/vaults/routes";

/** The lines the vault's page has nowhere else. */
const VAULT_PAGE: readonly HealthKey[] = ["yield", "withdrawals", "losses"];

export function YearnVaultHealth({ data }: { data: YearnVaultResponse }) {
  const { vault } = data;
  const name = vault.name ?? vault.censusName;
  return (
    <VaultHealthSection
      only={VAULT_PAGE}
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

export function AaveVaultHealth({ data }: { data: AaveEthereumVaultResponse }) {
  const { vault } = data;
  const name = vault.name || shortAddress(vault.address);
  const u = vault.family === "umbrella-stake" ? data.umbrella : null;
  return (
    <VaultHealthSection
      only={VAULT_PAGE}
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

export function MetaMorphoVaultHealth({
  data,
  withheld,
  scaleNote,
  holder,
}: {
  data: MorphoBaseVaultResponse;
  withheld?: string;
  scaleNote?: string;
  /** Base's holder page: the whole section, with this holder's part. */
  holder?: { part: HealthInput["holder"] };
}) {
  const { vault } = data;
  const liquidity = data.liquidity;
  const name = vault.name || shortAddress(vault.address);
  const zero = /^0x0{40}$/i;
  return (
    <VaultHealthSection
      {...(holder ? {} : { only: VAULT_PAGE, className: "" })}
      chainId={data.chainId}
      family="metamorpho"
      vault={{ address: vault.address, name, assetSymbol: vault.asset.symbol, decimals: vault.asset.decimals }}
      totalAssetsRaw={data.totalAssets.raw}
      amountsWithheld={withheld}
      scaleNote={scaleNote}
      block={data.blockNumber}
      readBy={serverReadOf(data)}
      exit={
        liquidity
          ? {
              kind: "queue",
              block: liquidity.block,
              queueAssets: liquidity.queueAssets,
              withdrawable: liquidity.withdrawable,
            }
          : null
      }
      caught={liquidity?.illiquid ? illiquidSentence(liquidity.illiquid) : null}
      holder={holder?.part ?? null}
      // V1.0 keeps no lost-assets ledger; a V1.1 vault whose call failed is unread.
      lostAssets={
        data.lostAssets
          ? { raw: data.lostAssets.raw, block: data.blockNumber }
          : vault.factory === "v1.0"
            ? null
            : undefined
      }
      steward={
        vault.curator
          ? { role: "curator", address: vault.curator, block: data.blockNumber }
          : vault.owner && !zero.test(vault.owner)
            ? { role: "owner", address: vault.owner, block: data.blockNumber }
            : null
      }
      contracts={[
        {
          name,
          address: vault.address,
          reads: "totalAssets(), lostAssets(), curator(), owner(), withdrawQueue()",
        },
        { name: "Morpho Blue", address: MORPHO_BLUE, reads: "market(), position()" },
      ]}
      links={
        holder && [
          {
            title: "The vault's page",
            subtitle: name,
            href: metaMorphoVaultHref(data.chainId, vault.address),
            item: "vault-page",
            internal: true,
          },
        ]
      }
    />
  );
}
