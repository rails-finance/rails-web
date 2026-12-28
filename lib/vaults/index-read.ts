// The cross-protocol vault index's read (rails-ops ui-jobs 39; decision 0028
// point 8): the union of the vault rosters that have a page, as one
// `VaultSummary[]`.
// ----------------------------------------------------------------------------
// A vault is what a protocol roster lists, and nothing else enters: Morpho's
// MetaMorpho rosters on Base and Ethereum, Aave's vault roster on Ethereum (savings GHO, the
// static aTokens, the Umbrella stake tokens), Yearn V3's roster on Ethereum,
// and Maple's two syrup pools, which keep their pools page and join here
// as rows (survey 2026-10-20 §7.6), and sBOLD, one row from its page's head
// read (lib/sources/chain/sbold-vault.ts; no census, no daily series; ui-jobs 765). Each roster is read by its loader at its
// block, the same read its page makes, and the index names each
// block. Holders is each roster's census, which every roster but Maple's has;
// Yield is the daily store's (decision 0047), which serves no Maple series.
//
// CACHED FOR FIVE MINUTES, and never older than an hour (ui-jobs 479; kept-hourly.ts). The index is the
// same read for every reader, so the whole of it goes through Next's data cache
// like each roster's loader, and each roster still names the block its figures
// were read at. A read with a part unanswered (`gaps`) stands for a minute and
// is then read again, with the last good read of a failed roster in its place
// (lib/vaults/index-held.ts).
//
// SERVER-ONLY: the loaders read ALCHEMY_URL, RAILS_API_URL and the bearer token.

import { cache } from "react";
import { unstable_cache } from "next/cache";
import { forReader, keptHourly } from "@/lib/api/kept-hourly";
import {
  loadMetaMorphoVaultDirectory,
  type MorphoBaseVaultDirectoryResponse,
} from "@/lib/sources/chain/morpho-base-vault-directory";
import {
  loadAaveEthereumVaultDirectory,
  type AaveEthereumVaultDirectoryResponse,
} from "@/lib/sources/chain/aave-ethereum-vault-directory";
import {
  loadYearnEthereumVaultDirectory,
  type YearnVaultDirectoryResponse,
} from "@/lib/sources/chain/yearn-ethereum-vault-directory";
import { resolveMaplePoolState, type MaplePoolState } from "@/lib/sources/chain/maple-pool-state";
import { loadSboldVault } from "@/lib/sources/chain/sbold-vault";
import { SBOLD_ASSET, SBOLD_CREATED_BLOCK } from "@/lib/liquity-v2/sbold";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { serverReadAt } from "@/lib/shared/server-head-read";
import { ARBITRUM_CHAIN_ID, BASE_CHAIN_ID, MAINNET_CHAIN_ID, isShownChain, type ChainId } from "@/lib/shared/chains";
import { MAPLE_POOLS } from "@/lib/maple/asset-catalog";
import { aaveVaultAttestation } from "@/lib/aave-vaults/vault-catalog";
import type { VaultCensusRow } from "@/lib/aave-vaults/vault-position";
import {
  aaveEthereumVaultSummaries,
  maplePoolSummary,
  morphoBaseVaultSummaries,
  sboldVaultPageSummary,
  yearnVaultSummaries,
  iporFusionVaultSummaries,
  withAssetScale,
  type VaultSummary,
} from "@/lib/vaults/summary";
import { loadAssetScales } from "@/lib/vaults/asset-scale";
import { loadVaultYields } from "@/lib/vaults/yield-read";
import type { VaultYield } from "@/lib/vaults/yield";
import { VAULT_INDEX_LISTED, vaultIndexKey, type VaultIndexRoster } from "@/lib/vaults/index-rosters";
import {
  loadIporFusionVaultDirectory,
  type IporFusionVaultDirectoryResponse,
} from "@/lib/sources/chain/ipor-fusion-vault-directory";
import type { IporFusionChainId } from "@/lib/ipor-fusion/vault-roster";
import type { VaultCensusFamily } from "@/lib/vaults/families";
import { rethrowAtBuild } from "@/lib/sources/api/route-gate";
import { sharedFill } from "@/lib/sources/chain/shared-fill";
import {
  INDEX_RETRY_SECONDS,
  INDEX_WINDOW_SECONDS,
  hasGaps,
  keptIndex,
  newIndexKeeper,
  type IndexKeeper,
  type VaultIndexGaps,
} from "@/lib/vaults/index-held";

export interface VaultIndexRead {
  vaults: VaultSummary[];
  /** Decision 0047's figure by `vaultIndexKey`. */
  yields: Record<string, VaultYield>;
  /** One entry per roster, in the index's order. */
  rosters: VaultIndexRoster[];
  /** What did not answer: the page says so above the rows (ui-jobs 461). */
  gaps: VaultIndexGaps;
  /** When the read finished, ISO-8601 UTC. */
  takenAt: string;
}

/** A roster whose loader threw: no rows, every figure unread. */
function unread<T>(what: string, stale: T): (error: unknown) => T {
  return (error) => {
    rethrowAtBuild(error);
    console.error(`${what} did not answer for the vault index:`, error);
    return stale;
  };
}

const staleAt = () => ({ blockNumber: 0, chainStale: true as const, readAt: new Date().toISOString(), rows: [] });

const CENSUS_TIMEOUT_MS = 5000;

/** One chain's census header: the rows' Holders. An unanswered census leaves
 *  the figure out. Read from rails-server direct, as the positions proxy reads
 *  it, because a cached read names no reader to sign for. `families` scopes
 *  the read: chain 1 holds Aave's three families, its default, MetaMorpho's
 *  `morpho` and Yearn's `yearn-v3`. */
async function loadCensus(chainId: number, families?: VaultCensusFamily): Promise<VaultCensusRow[] | null> {
  const base = process.env.RAILS_API_URL;
  if (!base) return null;
  try {
    const res = await fetch(
      `${base}/api/vaults/positions?chain=${chainId}&limit=1${families ? `&families=${families}` : ""}`,
      createAuthFetchOptions({ signal: AbortSignal.timeout(CENSUS_TIMEOUT_MS) }),
    );
    if (!res.ok) throw new Error(`rails-server answered ${res.status}`);
    return ((await res.json()) as { census?: VaultCensusRow[] }).census ?? [];
  } catch (error) {
    console.error(
      `The vault census did not answer for the vault index (chain ${chainId}${families ? `, ${families}` : ""}):`,
      error,
    );
    return null;
  }
}

/** Maple's pool read, cached for five minutes. The
 *  pools page reads the same function on a ten-minute ISR. It answers a failed
 *  read with an empty map, which is thrown here so the cache does not keep it. */
const loadMaplePools = unstable_cache(
  async (): Promise<{ states: MaplePoolState[]; readAt: string }> => {
    const map = await resolveMaplePoolState();
    if (map.size === 0) throw new Error("no pool's rate was read");
    return { states: [...map.values()], readAt: new Date().toISOString() };
  },
  ["vault-index-maple-pools"],
  { revalidate: 300 },
);

async function readVaultIndex(): Promise<VaultIndexRead> {
  // Base's Morpho roster, census, scales and yields are read only while Base is not in PAUSED_CHAINS (chains.ts).
  const baseOn = isShownChain(BASE_CHAIN_ID);
  const [
    morphoRead,
    morphoEthRead,
    aaveRead,
    yearnRead,
    maple,
    sbold,
    baseCensusRead,
    ethCensusRead,
    ethMorphoCensusRead,
    yearnCensusRead,
    iporReads,
  ] = await Promise.all([
    baseOn
      ? loadMetaMorphoVaultDirectory(BASE_CHAIN_ID).catch(
          unread<MorphoBaseVaultDirectoryResponse | null>("Morpho's vault directory (Base)", null),
        )
      : null,
    loadMetaMorphoVaultDirectory(MAINNET_CHAIN_ID).catch(
      unread<MorphoBaseVaultDirectoryResponse | null>("Morpho's vault directory (Ethereum)", null),
    ),
    loadAaveEthereumVaultDirectory().catch(
      unread<AaveEthereumVaultDirectoryResponse | null>("Aave's vault directory", null),
    ),
    loadYearnEthereumVaultDirectory().catch(
      unread<YearnVaultDirectoryResponse | null>("Yearn's vault directory", null),
    ),
    loadMaplePools().catch((error) => {
      rethrowAtBuild(error);
      console.error("Maple's pools did not answer for the vault index:", error);
      return { states: [] as MaplePoolState[], readAt: new Date().toISOString() };
    }),
    loadSboldVault(),
    baseOn ? loadCensus(BASE_CHAIN_ID) : ([] as VaultCensusRow[]),
    loadCensus(MAINNET_CHAIN_ID),
    loadCensus(MAINNET_CHAIN_ID, "morpho"),
    loadCensus(MAINNET_CHAIN_ID, "yearn-v3"),
    // IPOR Fusion's rosters on the chains where its page is launched; none
    // while it is unlaunched (VAULT_INDEX_LISTED).
    Promise.all(
      VAULT_INDEX_LISTED()
        .filter((r) => r.protocol === "ipor-fusion")
        .map((r) =>
          loadIporFusionVaultDirectory(r.chainId as IporFusionChainId).catch(
            unread<IporFusionVaultDirectoryResponse | null>(`IPOR Fusion's vault directory (chain ${r.chainId})`, null),
          ),
        ),
    ),
  ]);

  const baseCensus = baseCensusRead ?? [];
  const ethCensus = ethCensusRead ?? [];
  const ethMorphoCensus = ethMorphoCensusRead ?? [];
  const yearnCensus = yearnCensusRead ?? [];
  const morpho: MorphoBaseVaultDirectoryResponse = morphoRead ?? {
    ...staleAt(),
    chainId: BASE_CHAIN_ID,
    censusBlock: 0,
    catalogSize: 0,
  };
  const morphoEth: MorphoBaseVaultDirectoryResponse = morphoEthRead ?? {
    ...staleAt(),
    chainId: MAINNET_CHAIN_ID,
    censusBlock: 0,
    catalogSize: 0,
  };
  const aave: AaveEthereumVaultDirectoryResponse = aaveRead ?? {
    ...staleAt(),
    catalogSize: 0,
    stataCount: 0,
    stakeCount: 0,
  };
  const yearn: YearnVaultDirectoryResponse = yearnRead ?? {
    ...staleAt(),
    censusBlock: 0,
    censusBlockIso: "",
    catalogSize: 0,
  };
  const morphoVaults = baseOn ? morphoBaseVaultSummaries(morpho, baseCensus) : [];
  const morphoEthVaults = morphoBaseVaultSummaries(morphoEth, ethMorphoCensus);
  const aaveVaults = aaveEthereumVaultSummaries(
    aave,
    (address) => aaveVaultAttestation(address, aave.rows.find((r) => r.address === address)!.family).kind === "book",
    ethCensus,
  );
  const yearnVaults = yearnVaultSummaries(yearn, yearnCensus);
  const mapleBlock = maple.states[0]?.blockNumber ?? 0;
  const mapleStale = maple.states.length === 0;
  const mapleVaults = mapleStale
    ? []
    : MAPLE_POOLS.map((p) =>
        maplePoolSummary(
          p,
          maple.states.find((s) => s.pool === p.key),
          { block: mapleBlock, timestamp: maple.readAt },
        ),
      );

  const sboldReadAt = new Date().toISOString();
  const sboldVaults = sbold.chainStale
    ? []
    : [
        {
          ...sboldVaultPageSummary(sbold, SBOLD_ASSET, SBOLD_CREATED_BLOCK),
          readAt: { block: sbold.blockNumber, timestamp: sboldReadAt },
        },
      ];

  const iporVaults = iporReads.flatMap((d) => (d ? iporFusionVaultSummaries(d) : []));
  const iporOn = (chainId: number) => iporVaults.filter((v) => v.chainId === chainId);

  // The "decimals disagree" standing: one read per chain over the assets.
  // IPOR Fusion's rows join their chain's read; Arbitrum's is made only when
  // the index lists a roster there.
  const [baseScales, ethScales, arbScales] = await Promise.all([
    baseOn
      ? loadAssetScales(
          BASE_CHAIN_ID,
          [...morphoVaults, ...iporOn(BASE_CHAIN_ID)].map((v) => v.asset.address),
        )
      : ({} as Awaited<ReturnType<typeof loadAssetScales>>),
    loadAssetScales(
      MAINNET_CHAIN_ID,
      [...morphoEthVaults, ...aaveVaults, ...yearnVaults, ...mapleVaults, ...iporOn(MAINNET_CHAIN_ID)].map(
        (v) => v.asset.address,
      ),
    ),
    iporOn(ARBITRUM_CHAIN_ID).length > 0
      ? loadAssetScales(
          ARBITRUM_CHAIN_ID,
          iporOn(ARBITRUM_CHAIN_ID).map((v) => v.asset.address),
        )
      : Promise.resolve({} as Awaited<ReturnType<typeof loadAssetScales>>),
  ]);
  const scaled = (vs: VaultSummary[], scales: typeof baseScales) => vs.map((v) => withAssetScale(v, scales));

  const [baseYieldsRead, ethYieldsRead] = await Promise.all([
    baseOn
      ? loadVaultYields(
          BASE_CHAIN_ID,
          morphoVaults.map((v) => v.address),
        ).catch(unread<Record<string, VaultYield> | null>("The daily store (Base)", null))
      : ({} as Record<string, VaultYield>),
    loadVaultYields(
      MAINNET_CHAIN_ID,
      [...morphoEthVaults, ...aaveVaults, ...yearnVaults].map((v) => v.address),
    ).catch(unread<Record<string, VaultYield> | null>("The daily store (Ethereum)", null)),
  ]);
  const baseYields = baseYieldsRead ?? {};
  const ethYields = ethYieldsRead ?? {};
  const yields: Record<string, VaultYield> = {};
  for (const v of morphoVaults) if (baseYields[v.address]) yields[vaultIndexKey(v)] = baseYields[v.address];
  for (const v of [...morphoEthVaults, ...aaveVaults, ...yearnVaults])
    if (ethYields[v.address]) yields[vaultIndexKey(v)] = ethYields[v.address];
  // The store keeps no Maple series (decision 0047, "Out of scope"), so it is
  // not asked; the rows say so.
  for (const v of [...mapleVaults, ...sboldVaults, ...iporVaults]) yields[vaultIndexKey(v)] = { none: "no-series" };

  const ethCensusBlock = ethCensus.length > 0 ? Math.max(...ethCensus.map((c) => c.censusBlock)) : null;
  return {
    vaults: [
      ...scaled(morphoVaults, baseScales),
      ...scaled([...morphoEthVaults, ...aaveVaults, ...yearnVaults, ...mapleVaults], ethScales),
      ...sboldVaults,
      ...scaled(iporOn(BASE_CHAIN_ID), baseScales),
      ...scaled(iporOn(MAINNET_CHAIN_ID), ethScales),
      ...scaled(iporOn(ARBITRUM_CHAIN_ID), arbScales),
    ],
    yields,
    takenAt: new Date().toISOString(),
    // The rosters without an answer are named by withHeld (lib/vaults/index-held.ts).
    gaps: {
      rosters: [],
      held: [],
      holders: [baseCensusRead, ethCensusRead, ethMorphoCensusRead, yearnCensusRead].some((r) => r == null),
      yields: baseYieldsRead == null || ethYieldsRead == null,
    },
    rosters: [
      ...(baseOn
        ? [
            {
              protocol: "morpho" as const,
              chainId: BASE_CHAIN_ID as ChainId,
              blockNumber: morpho.blockNumber,
              readBy: serverReadAt(morpho.head, morpho.blockNumber || null),
              chainStale: morpho.chainStale,
              readAt: morpho.readAt,
              count: morphoVaults.length,
              catalog: { catalogSize: morpho.catalogSize, censusBlock: morpho.censusBlock },
            },
          ]
        : []),
      {
        protocol: "morpho",
        chainId: MAINNET_CHAIN_ID,
        blockNumber: morphoEth.blockNumber,
        readBy: serverReadAt(morphoEth.head, morphoEth.blockNumber || null),
        chainStale: morphoEth.chainStale,
        readAt: morphoEth.readAt,
        count: morphoEthVaults.length,
        catalog: { catalogSize: morphoEth.catalogSize, censusBlock: morphoEth.censusBlock },
      },
      {
        protocol: "aave",
        chainId: MAINNET_CHAIN_ID,
        blockNumber: aave.blockNumber,
        readBy: serverReadAt(aave.head, aave.blockNumber || null),
        chainStale: aave.chainStale,
        readAt: aave.readAt,
        count: aaveVaults.length,
        catalog: {
          catalogSize: aave.catalogSize,
          stataCount: aave.stataCount,
          stakeCount: aave.stakeCount,
          censusBlock: ethCensusBlock,
        },
      },
      {
        protocol: "yearn",
        chainId: MAINNET_CHAIN_ID,
        blockNumber: yearn.blockNumber,
        readBy: serverReadAt(yearn.head, yearn.blockNumber || null),
        chainStale: yearn.chainStale,
        readAt: yearn.readAt,
        count: yearnVaults.length,
        catalog: { catalogSize: yearn.catalogSize, censusBlock: yearn.censusBlock },
      },
      {
        protocol: "maple",
        chainId: MAINNET_CHAIN_ID,
        blockNumber: mapleBlock,
        readBy: serverReadAt(maple.states[0]?.head, mapleBlock || null),
        chainStale: mapleStale,
        readAt: maple.readAt,
        count: mapleVaults.length,
        catalog: { catalogSize: MAPLE_POOLS.length },
      },
      {
        protocol: "sbold",
        chainId: MAINNET_CHAIN_ID,
        blockNumber: sbold.blockNumber,
        readBy: serverReadAt(sbold.head, sbold.blockNumber || null),
        chainStale: sbold.chainStale,
        readAt: sboldReadAt,
        count: sboldVaults.length,
        catalog: { catalogSize: 1 },
      },
      ...iporReads.flatMap((d) =>
        d
          ? [
              {
                protocol: "ipor-fusion" as const,
                chainId: d.chainId as ChainId,
                blockNumber: d.blockNumber,
                readBy: serverReadAt(d.head, d.blockNumber || null),
                chainStale: d.chainStale,
                readAt: d.readAt,
                count: d.rows.length,
                catalog: { catalogSize: d.catalogSize, censusBlock: d.censusBlock },
              },
            ]
          : [],
      ),
    ],
  };
}

/** One keeper for the process, on globalThis so every bundle that loads this
 *  module shares it (as lib/sources/chain/shared-fill.ts does). */
const keeper = ((globalThis as { [k: symbol]: unknown })[Symbol.for("rails.vaults.indexKeeper")] ??=
  newIndexKeeper()) as IndexKeeper;

const kept = keptIndex(keeper, () => sharedFill("vault-index", readVaultIndex));

// The key's version moves when the index's shape changes: the data cache outlives a deploy.
const cachedVaultIndex = keptHourly("vault-index", () => kept.refresh(), {
  version: "2",
  revalidate: INDEX_WINDOW_SECONDS,
});

/** Read under a partial index: a static page takes the shortest window of the
 *  cached reads it makes, so it is rendered again when the index is retried. */
const retrySoon = unstable_cache(async () => null, ["vault-index-retry"], { revalidate: INDEX_RETRY_SECONDS });

/** The index, cached for five minutes, or for one while part of it is
 *  unanswered. Read once per render: the data cache does not share a miss
 *  between two callers, and /start's coin step asks twice at once (its coin
 *  chips and its asset door; ui-jobs 966). */
export const loadVaultIndex = cache(async (): Promise<VaultIndexRead> => {
  const index = await kept.load(cachedVaultIndex);
  if (hasGaps(index)) await retrySoon();
  return index;
});

/** The index for a page a reader waits on: past 15 s, each roster's last good
 *  read, or its gap. */
export const vaultIndexForReader = cache(
  (): Promise<VaultIndexRead> => forReader(loadVaultIndex(), () => kept.unanswered()),
);
