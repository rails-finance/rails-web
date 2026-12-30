// The receipts of the vault About pages' census figures: the holder census's
// blocks, and its counts of vaults never held, vaults whose set is not proven
// whole and vaults the oracle does not price. Each is counted from the census
// header rows the page already holds (lib/aave-vaults/vault-position.ts).

import { VAULT_CENSUS_NOTES } from "@/lib/vaults/receipt-notes";
import type { Provenance, ProvInput } from "@/components/shared/provenance";
import type { VaultCensusRow } from "@/lib/aave-vaults/vault-position";

type CensusRow = Pick<VaultCensusRow, "vault" | "symbol" | "censusBlock" | "participants" | "liveCount">;

const n = (v: number) => v.toLocaleString("en-US");
const vaults = (v: number) => `${n(v)} vault${v === 1 ? "" : "s"}`;

/** A list longer than this is stated by its rule and its count. */
const LISTED = 20;

/** The blocks a set of rows was censused at, for the end of a clause. */
function atBlocks(rows: readonly CensusRow[], read = "census"): string {
  const blocks = rows.map((r) => r.censusBlock);
  const [first, last] = [Math.min(...blocks), Math.max(...blocks)];
  return first === last
    ? `at ${read} block ${n(first)}`
    : `each at its last ${read}, from block ${n(first)} to block ${n(last)}`;
}

const source = (rows: readonly CensusRow[]) => ({ block: Math.max(...rows.map((r) => r.censusBlock)) });

/** One row per vault, or none past LISTED. */
function rowsOf(
  rows: readonly CensusRow[],
  value: (r: CensusRow) => string,
  at = "census block",
): { inputs?: ProvInput[] } {
  if (rows.length > LISTED) return {};
  return {
    inputs: rows.map((r) => ({
      label: r.symbol ?? r.vault,
      value: value(r),
      kind: "chain-derived",
      pclass: "state",
      note: `${at} ${n(r.censusBlock)}`,
      contract: { name: r.symbol ?? "vault", address: r.vault },
    })),
  };
}

/** The block the Holders figures are stated at: the newest of the vaults'. */
export const holdersCensusBlockProv = (census: readonly CensusRow[]): Provenance => {
  const newest = source(census).block;
  const older = census.filter((c) => c.censusBlock < newest);
  return {
    kind: "chain-derived",
    words: VAULT_CENSUS_NOTES.counted,
    pclass: "state",
    source: { block: newest },
    summary: `Holder census — the holders of ${vaults(census.length)}, counted up to block ${n(newest)}. ${
      older.length === 0
        ? "Every vault was counted to that block."
        : `${vaults(older.length)} ${older.length === 1 ? "was" : "were"} last counted at an earlier block, the oldest at block ${n(Math.min(...older.map((c) => c.censusBlock)))}.`
    } The count takes every address that sent or received a vault's shares and keeps those with a balance above zero.`,
    via: "vault census · Transfer logs + balanceOf(holder) @ each vault's census block",
    rule: "the newest census block among the vaults",
  };
};

/** The catalogued vaults whose census found no address. */
export const neverHeldCountProv = (census: readonly CensusRow[]): Provenance => {
  const empty = census.filter((c) => c.participants === 0);
  return {
    kind: "chain-derived",
    words: VAULT_CENSUS_NOTES.neverHeld,
    pclass: "state",
    source: source(empty),
    summary: `Vaults never held — ${n(empty.length)} of the ${vaults(census.length)} in the holder census, ${atBlocks(empty)}. The census found no address that had ever sent or received their shares.`,
    via: "vault census · Transfer logs from the vault's creation to its census block",
    rule: "count of vaults whose census found no address",
    ...rowsOf(empty, () => "0 addresses"),
  };
};

/** The vaults whose balances did not add up to the shares issued. */
export const unprovenCountProv = (census: readonly (CensusRow & Pick<VaultCensusRow, "sumMatches">)[]): Provenance => {
  const unproven = census.filter((c) => !c.sumMatches);
  return {
    kind: "chain-derived",
    words: VAULT_CENSUS_NOTES.notWhole,
    pclass: "state",
    source: source(unproven),
    summary: `Holder sets not proven whole — ${n(unproven.length)} of the ${vaults(census.length)} in the holder census, ${atBlocks(unproven)}. The balances the census read did not add up to the shares the vault had issued.`,
    via: "vault census · Σ balanceOf(holder) against totalSupply() @ the census block",
    rule: "count of vaults where Σ balanceOf differs from totalSupply()",
    ...rowsOf(unproven, (r) => `${n(r.participants)} addresses found`),
  };
};

/** `declined` of the `held` vaults: those whose asset the oracle does not
 *  price, each asked at the block its price pass ran on. */
export const unpricedVaultsProv = (
  declined: readonly (CensusRow & Pick<VaultCensusRow, "pricedBlock">)[],
  held: number,
): Provenance => {
  const asked = declined.map((c) => ({ ...c, censusBlock: c.pricedBlock ?? c.censusBlock }));
  return {
    kind: "chain-derived",
    words: VAULT_CENSUS_NOTES.unpriced,
    pclass: "oracle",
    source: source(asked),
    summary: `Held vaults with no price — ${n(declined.length)} of the ${vaults(held)} that have been held, ${atBlocks(asked, "price read")}. The census asked the Aave V3 oracle for the price of each vault's asset and, where that asset is a wrapper, of the token it wraps. For these no call gave a price: each failed or answered zero.`,
    via: "vault census · IAaveOracle.getAssetPrice(asset), then of the wrapped token @ the price read's block",
    rule: "count of held vaults whose asset the oracle does not price",
    ...rowsOf(asked, () => "no price", "price read at block"),
  };
};

/** The open positions in those vaults, which therefore carry no USD figure. */
export const unpricedPositionsProv = (declined: readonly CensusRow[]): Provenance => ({
  kind: "chain-derived",
  words: VAULT_CENSUS_NOTES.unpricedHoldings,
  pclass: "state",
  source: source(declined),
  summary: `Open positions with no USD figure — ${n(declined.reduce((s, c) => s + c.liveCount, 0))}, the addresses holding a share of the ${vaults(declined.length)} whose asset the oracle does not price, ${atBlocks(declined)}. An address holding shares of two of them counts twice.`,
  via: "vault census · balanceOf(holder) > 0 @ the census block",
  rule: "sum of the open positions in each of these vaults",
  ...rowsOf(declined, (r) => n(r.liveCount)),
});
