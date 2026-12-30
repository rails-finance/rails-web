// The receipts the vault row (V1) draws for every family: Yield (decision
// 0047) and Holders (the position census). The row's other figures keep
// their family's own receipts (lib/morpho-base/vault-provenance.ts,
// lib/aave-vaults/vault-provenance.ts, lib/yearn/vault-provenance.ts).

import { VAULT_BOOK_NOTES, VAULT_ROW_NOTES } from "@/lib/vaults/receipt-notes";
import type { Provenance } from "@/components/shared/provenance";
import type { VaultSummary } from "@/lib/vaults/summary";
import type { VaultYield } from "@/lib/vaults/yield";
import type { VaultIlliquid } from "@/lib/vaults/illiquid";
import { formatUnitsExact } from "@/lib/utils/format";
import { formatDate } from "@/lib/date";
import { assetScaleReceiptNote } from "@/lib/vaults/asset-scale-words";

const n = (v: number) => v.toLocaleString("en-US");
/** The chain a check line asks a node on. */
const chainWord = (v: VaultSummary) => (v.chainId === 8453 ? "Base" : "Ethereum");
/** The addresses the census leaves out of Holders: the zero address, and on a
 *  Yearn V3 vault the vault's address. */
const leftOut = (v: VaultSummary) =>
  v.family === "yearn-v3" ? "the zero address and the vault's address" : "the zero address";
/** On a Yearn V3 vault the census's sum check counts the vault's locked profit
 *  shares, which it leaves out of Holders. */
const locked = (v: VaultSummary) => (v.family === "yearn-v3" ? ", with the vault's locked shares," : "");

type Measured = Extract<VaultYield, { yearly: number }>;

/** Yield: Rails's interpretation of two daily share-price reads. */
export const vaultYieldProv = (v: VaultSummary, y: Measured): Provenance => {
  const at = (r: Measured["from"]) =>
    `${formatUnitsExact(r.raw, v.asset.decimals)} ${v.asset.symbol} at block ${n(r.block)}`;
  return {
    kind: "derived",
    words: y.jump ? VAULT_ROW_NOTES.yieldJump : VAULT_ROW_NOTES.yield,
    pclass: "state",
    source: { block: y.to.block },
    summary: `Yield — Rails's figure: the share price's growth over the ${y.days} days to block ${n(y.to.block)}, annualised simply. One share was ${at(y.from)} and ${at(y.to)}, each read once a day at the day's last block. It is net of the fees the vault takes inside the share; rewards paid outside the share are not in it.${y.jump ? ` ${y.jump.fromDay != null ? "A span of days" : "One day"} carries most of the move: ${(y.jump.change * 100).toFixed(2)}% between two daily reads, ${y.jump.fromDay != null ? `from ${formatDate(new Date(y.jump.fromDay * 86_400_000))} to ${formatDate(new Date(y.jump.day * 86_400_000))}` : `on ${formatDate(new Date(y.jump.day * 86_400_000))}`}.` : ""}${v.assetScale ? ` ${assetScaleReceiptNote(v.asset.symbol, v.assetScale)}` : ""}`,
    contract: { name: v.name ?? v.catalogName ?? "vault", address: v.address },
    via: "daily share-price reads · convertToAssets(10 ** decimals) once per UTC day @ the day's last block",
    formula: `(p1 / p0 − 1) × 365 / ${y.days}`,
    inputs: [
      {
        label: `p0 · block ${n(y.from.block)}`,
        value: `${formatUnitsExact(y.from.raw, v.asset.decimals)} ${v.asset.symbol}`,
        kind: "chain",
        pclass: "state",
        note: "convertToAssets of one whole share, stored for that day",
      },
      {
        label: `p1 · block ${n(y.to.block)}`,
        value: `${formatUnitsExact(y.to.raw, v.asset.decimals)} ${v.asset.symbol}`,
        kind: "chain",
        pclass: "state",
        note: "the latest stored day",
      },
      { label: "days between", value: n(y.days), kind: "derived", note: "30, or more where a day is missing" },
    ],
  };
};

/** Holders: the census's count of every address that has held a share. */
export const vaultHoldersProv = (v: VaultSummary, c: NonNullable<VaultSummary["census"]>): Provenance => ({
  kind: "chain-derived",
  words: c.sumMatches ? VAULT_ROW_NOTES.holders : VAULT_ROW_NOTES.holdersNotWhole,
  pclass: "state",
  source: { block: c.atBlock },
  verify: {
    kind: "recompute",
    text: `To check: ask any ${chainWord(v)} archive node for this vault's Transfer logs from its creation to block ${n(c.atBlock)} and count the distinct addresses that sent or received shares, other than ${leftOut(v)} (0x…dEaD counts): the count matches the ${n(c.holders)} that have held a share.`,
  },
  summary: `Holders — ${n(c.holders)} address${c.holders === 1 ? " has" : "es have"} held a share of this vault, ${n(c.live)} holding one at census block ${n(c.atBlock)}: every address that sent or received shares, other than ${leftOut(v)}. A floor: an address is often a wrapper or a contract holding for others. ${c.sumMatches ? `The balances of all these addresses${locked(v)} added up to the shares issued at that block, so the set is whole.` : `The balances of all these addresses${locked(v)} did not add up to the shares issued at that block, so the set is not stated as whole.`}`,
  contract: { name: v.name ?? v.catalogName ?? v.symbol ?? "vault", address: v.address },
  via: "vault census · Transfer logs + balanceOf(holder) @ the census block",
});

/** Can be withdrawn: the illiquid test's sum over the withdraw queue
 *  (lib/vaults/illiquid.ts, ui-jobs 540). */
export const vaultWithdrawableProv = (v: VaultSummary, il: VaultIlliquid): Provenance => ({
  kind: "derived",
  words: VAULT_BOOK_NOTES.capacity,
  pclass: "state",
  source: { block: il.block },
  summary: `Can be withdrawn — Rails's sum over the vault's withdraw queue at block ${n(il.block)}: in each market, the lesser of the vault's assets there and the market's supply less its borrow, from Morpho Blue's \`position\` and \`market\`. ${il.markets.map((m) => `The ${m.collateralSymbol ?? m.id.slice(0, 10)} market holds ${(m.share * 100).toFixed(1)}% of the queue and is ${(m.utilisation * 100).toFixed(2)}% borrowed, its rate at target at the AdaptiveCurveIRM's maximum.`).join(" ")}`,
  contract: { name: v.name ?? v.catalogName ?? "vault", address: v.address },
  via: "withdrawQueue(i) · Morpho Blue position(id, vault), market(id) · AdaptiveCurveIRM rateAtTarget(id) @ one block",
  rule: "in each market, the lesser of the vault's assets there and the supply less the borrow, added up",
  scaling: {
    raw: il.withdrawable,
    from: "call",
    places: v.asset.decimals,
    why: `${v.asset.symbol} has ${v.asset.decimals} decimals`,
  },
});

/** The wrapped asset's own share-price change beside an Umbrella stake's
 *  Yield (decision 0047 as amended, ui-jobs 664): the asset's two stored
 *  `convertToAssets` reads, never added into the stake's figure. */
export const vaultAssetGrowthProv = (v: VaultSummary, y: Measured): Provenance => ({
  kind: "derived",
  words: VAULT_ROW_NOTES.assetGrowth,
  pclass: "state",
  source: { block: y.to.block },
  summary: `The wrapped ${v.asset.symbol}'s share price — one whole share of it, read once a day, went from ${formatUnitsExact(y.from.raw, v.asset.decimals)} at block ${n(y.from.block)} to ${formatUnitsExact(y.to.raw, v.asset.decimals)} at block ${n(y.to.block)}, in the token ${v.asset.symbol} wraps. This vault's share price, in ${v.asset.symbol}, does not show that growth, and the two are not added.`,
  contract: { name: v.asset.symbol, address: v.asset.address },
  via: "daily share-price reads · convertToAssets(10 ** decimals) once per UTC day @ the day's last block",
  formula: "p1 / p0 − 1",
  inputs: [
    {
      label: `p0 · block ${n(y.from.block)}`,
      value: formatUnitsExact(y.from.raw, v.asset.decimals),
      kind: "chain",
      pclass: "state",
      note: `${v.asset.symbol}'s convertToAssets of one whole share, stored for that day`,
    },
    {
      label: `p1 · block ${n(y.to.block)}`,
      value: formatUnitsExact(y.to.raw, v.asset.decimals),
      kind: "chain",
      pclass: "state",
      note: "the latest stored day",
    },
  ],
});
