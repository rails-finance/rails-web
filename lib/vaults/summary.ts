// One vault, in the shape every family's roster states it (rails-ops ui-jobs
// 407, step 1; survey 2026-10-20 §6 "Naming, anatomy, code").
// ----------------------------------------------------------------------------
// The three directory loaders (Morpho Base, Aave Ethereum, Yearn Ethereum) and
// Maple's pool reader each read their family's own row; the functions below
// turn each into a `VaultSummary`, the shape the vault row (V1) and the cross-protocol index
// (ui-jobs 39) draw. Each field is the reading its loader already made: no
// new chain read, and a figure the family's directory does not read is null
// here rather than guessed (Yearn's directory reads no `totalSupply()`, so its
// summary carries none).
//
// Type-only imports of the loaders: a client component may read this module.

import type { MorphoBaseVaultResponse, RawAmount } from "@/lib/sources/chain/morpho-base-vault";
import type { AaveEthereumVaultResponse } from "@/lib/sources/chain/aave-ethereum-vault";
import type { YearnVaultResponse } from "@/lib/sources/chain/yearn-ethereum-vault";
import type { SboldVaultResponse } from "@/lib/sources/chain/sbold-vault";
import type {
  MorphoBaseVaultDirectoryResponse,
  MorphoBaseVaultDirectoryRow,
} from "@/lib/sources/chain/morpho-base-vault-directory";
import type {
  AaveEthereumVaultDirectoryResponse,
  AaveEthereumVaultRow,
} from "@/lib/sources/chain/aave-ethereum-vault-directory";
import type {
  YearnVaultDirectoryResponse,
  YearnVaultDirectoryRow,
} from "@/lib/sources/chain/yearn-ethereum-vault-directory";
import type { MaplePoolState } from "@/lib/sources/chain/maple-pool-state";
import type {
  IporFusionVaultDirectoryResponse,
  IporFusionVaultDirectoryRow,
} from "@/lib/sources/chain/ipor-fusion-vault-directory";
import type { IporFusionVaultResponse } from "@/lib/sources/chain/ipor-fusion-vault";
import type { MaplePool } from "@/lib/maple/asset-catalog";
import type { VaultCensusRow } from "@/lib/aave-vaults/vault-position";
import { releaseLabel, type VaultFamily } from "@/lib/vaults/families";
import type { VaultIlliquid, VaultLiquidity } from "@/lib/vaults/illiquid";
import { hasLostAssets } from "@/lib/vaults/lost-assets";
import type { AssetScale } from "@/lib/vaults/asset-scale-words";
import type { VaultYield } from "@/lib/vaults/yield";
import { tooSmallToMeasure } from "@/lib/vaults/yield";

/** What the chain or the venue states about a vault's standing, as a pill
 *  reads it. `endorsed`: Yearn's Registry endorses it. `shut-down`: the vault
 *  answers `isShutdown()` true. `paused`: the vault's `paused()` answers true.
 *  `address-book`: Aave publishes the address in its own address book.
 *  `illiquid`: Rails's test over the chain's reads of a MetaMorpho vault's
 *  markets (lib/vaults/illiquid.ts, ui-jobs 540). `lost-assets`: a MetaMorpho
 *  V1.1 vault's `lostAssets()` is 1% or more of its total (lib/vaults/lost-assets.ts,
 *  ui-jobs 543). `decimals-disagree`: the asset's stated decimals disagree with
 *  the scale its conversion works at (lib/vaults/asset-scale.ts). */
export type VaultStanding =
  | "endorsed"
  | "shut-down"
  | "paused"
  | "address-book"
  | "illiquid"
  | "lost-assets"
  | "decimals-disagree";

/** Who runs the vault, by the role the contract names: a MetaMorpho
 *  `curator()` (or its `owner()` where no curator is named), an Umbrella
 *  stake token's `owner()`, a Yearn V3 vault's `role_manager()`. An address:
 *  names wait on attestation (decision 0017 point 5). */
export interface VaultSteward {
  role: "curator" | "owner" | "roleManager" | "poolDelegate";
  address: string;
}

export interface VaultSummary {
  chainId: number;
  /** Lowercased: the vault's identity and its page's route. */
  address: string;
  family: VaultFamily;
  /** The factory's version ("v1.1") or the vault's `apiVersion()` ("3.0.4");
   *  null for a family with one release. */
  release: string | null;
  /** The family and release as a pill reads them ("MetaMorpho V1.1"). */
  releaseLabel: string;
  /** `name()` at the read block; null where it did not answer. */
  name: string | null;
  /** The name the catalogue recorded at its own block, where there is one: the
   *  row shows it, labelled, when `name` is null. */
  catalogName: string | null;
  /** The share token's ticker: read at the block (Aave) or the catalogue's
   *  snapshot (Yearn); null where neither is held (Morpho's directory). */
  symbol: string | null;
  /** The ERC-4626 underlying. `named` is false where `symbol()` did not decode. */
  asset: { address: string; symbol: string; decimals: number; named: boolean };
  /** The share token's decimals; null where it is not known. */
  shareDecimals: number | null;
  /** `totalAssets()` at the read block, in the asset. Null = not read. */
  totalAssets: RawAmount | null;
  /** `totalSupply()` at the read block, in shares. Null = not read. */
  totalSupply: RawAmount | null;
  /** One whole share in the asset, `convertToAssets(10 ** shareDecimals)`. */
  sharePrice: RawAmount | null;
  /** A MetaMorpho V1.1 vault's `lostAssets()` at the read block, in the asset.
   *  Null where the vault reverted (V1.0), the call failed, or the family has
   *  no such ledger. */
  lostAssets: RawAmount | null;
  /** Null where the directory reads no steward, or the role is unread. A
   *  steward of the zero address is a reading (ownership renounced). */
  steward: VaultSteward | null;
  /** What the chain or the venue states; empty where it states nothing. */
  standing: VaultStanding[];
  /** The markets that make a MetaMorpho vault illiquid, at the read block;
   *  absent where the vault is not caught or was not tested. */
  illiquid?: VaultIlliquid;
  /** What can leave a MetaMorpho vault at the read block: the withdraw
   *  queue's sum and the part of it its markets hold free (ui-jobs 553);
   *  absent where it was not read. */
  withdrawable?: Pick<VaultLiquidity, "block" | "queueAssets" | "withdrawable">;
  /** Where the asset's decimals disagree with its conversion: the standing
   *  `decimals-disagree` and its reading. */
  assetScale?: AssetScale;
  /** Where the vault's asset is itself a vault whose share price the daily
   *  store keeps (an Umbrella stake on a static aToken): that series' Yield
   *  measure, for the Yield subline (decision 0047 as amended, ui-jobs 664). */
  assetYield?: VaultYield;
  /** The block the vault was created in, where the catalogue holds it. */
  createdBlock: number | null;
  /** The position census for this vault: every address it counted, live and
   *  closed (a floor), and how many held shares at its block; `loadedAt` is when
   *  its row was written. Null where the
   *  read names no census (Maple) or the census did not answer. */
  census: { holders: number; live: number; sumMatches: boolean; atBlock: number; loadedAt?: string } | null;
  /** The block every figure above was read at, and when that read was taken. */
  readAt: { block: number; timestamp: string };
}

const readAt = (d: { blockNumber: number; readAt: string }) => ({ block: d.blockNumber, timestamp: d.readAt });

/** The "lost assets" standing's test, the dust floor applied. */
const lostOf = (total: RawAmount | null, lost: RawAmount | null) =>
  hasLostAssets(total?.raw, lost?.raw, tooSmallToMeasure);

/** A MetaMorpho read's liquidity as the summary carries it. */
const liquidityOf = (l: VaultLiquidity | undefined): Pick<VaultSummary, "illiquid" | "withdrawable"> =>
  l == null
    ? {}
    : {
        ...(l.illiquid ? { illiquid: l.illiquid } : {}),
        withdrawable: { block: l.block, queueAssets: l.queueAssets, withdrawable: l.withdrawable },
      };

/** Census rows by lowercased vault address. */
export function censusByVault(rows: readonly VaultCensusRow[]): Map<string, VaultCensusRow> {
  const by = new Map<string, VaultCensusRow>();
  for (const c of rows) by.set(c.vault.toLowerCase(), c);
  return by;
}

function censusOf(c: VaultCensusRow | undefined): VaultSummary["census"] {
  return c == null
    ? null
    : {
        holders: c.participants,
        live: c.liveCount,
        sumMatches: c.sumMatches,
        atBlock: c.censusBlock,
        loadedAt: c.loadedAt,
      };
}

/** A MetaMorpho vault, on the directory's chain. The steward is `curator()`,
 *  else `owner()`. */
export function morphoBaseVaultSummary(
  r: MorphoBaseVaultDirectoryRow,
  d: MorphoBaseVaultDirectoryResponse,
  census?: VaultCensusRow,
): VaultSummary {
  return {
    chainId: d.chainId,
    address: r.address,
    family: "metamorpho",
    release: r.factory,
    releaseLabel: releaseLabel("metamorpho", r.factory),
    name: r.name,
    catalogName: r.censusName,
    symbol: null,
    asset: r.asset,
    // Every MetaMorpho share answers 18 to `decimals()` for the assets this
    // catalogue holds (the loader's header).
    shareDecimals: 18,
    totalAssets: r.totalAssets,
    totalSupply: r.totalSupply,
    sharePrice: r.sharePrice,
    lostAssets: r.lostAssets,
    steward: r.curator ? { role: "curator", address: r.curator } : r.owner ? { role: "owner", address: r.owner } : null,
    standing: [
      ...(r.liquidity?.illiquid ? (["illiquid"] as const) : []),
      ...(lostOf(r.totalAssets, r.lostAssets) ? (["lost-assets"] as const) : []),
    ],
    ...liquidityOf(r.liquidity),
    createdBlock: r.createdBlock,
    census: censusOf(census),
    readAt: readAt(d),
  };
}

export const morphoBaseVaultSummaries = (
  d: MorphoBaseVaultDirectoryResponse,
  census: readonly VaultCensusRow[] = [],
): VaultSummary[] => {
  const by = censusByVault(census);
  return d.rows.map((r) => morphoBaseVaultSummary(r, d, by.get(r.address)));
};

/** An Aave vault on Ethereum. `bookAddress` says whether Aave's address book
 *  publishes this address (lib/aave-vaults/vault-catalog.ts
 *  `aaveVaultAttestation`); the directory reads no steward. */
export function aaveEthereumVaultSummary(
  r: AaveEthereumVaultRow,
  d: AaveEthereumVaultDirectoryResponse,
  inBook: boolean,
  census?: VaultCensusRow,
): VaultSummary {
  return {
    chainId: 1,
    address: r.address,
    family: r.family,
    release: null,
    releaseLabel: releaseLabel(r.family, null),
    name: r.name,
    catalogName: null,
    symbol: r.symbol,
    asset: r.asset,
    shareDecimals: r.shareDecimals,
    totalAssets: r.totalAssets,
    totalSupply: r.totalSupply,
    sharePrice: r.sharePrice,
    lostAssets: null,
    steward: null,
    standing: inBook ? ["address-book"] : [],
    createdBlock: null,
    census: censusOf(census),
    readAt: readAt(d),
  };
}

export const aaveEthereumVaultSummaries = (
  d: AaveEthereumVaultDirectoryResponse,
  inBook: (address: string) => boolean,
  census: readonly VaultCensusRow[] = [],
): VaultSummary[] => {
  const by = censusByVault(census);
  return d.rows.map((r) => aaveEthereumVaultSummary(r, d, inBook(r.address), by.get(r.address)));
};

/** A Yearn V3 vault on Ethereum. Its share has the asset's decimals (Yearn V3's
 *  `decimals()` returns the asset's); the directory reads no `totalSupply()`
 *  and no role manager. */
export function yearnVaultSummary(
  r: YearnVaultDirectoryRow,
  d: YearnVaultDirectoryResponse,
  census?: VaultCensusRow,
): VaultSummary {
  const standing: VaultStanding[] = [];
  if (r.endorsed === true) standing.push("endorsed");
  if (r.shutdown === true) standing.push("shut-down");
  return {
    chainId: 1,
    address: r.address,
    family: "yearn-v3",
    release: r.apiVersion,
    releaseLabel: releaseLabel("yearn-v3", r.apiVersion),
    name: r.name,
    catalogName: r.censusName,
    symbol: r.censusSymbol,
    asset: r.asset,
    shareDecimals: r.asset.decimals,
    totalAssets: r.totalAssets,
    totalSupply: null,
    sharePrice: r.sharePrice,
    lostAssets: null,
    steward: null,
    standing,
    createdBlock: r.createdBlock,
    census: censusOf(census),
    readAt: readAt(d),
  };
}

export const yearnVaultSummaries = (
  d: YearnVaultDirectoryResponse,
  census: readonly VaultCensusRow[] = [],
): VaultSummary[] => {
  const by = censusByVault(census);
  return d.rows.map((r) => yearnVaultSummary(r, d, by.get(r.address)));
};

/** A Maple syrup pool on Ethereum (ERC-4626), from the pools page's read
 *  (lib/sources/chain/maple-pool-state.ts): `totalAssets()`, `totalSupply()`
 *  and `convertToAssets(1e6)` at one block. `state` is absent where the read
 *  did not answer for this pool; its figures are then null. The pool's name is
 *  the share symbol the catalogue holds; there is no census. Its steward is
 *  the pool delegate. */
export function maplePoolSummary(
  p: MaplePool,
  state: MaplePoolState | undefined,
  read: { block: number; timestamp: string },
): VaultSummary {
  const amount = (raw: string | null, value: number | null) => (raw != null && value != null ? { raw, value } : null);
  return {
    chainId: 1,
    address: p.pool,
    family: "maple-pool",
    release: null,
    releaseLabel: releaseLabel("maple-pool", null),
    name: p.symbol,
    catalogName: null,
    symbol: p.symbol,
    asset: { address: p.asset, symbol: p.assetSymbol, decimals: p.decimals, named: true },
    shareDecimals: p.decimals,
    totalAssets: state ? amount(state.raw.totalAssets, state.totalAssets) : null,
    totalSupply: state ? amount(state.raw.totalSupply, state.totalSupply) : null,
    sharePrice: state ? amount(state.raw.navRate, state.navRate) : null,
    lostAssets: null,
    steward: state?.poolDelegate ? { role: "poolDelegate", address: state.poolDelegate } : null,
    standing: [],
    createdBlock: p.deployBlock,
    census: null,
    readAt: read,
  };
}

/** The name a row prints: the live `name()`, else the catalogue's snapshot,
 *  else the share symbol, else null (the row then prints the address). */
const trimmed = (s: string | null) => s?.trim() || null;

/** The name a surface shows and sorts by, trimmed (ui-jobs 664). */
export const vaultDisplayName = (v: VaultSummary): string | null =>
  // sBOLD shows by its symbol() "sBOLD"; its name() "sBold" stays a fact in receipts (ui-jobs 765).
  v.family === "sbold"
    ? (trimmed(v.symbol) ?? trimmed(v.catalogName) ?? trimmed(v.name))
    : (trimmed(v.name) ?? trimmed(v.catalogName) ?? trimmed(v.symbol));

// ── The vault pages' reads (V2) ─────────────────────────────────────────────
// Each vault page reads its vault at one block with its own loader; these turn
// that read into the same shape, so the card and the row draw one summary.

/** A MetaMorpho vault's page read. */
export function morphoBaseVaultPageSummary(d: MorphoBaseVaultResponse, census: VaultCensusRow | null): VaultSummary {
  const v = d.vault;
  return {
    chainId: d.chainId,
    address: v.address.toLowerCase(),
    family: "metamorpho",
    release: v.factory,
    releaseLabel: releaseLabel("metamorpho", v.factory),
    name: v.name || null,
    catalogName: null,
    symbol: v.symbol || null,
    asset: v.asset,
    shareDecimals: v.decimals,
    totalAssets: d.totalAssets,
    totalSupply: d.totalSupply,
    sharePrice: d.sharePrice,
    lostAssets: d.lostAssets,
    steward: v.curator ? { role: "curator", address: v.curator } : { role: "owner", address: v.owner },
    standing: [
      ...(d.liquidity?.illiquid ? (["illiquid"] as const) : []),
      ...(lostOf(d.totalAssets, d.lostAssets) ? (["lost-assets"] as const) : []),
    ],
    ...liquidityOf(d.liquidity),
    createdBlock: v.createdBlock,
    census: censusOf(census ?? undefined),
    readAt: { block: d.blockNumber, timestamp: "" },
  };
}

/** An Aave vault's page read. sGHO's `paused()` is a standing. */
export function aaveEthereumVaultPageSummary(
  d: AaveEthereumVaultResponse,
  inBook: boolean,
  census: VaultCensusRow | null,
): VaultSummary {
  const v = d.vault;
  const standing: VaultStanding[] = [];
  if (d.sgho?.paused === true) standing.push("paused");
  if (inBook) standing.push("address-book");
  return {
    chainId: 1,
    address: v.address.toLowerCase(),
    family: v.family,
    release: null,
    releaseLabel: releaseLabel(v.family, null),
    name: v.name,
    catalogName: null,
    symbol: v.symbol,
    asset: v.asset,
    shareDecimals: v.shareDecimals,
    totalAssets: d.totalAssets,
    totalSupply: d.totalSupply,
    sharePrice: d.sharePrice,
    lostAssets: null,
    steward: d.umbrella?.owner ? { role: "owner", address: d.umbrella.owner } : null,
    standing,
    createdBlock: null,
    census: censusOf(census ?? undefined),
    readAt: { block: d.blockNumber, timestamp: "" },
  };
}

/** A Yearn V3 vault's page read. */
export function yearnVaultPageSummary(d: YearnVaultResponse, census: VaultCensusRow | null): VaultSummary {
  const v = d.vault;
  const standing: VaultStanding[] = [];
  if (v.endorsed === true) standing.push("endorsed");
  if (v.shutdown === true) standing.push("shut-down");
  return {
    chainId: 1,
    address: v.address.toLowerCase(),
    family: "yearn-v3",
    release: v.apiVersion,
    releaseLabel: releaseLabel("yearn-v3", v.apiVersion),
    name: v.name,
    catalogName: v.censusName,
    symbol: v.symbol,
    asset: v.asset,
    shareDecimals: v.shareDecimals,
    totalAssets: v.totalAssets,
    totalSupply: v.totalSupply,
    sharePrice: v.sharePrice,
    lostAssets: null,
    steward: v.roleManager ? { role: "roleManager", address: v.roleManager } : null,
    standing,
    createdBlock: v.createdBlock,
    census: censusOf(census ?? undefined),
    readAt: { block: d.blockNumber, timestamp: "" },
  };
}

/** An IPOR Fusion roster row (lib/sources/chain/ipor-fusion-vault-directory.ts).
 *  The release is the factory version the creation event stamped. No census. */
export function iporFusionVaultSummary(
  r: IporFusionVaultDirectoryRow,
  d: IporFusionVaultDirectoryResponse,
): VaultSummary {
  const release = r.version == null ? null : `v${r.version}`;
  return {
    chainId: d.chainId,
    address: r.address,
    family: "ipor-fusion",
    release,
    releaseLabel: releaseLabel("ipor-fusion", release),
    name: r.name,
    catalogName: r.censusName,
    symbol: r.censusSymbol,
    asset: r.asset,
    shareDecimals: r.shareDecimals,
    totalAssets: r.totalAssets,
    totalSupply: r.totalSupply,
    sharePrice: r.sharePrice,
    lostAssets: null,
    steward: null,
    standing: [],
    createdBlock: r.createdBlock,
    census: null,
    readAt: readAt(d),
  };
}

export const iporFusionVaultSummaries = (d: IporFusionVaultDirectoryResponse): VaultSummary[] =>
  d.rows.map((r) => iporFusionVaultSummary(r, d));

/** An IPOR Fusion factsheet's read. The steward is the owner (role 1) where
 *  one holds it at the block. */
export function iporFusionVaultPageSummary(d: IporFusionVaultResponse): VaultSummary {
  const v = d.vault;
  const release = v.version == null ? null : `v${v.version}`;
  const owner = d.roles.read ? d.roles.holders.find((h) => h.roleId === "1") : undefined;
  return {
    chainId: d.chainId,
    address: v.address,
    family: "ipor-fusion",
    release,
    releaseLabel: releaseLabel("ipor-fusion", release),
    name: v.name,
    catalogName: v.censusName,
    symbol: v.symbol ?? v.censusSymbol,
    asset: v.asset,
    shareDecimals: v.shareDecimals,
    totalAssets: v.totalAssets,
    totalSupply: v.totalSupply,
    sharePrice: v.sharePrice,
    lostAssets: null,
    steward: owner ? { role: "owner", address: owner.account } : null,
    standing: [],
    createdBlock: v.createdBlock,
    census: null,
    readAt: { block: d.blockNumber, timestamp: "" },
  };
}

/** The sBOLD vault's page read (ui-jobs 749, 765). No census; the steward is owner(). */
export function sboldVaultPageSummary(
  d: SboldVaultResponse,
  asset: { address: string; symbol: string; decimals: number },
  createdBlock: number,
): VaultSummary {
  const v = d.vault;
  return {
    chainId: 1,
    address: v.address.toLowerCase(),
    family: "sbold",
    release: null,
    releaseLabel: releaseLabel("sbold", null),
    name: v.name,
    catalogName: "sBOLD",
    symbol: v.symbol,
    asset: { ...asset, named: true },
    shareDecimals: v.shareDecimals,
    totalAssets: v.totalAssets,
    totalSupply: v.totalSupply,
    sharePrice: v.sharePrice,
    lostAssets: null,
    steward: v.owner ? { role: "owner", address: v.owner } : null,
    // paused() answering true is a standing for /vaults and compare; the
    // card draws no pill for it (ui-jobs 765).
    standing: v.paused === true ? ["paused"] : [],
    createdBlock,
    census: null,
    readAt: { block: d.blockNumber, timestamp: "" },
  };
}

/** The summary with the asset's scale reading applied, where it disagrees. */
export function withAssetScale(v: VaultSummary, scales: Record<string, AssetScale>): VaultSummary {
  const scale = scales[v.asset.address.toLowerCase()];
  return scale ? { ...v, assetScale: scale, standing: [...v.standing, "decimals-disagree"] } : v;
}
