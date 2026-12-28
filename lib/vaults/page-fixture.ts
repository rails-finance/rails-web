// The vault pages' fixture switch, a dev aid: `?fixture=sample` on a made-up
// vault's address, on a Vercel preview and in local dev only
// (`railFixturesAllowed`), reads scripts/fixtures/vault-page/<family>.json: what
// the family's reader answered for the vault, and its daily series.
//
// SERVER-ONLY: it reads the file from disk.

import path from "node:path";
import { railFixturesAllowed } from "@/lib/shared/rail-map/fixture";
import type { YearnVaultResponse } from "@/lib/sources/chain/yearn-ethereum-vault";
import type { VaultHealthSeries } from "@/lib/vaults/health-read";
import { vaultAssetsSeriesKey, vaultSeriesKey } from "@/lib/vaults/yield-read";

type SavedDays = [day: number, block: number, raw: string][];

export interface YearnVaultPageFixture {
  data: YearnVaultResponse;
  series: VaultHealthSeries;
}

/** The made-up Yearn vault at `address`, or null: the page then reads live. */
export async function yearnVaultPageFixture(
  name: string | null | undefined,
  address: string,
): Promise<YearnVaultPageFixture | null> {
  if (name !== "sample" || !railFixturesAllowed(process.env)) return null;
  const { readFile } = await import("node:fs/promises");
  const file = path.join(process.cwd(), "scripts/fixtures/vault-page/yearn.json");
  const f = JSON.parse(await readFile(file, "utf8")) as {
    data: YearnVaultResponse;
    price: SavedDays;
    assets: SavedDays;
  };
  if (f.data.vault.address !== address) return null;
  const days = (saved: SavedDays) => saved.map(([day, block, raw]) => ({ day, block, raw }));
  return {
    data: f.data,
    series: {
      priceKey: vaultSeriesKey(1, address),
      assetsKey: vaultAssetsSeriesKey(1, address),
      price: days(f.price),
      assets: days(f.assets),
    },
  };
}
