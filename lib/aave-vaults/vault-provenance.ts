// The receipts for Aave's vault layer on Ethereum — /ethereum/aave-v3/vaults.
// ----------------------------------------------------------------------------
// A sibling of lib/morpho-base/vault-provenance.ts for a different catalogue.
// That one traces a MetaMorpho vault sitting on Morpho Blue; this one traces
// three families Aave itself deploys, and the differences between them are the
// whole reason the receipts are written separately rather than parameterised:
//
//   • THE ROSTER IS A CHAIN READ, not a census. Every receipt that speaks about
//     the catalogue says which call answered it and at which block, because the
//     answer is complete at that block by construction — the opposite of the
//     Base catalogue's "this is a floor".
//   • THE SHARE PRICE'S EXPONENT IS PART OF THE CLAIM. Aave's share tokens are
//     6-, 8- and 18-decimal, so `convertToAssets(10^18)` would be a different
//     question on most of them. Every share-price receipt names the exponent it
//     asked with and where that number came from.
//   • A STAKE TOKEN'S ASSET IS ANOTHER VAULT. Three of the four hold a stata
//     token, which holds an aToken, which is the reserve — so a figure in "the
//     asset" is a figure in waEthUSDC, not in USDC, and the receipts say so
//     rather than letting the last hop's symbol stand against the first hop's
//     amount.
//
// Distance classes: every figure here is `state` — a slot or a view call at the
// pinned block, re-runnable by anyone against any archive node — with ONE
// `oracle`-class exception: the position card's census-block USD value, which
// names the chain's Aave V3 oracle and the block it was read at
// (`aaveVaultValueUsdProv`). A stake token's own `latestAnswer()` is a USD price
// feed too, and this section still does not read it.
//
// WHAT THESE RECEIPTS REFUSE TO SAY. `isReserveSlashable()` and the cooldown are
// stated as the contract's own configuration. No receipt here multiplies a
// slashable amount by anyone's balance: an amount a holder "would lose" is a
// projection of an event that has not happened, and the chain-truth gate refuses
// it on the face.

import { withServerRead, type ServerRead } from "@/lib/shared/server-head-read";
import type { Provenance, ProvInput, ReceiptNote } from "@/components/shared/provenance";
import { VAULT_HOLDER_NOTES, VAULT_NOTES } from "@/lib/aave-vaults/receipt-notes";
import { formatUnitsExact } from "@/lib/utils/format";
import type { VaultPositionValue } from "@/lib/aave-vaults/vault-position";
import {
  AAVE_ADDRESS_BOOK_COMMIT,
  AAVE_STATA_FACTORY,
  AAVE_UMBRELLA,
  type AaveVaultAttestation,
  type AaveVaultFamily,
} from "@/lib/aave-vaults/vault-catalog";
import { attestedClause, attestedShortName, type AttestedAddress } from "@/lib/shared/attested-addresses";

const LANE = "live Ethereum chain reads (/ethereum/aave-v3/vaults)";

export interface AaveVaultCoords {
  /** rails-server's read of `blockNumber`, when it answered every read of the page. */
  readBy?: ServerRead | null;
  /** The block every figure was read at — every receipt's `source` block. */
  blockNumber?: number;
  /** The vault contract — the `contract` on every vault-side receipt. */
  vault?: string;
  /** The vault's own name at that block, for prose. */
  vaultName?: string;
  /** The ERC-4626 underlying's symbol — the unit an asset figure speaks in. */
  assetSymbol?: string;
  /** The share token's own symbol — the unit a share figure speaks in. */
  shareSymbol?: string;
  /** The reserve an Umbrella stake token covers, where a figure speaks in the
   *  reserve's units rather than the vault asset's — three of the four hold a
   *  wrapper, so the two are different tokens. */
  reserveSymbol?: string;
  /** The address a holder-side figure is about. */
  holder?: string;
  /** The block the CENSUS swept to, where a figure comes out of the store
   *  rather than out of a call this request made. Kept separate from
   *  `blockNumber` on purpose: the position listing draws both lanes on one
   *  card, and a receipt that let the two share a field could print a stored
   *  figure at a block it was never read at. */
  censusBlock?: number;
  /** Which chain the census lane named in these receipts ran on. Absent means
   *  Ethereum, which is where this vocabulary started; the Base vault listing
   *  draws the SAME card and the same reads, so it passes 8453 rather than
   *  growing a second copy of every receipt for `balanceOf` and
   *  `convertToAssets`. */
  chainId?: number;
}

const count = (v: number) => v.toLocaleString("en-US");

const vaultContract = (c: AaveVaultCoords): Provenance["contract"] => ({
  name: c.vaultName ? `${c.vaultName} (ERC-4626)` : "the vault",
  address: c.vault,
});

const atBlock = (c: AaveVaultCoords): string =>
  c.blockNumber != null ? ` at block ${c.blockNumber.toLocaleString("en-US")}` : "";

const recompute = (call: string, c: AaveVaultCoords): Provenance["verify"] => ({
  kind: "recompute",
  text:
    c.blockNumber != null
      ? `To check: ask any ${chainWord(c)} archive node for the vault's ${call} at block ${c.blockNumber}.`
      : `To check: ask any ${chainWord(c)} node for the vault's ${call}.`,
});

const ASSETS_NOTES: Record<AaveVaultFamily, ReceiptNote> = {
  sgho: VAULT_NOTES.assetsSgho,
  stata: VAULT_NOTES.assetsStata,
  "umbrella-stake": VAULT_NOTES.assetsStake,
};

/** A ratio's two counts of shares, in the share token's units. */
export interface ShareCounts {
  held: string;
  all: string;
}
const shareRow = (label: string, value: string, note: string): ProvInput => ({
  label,
  value,
  kind: "chain",
  pclass: "state",
  note,
});

const asset = (c: AaveVaultCoords) => c.assetSymbol ?? "the vault's asset";

/** How a row earns its place, in one clause — quoted inside the receipts that
 *  state what the catalogue is. */
export const attestationClause = (a: AaveVaultAttestation): string =>
  a.kind === "book"
    ? `Aave publishes this address as ${a.constant} in its address book (aave-dao/aave-address-book, src/ts/${a.file}.ts, commit ${AAVE_ADDRESS_BOOK_COMMIT.slice(0, 10)})`
    : `Aave publishes ${a.constant}, and the list that contract returns includes this address`;

// ── what the catalogue is ────────────────────────────────────────────────────

/** The denominator: how many vaults the section lists, and who said so. Not a
 *  census and not a floor — two enumerator calls and one published address, all
 *  at the block the page states. */
const aaveVaultCatalogueProv_ = (
  c: AaveVaultCoords,
  counts: { catalogSize: number; stataCount: number; stakeCount: number },
): Provenance => ({
  kind: "chain-derived",
  words: VAULT_NOTES.listed,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: {
    kind: "recompute",
    text: `To check: ask any Ethereum archive node${atBlock(c)} for StataTokenFactory.getStataTokens() and Umbrella.getStkTokens(), count what they return, and add one for sGHO.`,
  },
  summary: `Vaults listed — ${counts.catalogSize}: sGHO, the ${counts.stakeCount} stake tokens Umbrella lists and the ${counts.stataCount} static aTokens the static aToken factory lists, every one of them read${atBlock(c)}. The list is complete at this block, so it is neither a census nor a floor: Umbrella and the factory each return their whole family in one read, and Aave's address book names sGHO. A vault deployed one block earlier is in it. What is outside it is named after this figure.`,
  via: `${LANE} · getStataTokens() + getStkTokens() + GhoEthereum.SGHO @ the pinned block`,
  rule: "sGHO, plus the stake tokens and the static aTokens the two lists return",
  inputs: [
    { label: "sGHO", value: "1", kind: "offchain", pclass: "offchain", note: "named by Aave's address book" },
    { label: "stake tokens", value: count(counts.stakeCount), kind: "chain", pclass: "state", note: "getStkTokens()" },
    {
      label: "static aTokens",
      value: count(counts.stataCount),
      kind: "chain",
      pclass: "state",
      note: "getStataTokens()",
    },
  ],
});

/** One family's part of the catalogue: how many addresses its enumerator returned. */
const aaveVaultFamilyCountProv_ = (
  c: AaveVaultCoords,
  family: Exclude<AaveVaultFamily, "sgho">,
  size: number,
): Provenance => {
  const stata = family === "stata";
  const call = stata ? "StataTokenFactory.getStataTokens()" : "Umbrella.getStkTokens()";
  return {
    kind: "chain",
    words: VAULT_NOTES.listedKind,
    pclass: "state",
    source: { block: c.blockNumber },
    verify: {
      kind: "recompute",
      text: `To check: ask any Ethereum archive node${atBlock(c)} for ${call} and count what it returns.`,
    },
    summary: `${stata ? "Static aTokens" : "Stake tokens"} listed — ${count(size)}: every ${stata ? "static aToken Aave's static aToken factory" : "stake token Umbrella"} lists${atBlock(c)}, returned whole in one read.`,
    contract: stata
      ? { name: "StataTokenFactory", address: AAVE_STATA_FACTORY }
      : { name: "Umbrella", address: AAVE_UMBRELLA },
    via: `${LANE} · ${call} @ the pinned block`,
  };
};

// ── what a vault says about itself ───────────────────────────────────────────

/** `name()` — read live rather than kept in a catalogue. */
const aaveVaultNameProv_ = (c: AaveVaultCoords, attestation: AaveVaultAttestation): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.name,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("name()", c),
  summary: `Vault name — the name of the vault's share token${atBlock(c)}. A name is a reading at a block, so the address beside it tells two vaults apart. ${attestationClause(attestation)}.`,
  contract: vaultContract(c),
  via: `${LANE} · name() @ the pinned block`,
});

/** `totalAssets()` — with the family's own accounting note, because the three
 *  families compute it in three different ways and a single sentence about "the
 *  vault's assets" would be wrong for two of them. */
const aaveVaultTotalAssetsProv_ = (c: AaveVaultCoords, family: AaveVaultFamily): Provenance => {
  const mechanic =
    family === "sgho"
      ? `sGHO does not count the GHO it holds: its total assets are what its stored yield index says the shares are worth, and the GHO balance in the contract is a separate number that can be either side of it. Withdrawals are limited to that balance.`
      : family === "stata"
        ? `A static aToken's total assets are its share supply valued at the Aave V3 Core Pool's liquidity index for the reserve it wraps, so they move with the reserve's accrued interest and with no action on the wrapper. They are close to the aToken balance the wrapper holds and need not equal it: the difference is the wrapper's floor rounding.`
        : `A stake token's total assets are a counter stored in the contract, incremented on deposit and decremented on withdrawal. Umbrella decrements it when it slashes, which is the only thing that moves this token's share price.`;
  return {
    kind: "chain",
    words: ASSETS_NOTES[family],
    pclass: "state",
    source: { block: c.blockNumber },
    verify: recompute("totalAssets()", c),
    summary: `Total assets — what the vault holds${atBlock(c)}, in ${asset(c)}. ${mechanic} The section does not order or add two assets, or convert one to USD. A zero here is a reading: the vault holds nothing at this block.`,
    contract: vaultContract(c),
    via: `${LANE} · totalAssets() @ the pinned block`,
  };
};

/** `totalSupply()` — every share in existence, in the SHARE token's decimals. */
const aaveVaultTotalSupplyProv_ = (c: AaveVaultCoords, shareDecimals: number): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.supply,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("totalSupply()", c),
  summary: `Shares issued — every share in existence${atBlock(c)}, scaled by the share token's decimals (${shareDecimals}) read at the same block. Shares and assets are different units here: this vault's share decimals and its asset's decimals need not match.`,
  contract: vaultContract(c),
  via: `${LANE} · totalSupply() @ the pinned block`,
});

/** `convertToAssets(10 ** decimals)` — one whole share, priced by the vault. The
 *  exponent is READ, and the receipt says so: it is the difference between a
 *  share price and a number 1e12 too large. */
const aaveVaultSharePriceProv_ = (c: AaveVaultCoords, shareDecimals: number): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.sharePrice,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute(`convertToAssets(10^${shareDecimals})`, c),
  summary: `Share price — what one whole share converts to${atBlock(c)}, in ${asset(c)}, as the vault answers. The exponent is this vault's decimals, read at the same block: Aave's share tokens have 6, 8 or 18 decimals and the conversion is linear, so asking with a fixed 10^18 would answer a different question on most of them.`,
  contract: vaultContract(c),
  via: `${LANE} · convertToAssets(one whole share) @ the pinned block`,
});

// ── the per-family mechanic, each leg its own read ───────────────────────────

/** sGHO `targetRate()` — a CONFIGURATION read, in basis points as
 *  stored. Deliberately not turned into a yearly percentage or into anyone's
 *  earnings: that is a forecast of what it will be left at. Aave's docs name
 *  nobody as its setter or the supply cap's, so no sentence here does. */
const aaveVaultTargetRateProv_ = (c: AaveVaultCoords, bps: number): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.targetRate,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("targetRate()", c),
  summary: `Target rate — ${bps} basis points${atBlock(c)}, which the card states as ${(bps / 100).toFixed(2)}%: the rate set on the vault. It forecasts nothing a holder earns.`,
  contract: vaultContract(c),
  via: `${LANE} · targetRate() @ the pinned block`,
});

/** sGHO `supplyCap()` — the ceiling on what the vault will accept, in GHO. */
const aaveVaultSupplyCapProv_ = (c: AaveVaultCoords): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.cap,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("supplyCap()", c),
  summary: `Supply cap — the ceiling set on what this vault will hold${atBlock(c)}, in ${asset(c)}. What is left of it is the cap less total assets, which the vault answers as its remaining capacity. The cap can be moved.`,
  contract: vaultContract(c),
  via: `${LANE} · supplyCap() @ the pinned block`,
});

/** stata `aToken()` — the one aToken this wrapper wraps. */
const aaveVaultATokenProv_ = (c: AaveVaultCoords): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.aToken,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("aToken()", c),
  summary: `Wrapped aToken — the single Aave V3 aToken this ERC-4626 wrapper wraps${atBlock(c)}. Everything the wrapper holds is that aToken, and its share price is that reserve's normalised income in the Core Pool.`,
  contract: vaultContract(c),
  via: `${LANE} · aToken() @ the pinned block`,
});

/** Umbrella `getCooldown()` / `getUnstakeWindow()` — the two seconds a holder
 *  has to wait, and then has, before redeeming. */
const aaveVaultCooldownProv_ = (c: AaveVaultCoords, cooldown: number, window: number): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.cooldown,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("getCooldown() and getUnstakeWindow()", c),
  summary: `Cooldown and unstake window — the cooldown is ${cooldown} seconds and the unstake window ${window}${atBlock(c)}, both on this token. A holder starts the cooldown, waits it out, and may redeem only inside the window that follows; outside it the token answers zero for what a holder with a positive balance can redeem. That zero is a reading of the token's state. Both figures are the token's settings at this block, and Umbrella can change them.`,
  contract: vaultContract(c),
  via: `${LANE} · getCooldown() + getUnstakeWindow() @ the pinned block`,
});

/** Umbrella `isReserveSlashable(reserve)` — whether a deficit is outstanding on
 *  the reserve this stake token covers. A reading about the RESERVE. */
const aaveVaultSlashableProv_ = (c: AaveVaultCoords, reserveSymbol: string, slashable: boolean): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.slashable,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute(`Umbrella.isReserveSlashable(${reserveSymbol})`, c),
  summary: `Slashable now — Umbrella reports that ${reserveSymbol} ${slashable ? "has" : "has no"} deficit outstanding${atBlock(c)}. ${slashable ? "A deficit is outstanding on that reserve, so Umbrella may slash this stake token to cover it." : "No deficit is outstanding on that reserve at this block, so there is nothing for Umbrella to slash this token for."} It is a reading about the reserve at one block and says nothing about what any holder would lose: a share of a slashing that has not happened is a projection, and this section states none. Past slashings are not read here; this page reads state at one block.`,
  contract: { name: "Umbrella", address: AAVE_UMBRELLA },
  via: `${LANE} · Umbrella.isReserveSlashable(reserve) @ the pinned block`,
});

/** The reserve a stake token covers — derived by hopping `asset()` twice, which
 *  is a claim about the chain and gets its own receipt rather than riding on the
 *  cooldown's. */
const aaveVaultReserveHopProv_ = (c: AaveVaultCoords, reserveSymbol: string): Provenance => ({
  kind: "chain-derived",
  words: VAULT_NOTES.covers,
  pclass: "state",
  source: { block: c.blockNumber },
  summary: `Reserve covered — ${reserveSymbol}, reached through the asset this stake token holds${atBlock(c)} and, where that asset is a static aToken, through the asset that wrapper holds. Three of the four stake tokens hold a wrapped aToken, so a holder is three hops from the reserve; stkGHO holds GHO directly.`,
  via: `${LANE} · asset() on the stake token, then asset() on the wrapper @ the pinned block`,
  formula: "stakeToken.asset() → (stataToken.asset() where that is a wrapper)",
});

/** The address-book pill: Aave publishes this vault's address. */
const aaveVaultBookProv_ = (c: AaveVaultCoords, attestation: AaveVaultAttestation): Provenance => ({
  kind: "offchain",
  words: VAULT_NOTES.book,
  pclass: "offchain",
  summary: `In Aave's address book — ${attestationClause(attestation)}.`,
  contract: vaultContract(c),
  via: "aave-dao/aave-address-book at the pinned commit",
});

/** How many vaults hold nothing at the block. A READING, not an omission. */
const aaveVaultEmptyCountProv_ = (c: AaveVaultCoords, n: number, catalogSize: number): Provenance => ({
  kind: "chain-derived",
  words: VAULT_NOTES.empty,
  pclass: "state",
  source: { block: c.blockNumber },
  summary: `${n} of the ${catalogSize} vaults hold nothing${atBlock(c)} — each answered zero for its total assets, a reading about the vault. A vault whose read did not answer is stated as unread, separately, and is not in this count. Each of them still answers a share price, and it is not one to one.`,
  via: `${LANE} · count of vaults with totalAssets() = 0 @ the pinned block`,
  rule: "The listed vaults whose total assets read zero, counted",
});

// ─────────────────────────────────────────────────────────────────────────────
// THE VAULT PAGE — /ethereum/aave-v3/vaults/<vault>
// ─────────────────────────────────────────────────────────────────────────────
// The directory states one column per vault; the page states the family's whole
// mechanic and, when `?holder=` resolved, one address's reading of it. Every
// receipt below is the same distance class as the ones above (`state`: a slot
// or a view call at the pinned block) and the same two refusals hold — no USD,
// and no figure that multiplies a slashable amount by anyone's balance.

const reserveOf = (c: AaveVaultCoords) => c.reserveSymbol ?? "the reserve";

// ── sGHO ─────────────────────────────────────────────────────────────────────

/** `GHO.balanceOf(sGHO)` — the asset the contract actually holds, which is a
 *  different number from `totalAssets()` and the one withdrawals are clamped
 *  to. */
const aaveSghoAssetHeldProv_ = (c: AaveVaultCoords): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.held,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute(`${asset(c)}.balanceOf(the vault)`, c),
  summary: `${asset(c)} the contract holds — the ${asset(c)} balance at the vault's address${atBlock(c)}. It is a different figure from total assets, which is what the vault's stored yield index says its shares are worth. Withdrawals are limited to this balance.`,
  contract: vaultContract(c),
  via: `${LANE} · asset.balanceOf(vault) @ the pinned block`,
});

/** `maxDeposit()` — what is left of the cap, answered by the vault. */
const aaveSghoCapacityProv_ = (c: AaveVaultCoords): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.capacity,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("maxDeposit()", c),
  summary: `Remaining capacity — what the vault will still accept${atBlock(c)}, in ${asset(c)}, as the vault answers it. It is the ceiling at this block; the cap can be moved.`,
  contract: vaultContract(c),
  via: `${LANE} · maxDeposit() @ the pinned block`,
});

/** `lastUpdate()` — a STORED timestamp, and the distinction matters. */
const aaveSghoLastUpdateProv_ = (c: AaveVaultCoords): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.lastUpdate,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("lastUpdate()", c),
  summary: `Index last updated — the time the contract last wrote its yield index${atBlock(c)}, in unix seconds. It differs from this block's timestamp by however long it has been since anyone touched the vault. Printed in UTC, the chain's clock.`,
  contract: vaultContract(c),
  via: `${LANE} · lastUpdate() @ the pinned block`,
});

// ── static aTokens ───────────────────────────────────────────────────────────

/** `aToken.balanceOf(wrapper)` — the supply position the wrapper holds. */
const aaveStataATokenBalanceProv_ = (c: AaveVaultCoords, aToken: string | null): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.aTokenHeld,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("aToken.balanceOf(the wrapper)", c),
  summary: `aToken held — the aToken balance at this wrapper's address${atBlock(c)}, in ${asset(c)}. An aToken balance rebases with the reserve's interest, so this is the wrapper's supply position in the Pool as the Pool reports it. Everything the wrapper holds is this one aToken: it wraps one, and the factory allows one wrapper per underlying asset.`,
  contract: { name: "aToken", address: aToken ?? undefined },
  via: `${LANE} · aToken.balanceOf(vault) @ the pinned block`,
});

/** The share of this vault one stake token holds — the nesting, as two reads.
 *
 *  The number is the whole claim: a ratio of two integers in the same units, so
 *  no price, no conversion and no census figure enters it. What it is NOT is
 *  said out loud, because the figure invites both readings: it is not a risk
 *  score, and it is not a total — the stake token's own supply is a claim on this
 *  one position, so the two layers hold the same assets and adding them counts
 *  them twice. */
const aaveVaultBackedByProv_ = (
  c: AaveVaultCoords,
  stakeSymbol: string,
  stake: string,
  of: ShareCounts,
): Provenance => ({
  kind: "chain-derived",
  words: VAULT_NOTES.backedBy,
  pclass: "state",
  source: { block: c.blockNumber },
  summary: `${stakeSymbol}'s share of this vault — that token's holding of this vault's shares over all shares issued${atBlock(c)}. It appears here because the stake token's asset is this vault at that block, so these shares are its backing: the stake token's supply is a claim on this one holding.`,
  contract: vaultContract(c),
  inputs: [
    shareRow("shares held", of.held, "balanceOf(the stake token)"),
    shareRow("all shares", of.all, "totalSupply()"),
    { label: "stake token", value: stake, kind: "chain", note: "the address the roster returned" },
  ],
  via: `${LANE} · balanceOf(the stake token) ÷ totalSupply() @ the pinned block`,
  formula: "shares held ÷ all shares",
});

// ── Umbrella stake tokens ────────────────────────────────────────────────────

/** `getMaxSlashableAssets()` — the contract's own figure, in native units. */
const aaveUmbrellaMaxSlashableProv_ = (c: AaveVaultCoords): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.maxSlashable,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("getMaxSlashableAssets()", c),
  summary: `Slashable amount — what Umbrella could take out of this stake token${atBlock(c)}, in ${asset(c)}: its total assets less the minimum the contract keeps in it. It is the contract's configuration and says nothing of whether any will be taken. No share of it is attributed to any holder on this page: an amount someone would lose in an event that has not happened is a projection.`,
  contract: vaultContract(c),
  via: `${LANE} · getMaxSlashableAssets() @ the pinned block`,
});

/** `asset.balanceOf(stakeToken)` beside the stored counter. */
const aaveUmbrellaCustodyProv_ = (c: AaveVaultCoords): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.custody,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute(`${asset(c)}.balanceOf(the stake token)`, c),
  summary: `${asset(c)} the token holds — the ${asset(c)} balance at this stake token's address${atBlock(c)}. It sits beside total assets because total assets is a counter stored in the contract, incremented on deposit and decremented on withdrawal and on a slashing. A slashing moves both, and only a slashing moves this token's share price.`,
  contract: vaultContract(c),
  via: `${LANE} · asset.balanceOf(vault) @ the pinned block`,
});

/** `owner()` on a stake token — the only address that can slash it. */
const aaveUmbrellaOwnerProv_ = (c: AaveVaultCoords, owner: string): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.slasher,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("owner()", c),
  summary: `Who can slash this token — its owner${atBlock(c)}. Only the owner can call the slash entry point, so this address is the only one that can take assets out of the token, and it reads as the Umbrella contract.`,
  contract: vaultContract(c),
  via: `${LANE} · owner() @ the pinned block`,
});

/** One whole wrapper share in reserve units — the middle leg of the hop. */
const aaveUmbrellaWrapperPriceProv_ = (c: AaveVaultCoords, wrapperSymbol: string, decimals: number): Provenance => ({
  kind: "chain",
  words: VAULT_NOTES.wrapperPrice,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute(`${wrapperSymbol}.convertToAssets(10^${decimals})`, c),
  summary: `One whole ${wrapperSymbol} in ${reserveOf(c)} — what one whole share of the wrapper this stake token holds converts to${atBlock(c)}, with the exponent read from that wrapper's decimals at the same block. It is the second of three hops: a stake share converts to wrapper units, a wrapper unit converts to ${reserveOf(c)}.`,
  contract: { name: wrapperSymbol, address: c.vault },
  via: `${LANE} · wrapper.convertToAssets(one whole share) @ the pinned block`,
});

// ── the holder ───────────────────────────────────────────────────────────────

/** `balanceOf(holder)` — the one figure everything else on the holder half
 *  hangs off. */
const aaveVaultHolderSharesProv_ = (c: AaveVaultCoords): Provenance => ({
  kind: "chain",
  words: VAULT_HOLDER_NOTES.shares,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("balanceOf(the holder)", c),
  summary: `Shares held — this address's balance of the vault's share token${atBlock(c)}, scaled by the share token's decimals read at the same block.`,
  contract: vaultContract(c),
  via: `${LANE} · balanceOf(holder) @ the pinned block`,
});

/** The holder's fraction of supply — two slot reads, both named. */
const aaveVaultHolderFractionProv_ = (c: AaveVaultCoords, of: ShareCounts): Provenance => ({
  kind: "chain-derived",
  words: VAULT_HOLDER_NOTES.fraction,
  pclass: "state",
  source: { block: c.blockNumber },
  summary: `Share of the vault — this address's shares over all shares issued${atBlock(c)}, both read at that block. A ratio of two integers in the same units.`,
  contract: vaultContract(c),
  via: `${LANE} · balanceOf(holder) ÷ totalSupply() @ the pinned block`,
  formula: "shares held ÷ all shares",
  inputs: [shareRow("shares held", of.held, "balanceOf(holder)"), shareRow("all shares", of.all, "totalSupply()")],
});

/** `getStakerCooldown(holder)` — the struct the contract holds. */
const aaveVaultCooldownStateProv_ = (c: AaveVaultCoords): Provenance => ({
  kind: "chain",
  words: VAULT_HOLDER_NOTES.cooldown,
  pclass: "state",
  source: { block: c.blockNumber },
  verify: recompute("getStakerCooldown(the holder)", c),
  summary: `Cooldown state — this address's cooldown record${atBlock(c)}: the amount it covers, when the cooldown ends and how long the window after it lasts, as the token stores them. Which of the four states that is (none started, waiting, open or passed) is a comparison with this block's timestamp, read with the block, and never with the reader's clock. Only one cooldown record exists per address at a time, and an outgoing transfer decays it.`,
  contract: vaultContract(c),
  via: `${LANE} · getStakerCooldown(holder) @ the pinned block`,
});

/** THE NAME, and whose claim it is. A registry citation, not a reading of the
 *  chain: the figure under it is still the code read, and this says who publishes
 *  the address under that constant and where to check. */
const aaveAttestedNameProv_ = (c: AaveVaultCoords, a: AttestedAddress): Provenance => ({
  // A PUBLISHED FILE IS OFFCHAIN, and the ladder says so rather than borrowing
  // the chain's class for a citation: rung 1 is a constant in a repository at a
  // commit, with no on-chain anchor of its own. Rung 2 IS a chain read — the
  // registry answered at the block beside it — and takes the chain's class.
  kind: a.via === "book" ? "offchain" : "chain",
  words: VAULT_HOLDER_NOTES.addressName,
  pclass: a.via === "book" ? "offchain" : "state",
  source: { block: a.via === "book" ? undefined : c.blockNumber },
  verify:
    a.via === "book"
      ? {
          kind: "none",
          text: `To check: open src/ts/${a.file}.ts at commit ${a.commit.slice(0, 10)} of aave-dao/aave-address-book and read ${attestedShortName(a)}.`,
        }
      : recompute(`${a.enumerator?.call} on ${a.enumerator?.constant}`, c),
  summary: `The name of this address — ${attestedClause(a)}: ${a.what}. It is a registry citation, which is what makes it a name: a verified source name in a block explorer is the name a deployer gave a file, and anyone can deploy a contract under any name. ${
    a.via === "book"
      ? "The commit is pinned, so a constant that moves shows up as a disagreement with it."
      : "The roster's answer is a chain read at the block beside it, so an address published after the pinned commit is still found; that is a weaker claim than the book naming the address, and this says which."
  } Nothing is claimed about what the contract does beyond the publication's words, and no app, owner or person is named from it.`,
  contract: { name: "the holding address", address: a.address },
  via:
    a.via === "book"
      ? `aave-dao/aave-address-book · src/ts/${a.file}.ts @ ${a.commit.slice(0, 10)}`
      : `${LANE} · ${a.enumerator?.call} @ the pinned block`,
});

// ─────────────────────────────────────────────────────────────────────────────
// THE VENUE CITATIONS
// ─────────────────────────────────────────────────────────────────────────────
// The directory answers "which of Aave's vaults does this address hold", and
// "which address does this transaction name". Both are the same distance class
// as everything above (`state`, plus one `emitted` for the receipt scan), and
// both carry the same two refusals: no USD, and no figure about anyone's share
// of a slashing.

/** The cross-link: this address is itself in the catalogue. */
const aaveVaultCatalogueMemberProv_ = (c: AaveVaultCoords, what: string): Provenance => ({
  kind: "chain-derived",
  words: VAULT_NOTES.member,
  pclass: "state",
  source: { block: c.blockNumber },
  summary: `${what} is in this catalogue — its address came back from the static aToken factory's or Umbrella's list${atBlock(c)}. Membership is a chain fact: the test is whether a list Aave publishes returned the address, and the same read that decided which vaults this section lists decided this.`,
  via: `${LANE} · getStataTokens() + getStkTokens() @ the pinned block`,
  rule: "The address is in one of the lists Aave publishes",
});

/** The venue's own pages, cited under the lookup. NOT a chain read and not a
 *  figure: an `offchain` receipt whose whole job is to say what the citation
 *  claims and what it does not. Two things it is careful to keep apart —
 *
 *   • THE PAGES ARE POINTED AT, NOT READ. No number anywhere on this site comes
 *     out of them. A receipt that said "sourced from Aave's docs" would put an
 *     off-chain leaf under figures that are slot reads, and one off-chain leaf
 *     makes the whole value's interpretation off-chain.
 *   • CITING THE VENUE IS NOT ATTRIBUTING A HOLDING. The find door drew tiles
 *     because the Base record identifies wallet software behind holders. Nothing
 *     on Ethereum identifies an app behind a holder of these vaults, and this
 *     receipt says so in the same breath as the citation, so the block cannot be
 *     read as a quieter version of a tile grid.
 */
export const aaveFirstPartySourcesProv = (count: number, fetchedOn: string): Provenance => ({
  kind: "offchain",
  words: VAULT_NOTES.pages,
  pclass: "offchain",
  summary: `Aave's pages — ${count.toLocaleString("en-US")} pages the venue publishes about the three families this directory lists, each fetched and found on ${fetchedOn}; the aave.com/docs ones serve the same page as raw markdown on request. They are cited and not read: no figure on this site comes from them, and the claim made here is that Aave publishes them. No row in this section names an app: a holder here is the holder's wallet address.`,
  verify: {
    kind: "none",
    text: "To check: open each page at aave.com and app.aave.com.",
  },
  via: `aave.com and app.aave.com · fetched ${fetchedOn}`,
});

// ─────────────────────────────────────────────────────────────────────────────
// THE POSITION LISTING — /ethereum/aave-v3/vaults/positions
// ─────────────────────────────────────────────────────────────────────────────
// Everything above is one lane: an `eth_call` at the block the page names. The
// listing has a SECOND lane, and mixing the two would be the one thing a
// receipt here must never let happen.
//
//   • THE LIVE LANE, unchanged. `balanceOf`, `convertToAssets(balanceOf)` and
//     `totalSupply()` at the block the response pinned. The receipts above
//     (`aaveVaultHolderSharesProv`, `…ClaimProv`, `…FractionProv`) are reused
//     verbatim for those three, because a card and a vault page must say ONE
//     thing about one figure.
//   • THE CENSUS LANE, new. Membership, the transfer count, the first and last
//     blocks and the holder's shape come from a sweep of the vault's WHOLE
//     `Transfer` stream, proven complete by Σ `balanceOf` == `totalSupply()`
//     wei-exact, run daily and stored. Its figures are at the CENSUS block, not
//     at the card's block, and every receipt below names that block and says
//     the figure came out of a store.
//
// A census figure is a chain reading that was kept, not a derived one: the
// sweep read logs at named blocks and the store holds what it read. So the
// class stays `chain` / `chain-derived` and the `via` names the store as well
// as the call — the rule the plan sets for a stored figure's receipt.
//
// WHAT NO RECEIPT HERE SAYS. No count is a rate, no balance is a value, and no
// holder is a person: the shape is a mechanism read out of `eth_getCode`, and
// an ENS name beside an address is that address's own reverse record, drawn as
// the address's claim about itself and nothing more.

/** The census lane's own `via`, so every stored figure names both the sweep
 *  that read it and the store that kept it. */
/** The census a stored figure came out of, named per chain: two daily jobs with
 *  the same method and the same completeness gate, one per chain. */
const censusLane = (c: AaveVaultCoords) =>
  `the daily ${c.chainId === 8453 ? "Base" : "Ethereum"} vault census (whole-Transfer sweep, Σ balanceOf == totalSupply)`;

const atCensus = (c: AaveVaultCoords): string =>
  c.censusBlock != null ? ` at block ${c.censusBlock.toLocaleString("en-US")}` : "";

/* The listing's own census receipts are gone with the drawer that carried
   them. The listing face states its two counts and its two blocks in one line
   with no <Prov> — a <Prov> is inert without an inspector, and that face mounts
   none — and the section's about page (/<chain>/vaults/info) states the same
   claims in words. What a figure on a CARD is a reading of still has its
   receipt: those are below, and the card mounts the inspector on the pages that
   draw it. */

/** Why a card states the census's balance: the listing's live read did not
 *  answer, or the wallet page read the holder's census answer. */
type CensusBalanceWhy = "unread" | "wallet";

const CENSUS_BALANCE_WHY: Record<CensusBalanceWhy, string> = {
  unread:
    "It is stated because the live read for this card did not answer, and an unread figure is stated as unread. What the address holds now is not answered on this page.",
  wallet:
    "The wallet page reads the holder's census answer and no chain at visit, so the figure is the census's at its block.",
};

/** The census's own `balanceOf` — what this card falls back to when the live
 *  read did not answer, or what the wallet page states (`why`), labelled as
 *  the census's figure at its block. */
const aaveVaultCensusBalanceProv_ = (c: AaveVaultCoords, why: CensusBalanceWhy = "unread"): Provenance => ({
  kind: "chain",
  words: why === "wallet" ? VAULT_HOLDER_NOTES.sharesCensus : VAULT_HOLDER_NOTES.sharesUnread,
  pclass: "state",
  source: { block: c.censusBlock },
  verify: recompute("balanceOf(the holder)", { ...c, blockNumber: c.censusBlock }),
  summary: `Shares held at the census block — this address's balance of the vault's share token${atCensus(c)}, read by the census and kept. ${CENSUS_BALANCE_WHY[why]}`,
  contract: vaultContract(c),
  via: `${censusLane(c)} · balanceOf(holder) @ the census block`,
});

/** The balance the wallet page's stored row states for a holding the census
 *  answer was not read for: the balance since the holder's last transfer of
 *  the vault, which the census wrote and the row keeps. */
const aaveVaultStoredBalanceProv_ = (c: AaveVaultCoords, lastTransfer: number): Provenance => ({
  kind: "chain",
  words: VAULT_HOLDER_NOTES.sharesStored,
  pclass: "state",
  source: { block: lastTransfer },
  verify: recompute("balanceOf(the holder)", { ...c, blockNumber: lastTransfer }),
  summary: `Shares held since the last transfer — this address's balance of the vault's share token from block ${lastTransfer.toLocaleString("en-US")}, its last transfer of this vault, as the census found it and the wallet page's stored row keeps it. The census answer was not read for this holding on this visit, so no later block is stated.`,
  contract: vaultContract(c),
  via: `${censusLane(c)} · balanceOf(holder) @ the last transfer · the wallet's stored row`,
});

/** The holder's share of the vault at the census block, as the census
 *  stored it (parts per million), for the wallet page. */
const aaveVaultCensusFractionProv_ = (c: AaveVaultCoords, held: string): Provenance => ({
  kind: "chain-derived",
  words: VAULT_HOLDER_NOTES.fractionCensus,
  pclass: "state",
  source: { block: c.censusBlock },
  summary: `Share of the vault at the census block — this address's shares over all shares issued${atCensus(c)}, both read by the census and the ratio kept in parts per million.`,
  contract: vaultContract(c),
  via: `${censusLane(c)} · balanceOf(holder) ÷ totalSupply() @ the census block`,
  formula: "shares held ÷ all shares",
  inputs: [
    shareRow("shares held", held, "balanceOf(holder) at the census block"),
    shareRow("all shares", "not recorded", "totalSupply() when the holders were last counted; only the ratio is given"),
  ],
});

/* The transfer COUNT has no receipt builder here any more. It is stated on the
   card by `PositionCardMeta`, the shared activity cluster, which is
   `data-prov-exempt` at its root by construction — the house's "event numbers"
   class, index row counts rather than chain-state figures — and carries what
   the count is in its own title instead. A builder nothing renders would be a
   receipt for a figure no surface states. */

/** The first and last blocks this address appears in the vault's stream. */
const aaveVaultPositionSeenProv_ = (c: AaveVaultCoords, which: "first" | "last", block: number): Provenance => ({
  kind: "chain-derived",
  words: which === "first" ? VAULT_HOLDER_NOTES.firstSeen : VAULT_HOLDER_NOTES.lastSeen,
  pclass: "emitted",
  source: { block },
  verify: {
    kind: "recompute",
    text: `To check: ask any ${chainWord(c)} archive node for this vault's Transfer logs up to block ${c.censusBlock ?? "the census block"} and take the ${which === "first" ? "lowest" : "highest"} block among those naming this address.`,
  },
  summary: `${which === "first" ? "First seen" : "Last activity"} — block ${block.toLocaleString("en-US")}, the ${which === "first" ? "lowest" : "highest"} block of any transfer of this vault that names this address, in the whole history read${atCensus(c)}. The date beside it is that block's timestamp, printed as one UTC instant. ${which === "last" ? "It is the last block this address moved shares of this vault; the address may have done anything since, elsewhere." : "Before it, this address had never held a share of this vault."}`,
  contract: vaultContract(c),
  via: `${censusLane(c)} · Transfer logs + block timestamp @ the census block`,
});

/** What the holding address is, as the CENSUS classified it — the same reads as
 *  `aaveVaultHolderShapeProv`, made at the census block and kept. */
const aaveVaultPositionShapeProv_ = (c: AaveVaultCoords, kind: string, codeSize: number | null): Provenance => ({
  kind: "chain",
  words: VAULT_HOLDER_NOTES.kind,
  pclass: "state",
  source: { block: c.censusBlock },
  verify: {
    kind: "recompute",
    text: `To check: ask any ${chainWord(c)} archive node for the code at ${c.holder ?? "the address"}${atCensus(c)}.`,
  },
  summary: `What this address is — the census read the code at this address${atCensus(c)}: ${codeSize === 0 ? "no code" : codeSize == null ? "code the census recorded no length for" : `${codeSize.toLocaleString("en-US")} bytes`}, read as ${kind}, and kept with the census row. Every verdict is a read: no code is an externally owned account, 23 bytes of code starting 0xef0100 is the EIP-7702 delegation indicator, a released Safe singleton is an exact address match, a contract that answers for its asset and its total supply is answering the ERC-4626 accessors, and an implementation slot is a pointer to another address to read. No app is named from any of it. A card states the mechanism and stops; what a contract does takes reading it, and nothing here reads it.`,
  contract: { name: "the holding address", address: c.holder },
  via: `${censusLane(c)} · the holder's code @ the census block`,
});

/** The two lanes disagreeing — the card's one interpretive sentence, and it is
 *  stated rather than resolved. */
const aaveVaultPositionDivergenceProv_ = (c: AaveVaultCoords): Provenance => ({
  kind: "chain-derived",
  words: VAULT_HOLDER_NOTES.disagree,
  pclass: "state",
  source: { block: c.blockNumber },
  summary: `Two readings, two blocks — the census read this address's balance${atCensus(c)} and this page read it again${atBlock(c)}, and the two disagree about whether anything is held. Each is true at its block; neither is stated alone, because showing one would let a reading at one block stand as a claim about another. What happened between them is in the address's timeline on the vault's page.`,
  contract: vaultContract(c),
  via: `${LANE} · balanceOf(holder) @ the pinned block, beside ${censusLane(c)}`,
  rule: "The balance at the page's block, compared with the balance when the holders were last counted",
});

// ── the one priced figure: value in USD at the census block (mig 206) ────────
// Both receipts below name the SAME source — the chain's Aave V3 oracle,
// resolved from its PoolAddressesProvider by the census — because the charter's
// USD rule (S3) is that a dollar figure names its price source and block and is
// a real oracle read at that block. The oracle is Aave's, not this vault's own
// protocol's: MetaMorpho vaults sit on Morpho Blue, whose market oracles price
// collateral in loan-asset terms and never in USD, so a USD figure for a Base
// vault has to come from a feed on the same chain that does — and the receipt
// says so rather than letting "the oracle" stand for a feed the vault never
// used.

const chainWord = (c: AaveVaultCoords) => (c.chainId === 8453 ? "Base" : "Ethereum");
const oracleContract = (c: AaveVaultCoords, v: VaultPositionValue): Provenance["contract"] => ({
  name: `IAaveOracle (Aave V3 on ${chainWord(c)})`,
  address: v.oracle ?? undefined,
});
const usdOf = (e8: string): string => {
  const abs = e8.replace(/^-/, "");
  const whole = abs.length > 8 ? abs.slice(0, -8) : "0";
  const frac = abs.padStart(9, "0").slice(-8);
  return `${e8.startsWith("-") ? "-" : ""}${Number(whole).toLocaleString("en-US")}.${frac}`;
};

/** A one-share or one-token conversion as a row prints it: raw where its decimals were not recorded. */
const unitText = (raw: string | null, decimals: number | null, unit: string): string =>
  raw == null ? "not recorded" : decimals == null ? `${raw} raw units` : `${formatUnitsExact(raw, decimals)} ${unit}`;

/** The position's value in USD at the census block — the balance through the
 *  vault's own conversion and the named oracle, every input at one block. */
const aaveVaultValueUsdProv_ = (
  c: AaveVaultCoords,
  v: VaultPositionValue,
  shareDecimals: number,
  /** The balance the census priced, in the share token's units. */
  held: string,
): Provenance => {
  const block = v.pricedBlock ?? c.censusBlock;
  const assetSym = v.assetSymbol ?? "the vault's asset";
  const hop =
    v.underlyingUnitAssets != null
      ? ` That asset is an ERC-4626 wrapper the oracle does not price directly, so the price is its underlying's, ${v.pricedAsset ?? "the underlying"}, with one whole ${assetSym} converted through the wrapper (${v.underlyingUnitAssets} underlying units at block ${block ?? "the census block"}).`
      : "";
  return {
    kind: "chain-derived",
    words: v.underlyingUnitAssets != null ? VAULT_HOLDER_NOTES.worthThrough : VAULT_HOLDER_NOTES.worth,
    pclass: "oracle",
    source: { block },
    verify: {
      kind: "recompute",
      text: `To check: ask any ${chainWord(c)} archive node, at block ${block ?? "the census block"}, for balanceOf(the holder) and convertToAssets(10^${shareDecimals}) on the vault and getAssetPrice(${v.pricedAsset ?? "the asset"}) on the oracle; multiply, and truncate to 1e-8 dollars.`,
    },
    summary: `Value in USD at the census block — this address's balance at block ${block ?? "the census block"}, converted through the vault's share price at that block (one whole share = ${v.shareUnitAssets ?? "?"} raw units of ${assetSym}), and priced by Aave V3's oracle on ${chainWord(c)}, which gave ${v.oraclePriceE8 != null ? usdOf(v.oraclePriceE8) : "?"} USD for ${v.pricedAsset ?? "the asset"} at the same block.${hop} The daily census computed it once with integer arithmetic and truncated it, and this page does not read it again, so it is what the holding was worth at that block and says nothing about now. The oracle is Aave's, the feed Aave liquidates against on this chain, and is not this vault's protocol's: it is named because which oracle is a choice, and the figure is only as true as that feed.`,
    contract: oracleContract(c, v),
    via: `${censusLane(c)} · balanceOf(holder) × convertToAssets(1 share) × IAaveOracle.getAssetPrice(asset) @ the census block`,
    formula:
      v.underlyingUnitAssets != null
        ? "shares held × share price × wrapper price × asset price"
        : "shares held × share price × asset price",
    inputs: [
      shareRow("shares held", held, "balanceOf(holder) at the census block"),
      shareRow(
        "share price",
        unitText(v.shareUnitAssets, v.assetDecimals, assetSym),
        "convertToAssets(one whole share)",
      ),
      ...(v.underlyingUnitAssets != null
        ? [
            shareRow(
              "wrapper price",
              unitText(v.underlyingUnitAssets, v.underlyingDecimals, "of the asset beneath"),
              `one whole ${assetSym}, converted through the wrapper`,
            ),
          ]
        : []),
      {
        label: "asset price",
        value: v.oraclePriceE8 != null ? `$${usdOf(v.oraclePriceE8)}` : "not recorded",
        kind: "chain",
        pclass: "oracle",
        note: `getAssetPrice(${v.pricedAsset ?? "the asset"})`,
      },
    ],
  };
};

/** No USD figure, and why: the oracle declined the asset, or the census has not
 *  priced this vault yet. Two different absences, each said in its own words. */
const aaveVaultUnpricedProv_ = (c: AaveVaultCoords, v: VaultPositionValue): Provenance => {
  const assetSym = v.assetSymbol ?? "the vault's asset";
  const block = v.pricedBlock ?? c.censusBlock;
  if (v.pricedBlock == null) {
    return {
      kind: "chain",
      pclass: "oracle",
      source: { block },
      verify: {
        kind: "none",
        text: "To check: there is nothing to ask a node for until the census prices this vault.",
      },
      summary: `Not priced — the daily census has not yet run its price pass over this vault, so no oracle was asked and no USD figure exists for it. The slot is empty because nothing was read. The next census run prices every vault it sweeps.`,
      contract: vaultContract(c),
      via: `${censusLane(c)} · no price columns yet`,
    };
  }
  return {
    kind: "chain",
    pclass: "oracle",
    source: { block },
    verify: {
      kind: "recompute",
      text: `To check: ask any ${chainWord(c)} archive node for getAssetPrice(${v.asset ?? "the asset"}) on Aave V3's oracle at block ${block}; it reverts or answers 0.`,
    },
    summary: `Not priced — Aave V3's oracle on ${chainWord(c)} declined ${assetSym}${v.asset ? ` (${v.asset})` : ""} at block ${block?.toLocaleString("en-US")}: the call reverted or answered zero, and a zero from a price feed is the feed declining. So this card carries no USD figure, and none from another feed (chain-truth charter S3); the row sits outside every USD bracket and inside the listing's "Unpriced" set. Its shares, its claim in ${assetSym} and its share of the vault are stated as read.`,
    contract: oracleContract(c, v),
    via: `${censusLane(c)} · IAaveOracle.getAssetPrice(asset) @ the census block — declined`,
  };
};

// Receipts over a page's reads stamp rails-server's head read when the coordinates carry it.
export const aaveVaultCatalogueProv = withServerRead(aaveVaultCatalogueProv_);
export const aaveVaultFamilyCountProv = withServerRead(aaveVaultFamilyCountProv_);
export const aaveVaultNameProv = withServerRead(aaveVaultNameProv_);
export const aaveVaultTotalAssetsProv = withServerRead(aaveVaultTotalAssetsProv_);
export const aaveVaultTotalSupplyProv = withServerRead(aaveVaultTotalSupplyProv_);
export const aaveVaultSharePriceProv = withServerRead(aaveVaultSharePriceProv_);
export const aaveVaultTargetRateProv = withServerRead(aaveVaultTargetRateProv_);
export const aaveVaultSupplyCapProv = withServerRead(aaveVaultSupplyCapProv_);
export const aaveVaultATokenProv = withServerRead(aaveVaultATokenProv_);
export const aaveVaultCooldownProv = withServerRead(aaveVaultCooldownProv_);
export const aaveVaultSlashableProv = withServerRead(aaveVaultSlashableProv_);
export const aaveVaultReserveHopProv = withServerRead(aaveVaultReserveHopProv_);
export const aaveVaultBookProv = withServerRead(aaveVaultBookProv_);
export const aaveVaultEmptyCountProv = withServerRead(aaveVaultEmptyCountProv_);
export const aaveSghoAssetHeldProv = withServerRead(aaveSghoAssetHeldProv_);
export const aaveSghoCapacityProv = withServerRead(aaveSghoCapacityProv_);
export const aaveSghoLastUpdateProv = withServerRead(aaveSghoLastUpdateProv_);
export const aaveStataATokenBalanceProv = withServerRead(aaveStataATokenBalanceProv_);
export const aaveVaultBackedByProv = withServerRead(aaveVaultBackedByProv_);
export const aaveUmbrellaMaxSlashableProv = withServerRead(aaveUmbrellaMaxSlashableProv_);
export const aaveUmbrellaCustodyProv = withServerRead(aaveUmbrellaCustodyProv_);
export const aaveUmbrellaOwnerProv = withServerRead(aaveUmbrellaOwnerProv_);
export const aaveUmbrellaWrapperPriceProv = withServerRead(aaveUmbrellaWrapperPriceProv_);
export const aaveVaultHolderSharesProv = withServerRead(aaveVaultHolderSharesProv_);
export const aaveVaultHolderFractionProv = withServerRead(aaveVaultHolderFractionProv_);
export const aaveVaultCooldownStateProv = withServerRead(aaveVaultCooldownStateProv_);
export const aaveAttestedNameProv = withServerRead(aaveAttestedNameProv_);
export const aaveVaultCatalogueMemberProv = withServerRead(aaveVaultCatalogueMemberProv_);
export const aaveVaultCensusBalanceProv = withServerRead(aaveVaultCensusBalanceProv_);
export const aaveVaultCensusFractionProv = withServerRead(aaveVaultCensusFractionProv_);
export const aaveVaultStoredBalanceProv = withServerRead(aaveVaultStoredBalanceProv_);
export const aaveVaultPositionSeenProv = withServerRead(aaveVaultPositionSeenProv_);
export const aaveVaultPositionShapeProv = withServerRead(aaveVaultPositionShapeProv_);
export const aaveVaultPositionDivergenceProv = withServerRead(aaveVaultPositionDivergenceProv_);
export const aaveVaultValueUsdProv = withServerRead(aaveVaultValueUsdProv_);
export const aaveVaultUnpricedProv = withServerRead(aaveVaultUnpricedProv_);
