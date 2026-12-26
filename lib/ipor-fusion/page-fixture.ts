import "server-only";

// The IPOR Fusion pages' fixture switch, a dev aid: `?fixture=sample`, on a
// Vercel preview and in local dev only (`railFixturesAllowed`), on
// /ethereum/ipor-fusion/vaults and /ethereum/ipor-fusion/vaults/<vault>. The
// roster is the census (./vault-catalog) with made-up share prices; a vault's
// page is its made-up entry in scripts/fixtures/ipor-fusion-vaults/. Any other
// name, or a vault the file lacks, is not found.
//
// SERVER-ONLY: it reads the file from disk.

import path from "node:path";
import { railFixturesAllowed } from "@/lib/shared/rail-map/fixture";
import { IPOR_FUSE_WHITELIST } from "./addresses";
import { decodeSubstrate, marketInfo } from "./markets";
import { iporFusionRoster, iporFusionRosterEntry } from "./vault-roster";
import type { IporFusionVaultDirectoryResponse } from "@/lib/sources/chain/ipor-fusion-vault-directory";
import type { IporFusionFuseRow, IporFusionVaultResponse } from "@/lib/sources/chain/ipor-fusion-vault";
import type { RawAmount } from "@/lib/sources/chain/morpho-base-vault";

/** The names `?fixture=` may take. */
export const IPOR_FUSION_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample"]);

/** Whether `name` asks for a fixture this deployment may read. */
export const iporFusionPageFixture = (name: string | null | undefined): boolean =>
  !!name && IPOR_FUSION_PAGE_FIXTURE_NAMES.has(name) && railFixturesAllowed(process.env);

interface SavedVault {
  totalAssets: string;
  totalSupply: string;
  sharePrice: string | null;
  supplyCap: string | null;
  performanceFeeBps: number | null;
  managementFeeBps: number | null;
  unrealizedManagementFee: string | null;
  inVault: string;
  rewards: string | null;
  markets: { id: string; balance: string | null; substrates: string[] | null }[];
  fuses: Omit<IporFusionFuseRow, "address">[] | null;
  /** Role ids, one holder each; null where the roles were not read. */
  roles: string[] | null;
}
interface Saved {
  blockNumber: number;
  names: Record<string, string>;
  morpho: NonNullable<IporFusionVaultResponse["markets"]>["morpho"];
  vaults: Record<string, SavedVault>;
}

async function saved(): Promise<Saved> {
  const { readFile } = await import("node:fs/promises");
  const file = path.join(process.cwd(), "scripts/fixtures/ipor-fusion-vaults/sample.json");
  return JSON.parse(await readFile(file, "utf8")) as Saved;
}

const amount = (raw: string | bigint, decimals: number): RawAmount => ({
  raw: raw.toString(),
  value: Number(raw) / Math.pow(10, decimals),
});
/** A made-up address: `kind` and `i` tell them apart. */
const madeUp = (kind: string, i: number) => `0x9630${kind}${i.toString(16).padStart(34, "0")}`;

/** The Ethereum roster: each vault's total assets as the census saved them, a made-up share price, and three vaults
 *  whose calls did not answer. */
export function iporFusionDirectoryFixture(): IporFusionVaultDirectoryResponse {
  const roster = iporFusionRoster(1);
  return {
    chainId: 1,
    blockNumber: roster.censusBlock,
    chainStale: false,
    factory: roster.factory,
    censusBlock: roster.censusBlock,
    censusBlockIso: roster.censusBlockIso,
    catalogSize: roster.vaults.length,
    readAt: roster.censusBlockIso,
    rows: roster.vaults.map((v, i) => {
      const unread = i % 60 === 7;
      const ad = v.asset.decimals;
      const price = 1 + (i % 50) / 1000;
      const assets = v.totalAssets == null ? null : amount(v.totalAssets, ad);
      return {
        address: v.address.toLowerCase(),
        index: v.index,
        version: v.version,
        createdBlock: v.createdBlock,
        name: unread ? null : v.name,
        censusName: v.name,
        censusSymbol: v.symbol,
        asset: { ...v.asset, address: v.asset.address.toLowerCase(), named: true },
        shareDecimals: v.shareDecimals,
        totalAssets: unread ? null : assets,
        totalSupply:
          unread || !assets
            ? null
            : amount(
                BigInt(Math.floor((assets.value / price) * 1e6)) * BigInt(10) ** BigInt(v.shareDecimals - 6),
                v.shareDecimals,
              ),
        sharePrice: unread ? null : amount(BigInt(Math.round(price * 1000)) * BigInt(10) ** BigInt(ad - 3), ad),
      };
    }),
  };
}

/** One vault's page read, or null where the file has none for `address`. */
export async function iporFusionVaultFixture(address: string): Promise<IporFusionVaultResponse | null> {
  const file = await saved();
  const s = file.vaults[address];
  const v = iporFusionRosterEntry(1, address);
  if (!s || !v) return null;
  const roster = iporFusionRoster(1);
  const ad = v.asset.decimals;
  const inAsset = (raw: string | null) => (raw == null ? null : amount(raw, ad));
  const inShares = (raw: string | null) => (raw == null ? null : amount(raw, v.shareDecimals));
  const fee = (bps: number | null, i: number) =>
    bps == null ? null : { bps, account: bps === 0 ? null : madeUp("fe", i) };
  return {
    chainId: 1,
    blockNumber: file.blockNumber,
    chainStale: false,
    vault: {
      address,
      name: v.name,
      symbol: v.symbol,
      censusName: v.name,
      censusSymbol: v.symbol,
      index: v.index,
      version: v.version,
      createdBlock: v.createdBlock,
      createdTx: v.createdTx,
      factory: roster.factory,
      censusBlock: roster.censusBlock,
      registered: v.isFusionVault,
      asset: { ...v.asset, address: v.asset.address.toLowerCase(), named: true },
      assetDiffersFromCensus: false,
      assetRead: true,
      shareDecimals: v.shareDecimals,
      totalAssets: inAsset(s.totalAssets),
      totalSupply: inShares(s.totalSupply),
      sharePrice: inAsset(s.sharePrice),
      supplyCap: inShares(s.supplyCap),
      performanceFee: fee(s.performanceFeeBps, 1),
      managementFee: fee(s.managementFeeBps, 2),
      unrealizedManagementFee: inAsset(s.unrealizedManagementFee),
      accessManager: madeUp("ac", 1),
      priceOracleMiddleware: madeUp("ac", 2),
    },
    whitelist: IPOR_FUSE_WHITELIST[1],
    fuses: s.fuses?.map((f, i) => ({ address: madeUp("f0", i + 1), ...f })) ?? null,
    roles: s.roles
      ? {
          read: true,
          holders: s.roles.map((roleId, i) => ({ roleId, account: madeUp("a0", i + 1) })),
          fromBlock: v.createdBlock,
          toBlock: file.blockNumber,
          grants: s.roles.length,
        }
      : { read: false, reason: "a role check did not answer" },
    markets: {
      rows: s.markets.map((m) => {
        const info = marketInfo(m.id);
        return {
          ...info,
          id: m.id,
          balance: inAsset(m.balance),
          substrates: m.substrates?.map((h) => decodeSubstrate(info.kind, h)) ?? null,
        };
      }),
      inVault: inAsset(s.inVault),
      rewards: s.rewards == null ? null : { manager: madeUp("ac", 3), balance: inAsset(s.rewards) },
      names: Object.fromEntries(Object.entries(file.names).map(([a, symbol]) => [a, { symbol, named: true }])),
      childAssets: {},
      registries: {},
      morpho: file.morpho,
    },
  };
}
