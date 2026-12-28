// The vault pages' fixture switch, a dev aid: `?fixture=sample` on a made-up
// vault's address, on a Vercel preview and in local dev only
// (`railFixturesAllowed`), reads scripts/fixtures/vault-page/<family>.json: what
// the family's reader answered for the vault, and its daily series.
//
// SERVER-ONLY: it reads the file from disk.

import path from "node:path";
import { railFixturesAllowed } from "@/lib/shared/rail-map/fixture";
import type { AaveEthereumVaultResponse } from "@/lib/sources/chain/aave-ethereum-vault";
import type { MorphoBaseVaultResponse } from "@/lib/sources/chain/morpho-base-vault";
import type { YearnVaultResponse } from "@/lib/sources/chain/yearn-ethereum-vault";
import type { VaultConfig } from "@/lib/vaults/config-read";
import type { VaultHealthSeries } from "@/lib/vaults/health-read";
import { vaultAssetsSeriesKey, vaultSeriesKey } from "@/lib/vaults/yield-read";

type SavedDays = [day: number, block: number, raw: string][];

export interface YearnVaultPageFixture {
  data: YearnVaultResponse;
  series: VaultHealthSeries;
}

/** A made-up vault's file, where `?fixture=` asks for one and it is the vault at
 *  `address`; null otherwise, and the page then reads live. */
async function vaultPageFixture<F extends { data: { vault: { address: string } } }>(
  family: "yearn" | "aave" | "morpho",
  name: string | null | undefined,
  address: string,
): Promise<{ file: F; series: VaultHealthSeries } | null> {
  if (name !== "sample" || !railFixturesAllowed(process.env)) return null;
  const { readFile } = await import("node:fs/promises");
  const at = path.join(process.cwd(), `scripts/fixtures/vault-page/${family}.json`);
  const file = JSON.parse(await readFile(at, "utf8")) as F & { price: SavedDays; assets: SavedDays };
  if (file.data.vault.address !== address) return null;
  const days = (saved: SavedDays) => saved.map(([day, block, raw]) => ({ day, block, raw }));
  return {
    file,
    series: {
      priceKey: vaultSeriesKey(1, address),
      assetsKey: vaultAssetsSeriesKey(1, address),
      price: days(file.price),
      assets: days(file.assets),
    },
  };
}

/** The made-up Yearn vault at `address`, or null. */
export async function yearnVaultPageFixture(
  name: string | null | undefined,
  address: string,
): Promise<YearnVaultPageFixture | null> {
  const f = await vaultPageFixture<{ data: YearnVaultResponse }>("yearn", name, address);
  return f && { data: f.file.data, series: f.series };
}

/** The made-up Aave vault at `address`, or null. */
export async function aaveVaultPageFixture(
  name: string | null | undefined,
  address: string,
): Promise<{ data: AaveEthereumVaultResponse; series: VaultHealthSeries } | null> {
  const f = await vaultPageFixture<{ data: AaveEthereumVaultResponse }>("aave", name, address);
  return f && { data: f.file.data, series: f.series };
}

/** The made-up MetaMorpho vault at `address`, on Ethereum, or null. */
export async function morphoVaultPageFixture(
  name: string | null | undefined,
  address: string,
): Promise<{ data: MorphoBaseVaultResponse; config: VaultConfig; series: VaultHealthSeries } | null> {
  const f = await vaultPageFixture<{ data: MorphoBaseVaultResponse; config: VaultConfig }>("morpho", name, address);
  return f && { data: f.file.data, config: f.file.config, series: f.series };
}
