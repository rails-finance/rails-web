// Fluid MARKET-SURFACE provenance vocabulary — the receipts for /fluid/vaults,
// one block's reading of the whole vault roster.
// ----------------------------------------------------------------------------
// This is the market-level counterpart of lib/fluid/{live,event}-provenance
// (which trace ONE position and its events). Nothing here concerns an account:
// every figure is a slot the VaultResolver returns for a vault at one head
// block, or an arithmetic over such reads.
//
// The LANE matters. live-provenance.ts reads a single position through
// `VaultResolver.positionByNftId` — this view reads the WHOLE roster through
// `VaultResolver.getAllVaultsAddresses() → getVaultEntireData(vault)` (the roster, then each vault's VaultEntireData), and a smart leg's composition through the
// `DexResolver.getDexEntireDatas([pool])`. Reusing live-provenance's builders
// here would stamp the position lane on a roster receipt, so these builders are
// written against the lane the vaults loader (lib/sources/chain/fluid-vaults.ts)
// actually uses.
//
// Three source classes, graded as the ladder does:
//   • state   — a slot the resolver returns (the vault's config rungs, its
//     totals, its rate). Third-party verifiable: re-run the eth_call at the
//     block against any node.
//   • oracle  — the vault's own oracle price (configs.oraclePriceLiquidate),
//     debt-per-collateral. Fluid runs NO USD feed anywhere: this pair price is
//     the whole space the liquidation engine judges in, and no figure here is
//     ever converted to dollars.
//   • derived — the vault's aggregate ratio, and a smart leg's DEX-share
//     composition (shares × the pool's own per-share figures). Chain-derived,
//     no further than its weakest input.
//
// The structured `source: { block }` slot rides every builder ALONGSIDE naming
// the block in prose — the receipt's coordinates row reads the slot (the block
// and its copy button; `ProvReceipt`, components/shared/provenance.tsx).
// A state read whose block lived only in a sentence could not be re-run.

import type { Provenance } from "@/components/shared/provenance";
import { stampHeadRead, type ServerRead } from "@/lib/shared/server-head-read";
import { FLUID_ADDRESSES } from "@/lib/fluid/asset-catalog";
import { fluidLimitNote } from "@/lib/fluid/live-provenance";
import { FLUID_VAULT_NOTES } from "@/lib/fluid/receipt-notes";

const LANE = "live Fluid vault reads (/fluid/vaults)";
const ROSTER_VIA = `${LANE} · VaultResolver.getAllVaultsAddresses() + getVaultEntireData(vault) @ head`;

/** DexResolver — HEAD-ONLY row from the vaults loader; a smart leg's per-share
 *  composition is read from it (never re-derived from reserves ÷ totalShares). */
const FLUID_DEX_RESOLVER_ADDRESS = "0x11D80CfF056Cef4F9E6d23da8672fE9873e5cC07";

const VAULT_RESOLVER_CONTRACT = { name: "Fluid VaultResolver", address: FLUID_ADDRESSES.VAULT_RESOLVER };
const DEX_RESOLVER_CONTRACT = { name: "Fluid DexResolver", address: FLUID_DEX_RESOLVER_ADDRESS };

/** What a roster receipt needs: the block it was read at, the vault it belongs
 *  to (the contract that owns the config/totals the resolver relays), the pair
 *  label for the contract name, the vault's oracle address, and the leg symbols
 *  the prose speaks in. */
export interface FluidVaultCoords {
  blockNumber?: number;
  /** The vault address — owner of the config/totals slots the resolver returns. */
  vault?: string;
  vaultId?: number;
  /** Display pair ("wstETH / USDC") for the contract name. */
  pair?: string;
  /** The vault's own oracle address — the contract on a price receipt. */
  oracle?: string | null;
  /** Collateral / debt leg symbols, for the prose. */
  colSym?: string | null;
  debtSym?: string | null;
  /** Vaults left out of the roster because the resolver's read of them reverts. */
  skipped?: number;
  /** rails-server's read of the block, when it answered every read of the roster. */
  readBy?: ServerRead | null;
}

/** A builder's receipt, stamped with the rails-server read its coordinates
 *  (the last argument) carry. */
const stamped =
  <A extends unknown[]>(build: (...a: A) => Provenance) =>
  (...a: A): Provenance =>
    stampHeadRead(build(...a), (a[a.length - 1] as FluidVaultCoords | undefined)?.readBy);

const vaultContract = (coords?: FluidVaultCoords): Provenance["contract"] => ({
  name: coords?.pair ? `Fluid vault (${coords.pair})` : "Fluid vault",
  address: coords?.vault,
});

const atBlock = (coords?: FluidVaultCoords): string =>
  coords?.blockNumber != null ? ` at block ${coords.blockNumber}` : "";

const recompute = (field: string | null, coords?: FluidVaultCoords): Provenance["verify"] => ({
  kind: "recompute",
  text: `Call VaultResolver.getAllVaultsAddresses(), then getVaultEntireData(vault) for each vault${
    coords?.blockNumber != null ? ` at block ${coords.blockNumber}` : ""
  } against any node${field ? `, and read ${field}` : ""}`,
});

// ── roster (VaultResolver-level) ─────────────────────────────────────────────

/** The count of vaults minted — the length of getAllVaultsAddresses()'s array. */
const fluidRosterProv_ = (coords: FluidVaultCoords): Provenance => ({
  kind: "chain",
  pclass: "state",
  source: { block: coords.blockNumber },
  verify: recompute(null, coords),
  words: FLUID_VAULT_NOTES.vaults,
  summary: `Vaults listed — the VaultResolver's own \`getAllVaultsAddresses()\` roster${atBlock(coords)}, each vault read with \`getVaultEntireData(vault)\`. Fluid keeps no market catalog: the factory mints one vault per pair and the resolver names every one.${coords.skipped ? ` ${coords.skipped} ${coords.skipped === 1 ? "vault" : "vaults"} in the roster ${coords.skipped === 1 ? "is" : "are"} left out because the resolver's read of ${coords.skipped === 1 ? "it" : "them"} reverts at this block.` : ""}`,
  contract: VAULT_RESOLVER_CONTRACT,
  via: ROSTER_VIA,
});

// ── vault-level: the risk ladder (governance config slots) ───────────────────

type FluidConfigField = "collateralFactor" | "liquidationThreshold" | "liquidationMaxLimit" | "liquidationPenalty";

const CONFIG_GLOSS: Record<FluidConfigField, string> = {
  collateralFactor: "the ratio a position can borrow up to",
  liquidationThreshold: "the ratio at which a position becomes liquidatable",
  liquidationMaxLimit: "the liquidation max limit, the ratio above which 100% of a position gets liquidated",
  liquidationPenalty: "the liquidation penalty a liquidated position pays beyond the debt cleared",
};

/** A vault's governance-set risk rung — one of the config block's 1e4-scaled
 *  percents, read from the vault's own config through getVaultEntireData. */
const fluidVaultConfigProv_ = (field: FluidConfigField, coords: FluidVaultCoords): Provenance => ({
  kind: "chain",
  pclass: "state",
  source: { block: coords.blockNumber },
  verify: recompute(`configs.${field}`, coords),
  words: fluidLimitNote(field),
  summary: `${field} — the vault's governance-set risk line${atBlock(coords)} (\`configs.${field}\`, a 1e4-scaled percent): ${CONFIG_GLOSS[field]}. Each Fluid vault is one (collateral, debt) pair carrying its own three-rung ladder; this is one rung, read straight from the vault's own config.`,
  contract: vaultContract(coords),
  via: `${LANE} · VaultResolver.getAllVaultsAddresses() → getVaultEntireData(vault) · configs.${field} @ head`,
});

// ── vault-level: the oracle price ────────────────────────────────────────────

/** The vault's own oracle price — DEBT PER COLLATERAL, Fluid's only price
 *  space. There is no USD feed anywhere in the protocol. */
const fluidOraclePriceProv_ = (coords: FluidVaultCoords): Provenance => ({
  kind: "chain",
  pclass: "oracle",
  source: { block: coords.blockNumber },
  verify: recompute("configs.oraclePriceLiquidate", coords),
  words: FLUID_VAULT_NOTES.oraclePrice,
  summary: `The ${coords.colSym ?? "collateral"} price in ${coords.debtSym ?? "the debt token"} — the vault's own oracle (each Fluid vault names one), read as \`configs.oraclePriceLiquidate\` through getVaultEntireData${atBlock(coords)}. Fluid oracles price the collateral IN THE DEBT TOKEN; there is no USD feed anywhere in the protocol — this pair price is the exact space the liquidation engine judges in (the liquidate-leg price, the one liquidations use).`,
  contract: { name: "Fluid vault oracle", address: coords.oracle ?? undefined },
  via: `${LANE} · VaultResolver.getAllVaultsAddresses() → getVaultEntireData(vault) · configs.oraclePriceLiquidate @ head`,
});

// ── vault-level: leg sizes ───────────────────────────────────────────────────

/** A leg's vault total — totalSupplyVault / totalBorrowVault, the vault's own
 *  aggregate on that leg, scaled by the leg's decimals. On a smart leg the
 *  figure is DEX pool SHARES (a quantity, not a token). */
const fluidVaultSizeProv_ = (side: "supply" | "borrow", smartLeg: boolean, coords: FluidVaultCoords): Provenance => {
  const field = side === "supply" ? "totalSupplyVault" : "totalBorrowVault";
  const unit = smartLeg ? "DEX shares — the leg holds shares of a Fluid DEX pool" : "the leg's own token units";
  return {
    kind: "chain",
    pclass: "state",
    source: { block: coords.blockNumber },
    verify: recompute(`totalSupplyAndBorrow.${field}`, coords),
    words: smartLeg
      ? side === "supply"
        ? FLUID_VAULT_NOTES.collateralShares
        : FLUID_VAULT_NOTES.debtShares
      : side === "supply"
        ? FLUID_VAULT_NOTES.collateral
        : FLUID_VAULT_NOTES.debt,
    summary: `The vault's total ${side} — \`totalSupplyAndBorrow.${field}\`${atBlock(coords)}, the vault's own aggregate on this leg, scaled by the leg's decimals. In ${unit}. Not a sum over events: the resolver returns the vault's settled total directly.`,
    contract: vaultContract(coords),
    via: `${LANE} · VaultResolver.getAllVaultsAddresses() → getVaultEntireData(vault) · totalSupplyAndBorrow.${field} @ head`,
  };
};

/** A smart leg's DEX-share composition — what the leg's shares are MADE OF,
 *  resolved through the DexResolver at head. Supply and debt legs are different
 *  instruments backed by different reserves, so each reads its OWN per-share
 *  pair (perSupplyShare vs perBorrowShare). Composition, NOT price. */
const fluidSmartLegProv_ = (side: "supply" | "borrow", coords: FluidVaultCoords): Provenance => {
  const shareField = side === "supply" ? "totalSupplyVault" : "totalBorrowVault";
  const perField = side === "supply" ? "token{0,1}PerSupplyShare" : "token{0,1}PerBorrowShare";
  return {
    kind: "chain-derived",
    source: { block: coords.blockNumber },
    words: side === "supply" ? FLUID_VAULT_NOTES.collateralTokens : FLUID_VAULT_NOTES.debtTokens,
    summary: `What the smart ${side} leg's DEX shares are made of${atBlock(coords)} — the leg's total shares (\`totalSupplyAndBorrow.${shareField}\`) resolved through the DexResolver's OWN per-share composition (\`${perField}\`), the vault's pro-rata slice of the pool's reserves. This is the ${side} leg's own reserves, read separately from the debt leg's. Composition, NOT price: pro-rata is Fluid's own redemption mechanic (withdrawPerfect), and no USD is implied — Fluid runs no USD feed.`,
    contract: DEX_RESOLVER_CONTRACT,
    via: `${LANE} · VaultResolver.getAllVaultsAddresses() → getVaultEntireData(vault) × DexResolver.getDexEntireDatas([pool]) @ head`,
    formula: "shares × per-share composition ÷ 1e18",
    inputs: [
      {
        label: "shares",
        kind: "chain",
        pclass: "state",
        note: `totalSupplyAndBorrow.${shareField} @ head`,
      },
      {
        label: "per-share composition",
        kind: "chain",
        pclass: "state",
        note: `DexResolver ${perField} @ head`,
      },
    ],
  };
};

// ── vault-level: rate ────────────────────────────────────────────────────────

/** A vault rate (annual percent) from the resolver's rates block. Only stated
 *  on a token leg — a smart leg's resolver rate is only the vault's own
 *  reward/fee component, not the full rate. */
const fluidVaultRateProv_ = (side: "supply" | "borrow", coords: FluidVaultCoords): Provenance => {
  const field = side === "supply" ? "supplyRateVault" : "borrowRateVault";
  return {
    kind: "chain",
    pclass: "state",
    source: { block: coords.blockNumber },
    verify: recompute(`exchangePricesAndRates.${field}`, coords),
    words: side === "supply" ? FLUID_VAULT_NOTES.supplyRate : FLUID_VAULT_NOTES.borrowRate,
    summary: `The vault's current ${side} rate, annual${atBlock(coords)} — the resolver's own rates block (\`exchangePricesAndRates.${field}\`, a 1e2-precision percent): the Liquidity Layer rate with the vault's reward or fee magnifier applied. Rates float with utilization; this is the rate at this block, not a projection.`,
    contract: vaultContract(coords),
    via: `${LANE} · VaultResolver.getAllVaultsAddresses() → getVaultEntireData(vault) · exchangePricesAndRates.${field} @ head`,
  };
};

export const fluidRosterProv = stamped(fluidRosterProv_);
export const fluidVaultConfigProv = stamped(fluidVaultConfigProv_);
export const fluidOraclePriceProv = stamped(fluidOraclePriceProv_);
export const fluidVaultSizeProv = stamped(fluidVaultSizeProv_);
export const fluidSmartLegProv = stamped(fluidSmartLegProv_);
export const fluidVaultRateProv = stamped(fluidVaultRateProv_);

// ── one vault's page (ui-jobs 549 step 7) ────────────────────────────────────

/** A vault's identity: its address, id and type, the row's receipt on the
 *  roster and the subtitle's on its page. */
const fluidVaultIdentityProv_ = (vaultType: number, coords: FluidVaultCoords): Provenance => ({
  kind: "chain",
  pclass: "state",
  source: { block: coords.blockNumber },
  verify: recompute("constantVariables", coords),
  words: FLUID_VAULT_NOTES.vault,
  summary: `Fluid vault ${coords.vaultId ?? ""}${coords.pair ? ` (${coords.pair})` : ""} — minted by the VaultFactory, read through the VaultResolver${atBlock(coords)}. Its type (\`constantVariables.vaultType\` ${vaultType}) says which legs hold DEX pool shares: 10000 a plain pair (T1), 20000 smart collateral (T2), 30000 smart debt (T3), 40000 both (T4).`,
  contract: vaultContract(coords),
  via: ROSTER_VIA,
  inputs: [
    { label: "vault", value: coords.vault, kind: "chain", contract: vaultContract(coords) },
    { label: "vault id", value: String(coords.vaultId ?? ""), kind: "chain" },
    { label: "oracle", value: coords.oracle ?? "none", kind: "chain" },
  ],
});

/** Positions one vault has minted, open or closed — vaultState.totalPositions. */
const fluidVaultPositionsProv_ = (coords: FluidVaultCoords): Provenance => ({
  kind: "chain",
  pclass: "state",
  source: { block: coords.blockNumber },
  verify: recompute("vaultState.totalPositions", coords),
  words: FLUID_VAULT_NOTES.opened,
  summary: `Positions opened in the vault — its \`vaultState.totalPositions\`${atBlock(coords)}: every position NFT the vault has minted, open or closed. A position emptied of collateral and debt stays in the count.`,
  contract: vaultContract(coords),
  via: `${LANE} · getVaultEntireData(vault) · vaultState.totalPositions @ head`,
});

/** Σ totalPositions over the roster: every position minted, open or closed. */
const fluidRosterPositionsProv_ = (coords: FluidVaultCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  source: { block: coords.blockNumber },
  words: FLUID_VAULT_NOTES.openedInAll,
  summary: `Positions opened across the roster — Σ each vault's \`vaultState.totalPositions\`${atBlock(coords)}: every position NFT the vaults have minted, open or closed. Each leg a resolver read; the sum is ours.`,
  contract: VAULT_RESOLVER_CONTRACT,
  via: `${LANE} · Σ vaultState.totalPositions @ head`,
  rule: "the positions opened in each vault, added up",
});

/** What borrowers can take now — limitsAndAvailability.borrowable. */
const fluidBorrowableProv_ = (coords: FluidVaultCoords): Provenance => ({
  kind: "chain",
  pclass: "state",
  source: { block: coords.blockNumber },
  verify: recompute("limitsAndAvailability.borrowable", coords),
  words: FLUID_VAULT_NOTES.available,
  summary: `Available to borrow — the resolver's \`limitsAndAvailability.borrowable\`${atBlock(coords)}, in ${coords.debtSym ?? "the debt token"}: the least of the vault's borrow limit at the Liquidity Layer and the Liquidity Layer's free balance of the token.`,
  contract: VAULT_RESOLVER_CONTRACT,
  via: `${LANE} · getVaultEntireData(vault) · limitsAndAvailability.borrowable @ head`,
});

/** The vault's aggregate ratio: total borrow ÷ (total supply × liquidate price). */
const fluidVaultUsedProv_ = (
  of: { borrow: string; supply: string; price: string },
  coords: FluidVaultCoords,
): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  source: { block: coords.blockNumber },
  words: FLUID_VAULT_NOTES.used,
  summary: `Used — the vault's total borrow ÷ (its total supply × the oracle's liquidate price)${atBlock(coords)}: the whole vault's debt as a share of its collateral's value, on the axis the ladder's rungs sit on. It is the vault's aggregate; one position can sit far above it.`,
  contract: vaultContract(coords),
  via: `${LANE} · totalBorrowVault ÷ (totalSupplyVault × configs.oraclePriceLiquidate) @ head`,
  formula: "total borrow ÷ (total supply × oracle price)",
  inputs: [
    {
      label: "total borrow",
      value: of.borrow,
      kind: "chain",
      pclass: "state",
      note: "totalSupplyAndBorrow.totalBorrowVault",
    },
    {
      label: "total supply",
      value: of.supply,
      kind: "chain",
      pclass: "state",
      note: "totalSupplyAndBorrow.totalSupplyVault",
    },
    { label: "oracle price", value: of.price, kind: "chain", pclass: "oracle", note: "configs.oraclePriceLiquidate" },
  ],
});

export const fluidVaultIdentityProv = stamped(fluidVaultIdentityProv_);
export const fluidVaultPositionsProv = stamped(fluidVaultPositionsProv_);
export const fluidRosterPositionsProv = stamped(fluidRosterPositionsProv_);
export const fluidBorrowableProv = stamped(fluidBorrowableProv_);
export const fluidVaultUsedProv = stamped(fluidVaultUsedProv_);

// ── the open count (ui-jobs 633) ─────────────────────────────────────────────

/** Open positions the listing shows across every vault — Rails's index, the positions
 *  listing's Status: Open total. Indexed: no chain slot holds this count. */
export const fluidOpenPositionsProv = (readAt: string, readAtText: string): Provenance => ({
  kind: "derived",
  pclass: "indexed",
  source: { timestamp: readAt },
  words: FLUID_VAULT_NOTES.openNow,
  summary: `Open positions across every vault, the ones the positions listing shows — Rails's index of Fluid positions on Ethereum, read ${readAtText}. A position is open while it holds collateral or debt: the server's last resolver read of the position (\`positionByNftId\`) decides where it has one, and the replay of the position's events where it has not.`,
  contract: VAULT_RESOLVER_CONTRACT,
  via: "Rails's server · /api/fluid/positions?status=open&contracts=hide · total",
  rule: "one for each listed position that holds collateral or debt",
});
