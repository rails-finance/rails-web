// Ebisu troves listing — the `api` arm's presentation transform.
// ----------------------------------------------------------------------------
// The rails-server route (/api/ebisu/troves) does the structural work — filter,
// sort, paginate over mv_ebisu_positions — and returns the page slice already
// shaped as the canonical TroveSummary (per-branch decimals applied server-side,
// USD/CR = 0). This builder narrows each backend row to the fields the Ebisu
// card consumes (branch symbol, scaled collateral + ebUSD debt, interest rate,
// batched flag, status, zombie flag), keeps the raw strings for provenance, and — since the
// 2026-07 depth pass — values each row at its branch's OWN PriceFeed (the
// resolved price map the route passes in): oracle USD on the collateral, the
// $1 redemption face on the debt, and the collateral ratio. An unpriced branch
// (RPC down) degrades those fields to null — amounts-only, never a $0.

import type { ForkFormerHolder, ForkNftTransfer } from "@/lib/liquity-fork/former-holders";
import { resolveBranch } from "@/lib/ebisu/asset-catalog";
import { recentStoredUsd } from "@/lib/liquity-fork/stored-price";
import type { LiquityForkPriceMap } from "@/lib/sources/chain/liquity-fork-prices";
import { forkExactAmount } from "@/lib/shared/liquity-fork-ops";

export type EbisuTroveStatus = "open" | "closed" | "liquidated";
/** Backend sort keys (all chain-direct). */
export type EbisuTroveSort = "debt" | "coll" | "interestRate" | "lastActivity";

export interface EbisuTroveSummary {
  /** Trove NFT id (uint256 string) — unique WITHIN its branch. */
  id: string;
  status: EbisuTroveStatus;
  /** The server's zombie state for an open Trove (the backend row's
   *  `isZombie`). The listing's Status bucket and the card's Zombie pill read
   *  it; the web does not derive it from debt. */
  isZombie: boolean;
  /** Branch display symbol (weETH | sUSDe | WBTC | LBTC | stcUSD). */
  collateralType: string;
  /** Collateral the Trove currently holds (display units). */
  collateral: number;
  collateralRaw: string;
  /** ebUSD debt the Trove currently owes (display units). */
  debt: number;
  debtRaw: string;
  /** Highest recorded collateral / ebUSD debt over this Trove's life (display
   *  units) — the route's max over the events MV, real peaks per row. A
   *  closed/liquidated Trove reads 0/0, so its card headlines these. */
  peakCollateral: number;
  peakDebt: number;
  /** Annual interest rate (percent). */
  interestRate: number;
  /** Managed by an interest-batch manager. */
  isBatched: boolean;
  /** That manager's address, where the route gives it. */
  delegate?: string | null;
  lastActivityAt: number;
  /** The Trove's OWN transactions (distinct tx; redemptions + liquidations
   *  excluded — third parties act in those), from the route's events-MV
   *  counts; the separate counts ride beside it for the meta glyphs. */
  txCount: number;
  liquidationCount: number;
  redemptionCount: number;
  /** Branch oracle price (USD per whole collateral token, the branch's own
   *  PriceFeed via the route's resolved map). Null when unpriced (RPC down). */
  priceUsd: number | null;
  /** True when the price is the feed's lagging lastGoodPrice (the live
   *  fetchPrice simulation failed). */
  priceStale: boolean;
  /** collateral × priceUsd. Null when unpriced. */
  collateralUsd: number | null;
  /** The block of the branch's newest stored price, on a stored-values row;
   *  `collateralUsd` is null where that block is over two days old. */
  priceBlock?: number | null;
  /** collateral × priceUsd ÷ debt — mirrors the contract's ICR formula
   *  (identity verified BigInt-exact). Null when no debt or unpriced. */
  collateralRatio: number | null;
  /** Current TroveNFT holder (mig 150 ownership MV) — NULL once the trove is
   *  burned/closed; `lastOwner` survives the burn so a closed trove still names
   *  who held it. `ownerEns` resolves web-side and is null until a reverse
   *  resolver lands (the pill degrades to the short address). */
  owner: string | null;
  lastOwner: string | null;
  ownerEns: string | null;
  /** With ?former=1: the wallets the Trove's NFT moved away from (rails-server
   *  mig 485; lib/liquity-fork/former-holders.ts). */
  formerHolders?: ForkFormerHolder[];
  /** One Trove's read (?troveId=): its NFT passed between two wallets. */
  changedHands?: boolean;
  /** With `changedHands`: the TroveNFT's wallet-to-wallet transfers, oldest first. */
  nftTransfers?: ForkNftTransfer[];
}

/** One backend TroveSummary row, in the subset this builder reads. The rails route
 *  already scaled the display numbers per-branch and kept the raw strings. */
export interface RawEbisuTroveRow {
  id: string;
  status: EbisuTroveStatus;
  isZombie?: boolean;
  collateralType: string;
  /** Ownership, flat on the backend row (ebisu route, mig 150). */
  owner: string | null;
  lastOwner: string | null;
  ownerEns: string | null;
  debt: { current: number; currentRaw: string; peak: number };
  /** `storedValueUsd` and `priceBlock` ride only where ?stored=1 asked. */
  collateral: {
    amount: number;
    amountRaw: string;
    peakAmount: number;
    storedValueUsd?: number | null;
    priceBlock?: number | null;
  };
  metrics: { interestRate: number };
  activity: {
    lastActivityAt: number;
    transactionCount?: number;
    redemptionCount?: number;
    liquidationCount?: number;
  };
  batch: { isMember: boolean; manager?: string | null };
  formerHolders?: ForkFormerHolder[];
  changedHands?: boolean;
  nftTransfers?: ForkNftTransfer[];
}

/** Shape the listing rows from the rails route's page slice. Filtering, sorting and
 *  pagination already happened server-side — order is preserved. `prices` is the
 *  route's per-branch PriceFeed resolution (keyed by branch key); a branch absent
 *  from it values the row at its stored price while that is recent, else leaves
 *  it unpriced. */
export function buildEbisuTroveRows(
  raw: RawEbisuTroveRow[],
  prices?: LiquityForkPriceMap,
  nowMs: number = Date.now(),
): EbisuTroveSummary[] {
  return raw.map((r) => {
    const branch = resolveBranch(r.collateralType);
    const p = branch ? prices?.get(branch.key) : undefined;
    const collateral = forkExactAmount(r.collateral.amountRaw, branch?.decimals ?? 18, r.collateral.amount);
    const debt = forkExactAmount(r.debt.currentRaw, 18, r.debt.current);
    const collateralUsd =
      collateral > 0 ? (p != null ? collateral * p.priceUsd : recentStoredUsd(r.collateral, nowMs)) : null;
    return {
      id: r.id,
      status: r.status,
      isZombie: r.status === "open" && r.isZombie === true,
      collateralType: r.collateralType,
      collateral,
      collateralRaw: r.collateral.amountRaw,
      debt,
      debtRaw: r.debt.currentRaw,
      peakCollateral: r.collateral.peakAmount,
      peakDebt: r.debt.peak,
      interestRate: r.metrics.interestRate,
      isBatched: r.batch.isMember,
      delegate: r.batch.isMember ? (r.batch.manager ?? null) : null,
      lastActivityAt: r.activity.lastActivityAt,
      txCount: r.activity.transactionCount ?? 0,
      liquidationCount: r.activity.liquidationCount ?? 0,
      redemptionCount: r.activity.redemptionCount ?? 0,
      priceUsd: p?.priceUsd ?? null,
      priceStale: p?.stale ?? false,
      collateralUsd,
      ...(r.collateral.priceBlock != null ? { priceBlock: r.collateral.priceBlock } : {}),
      collateralRatio: p != null && debt > 0 ? (collateral * p.priceUsd) / debt : null,
      owner: r.owner ?? null,
      lastOwner: r.lastOwner ?? null,
      ownerEns: r.ownerEns ?? null,
      ...(r.formerHolders ? { formerHolders: r.formerHolders } : {}),
      ...(r.changedHands != null ? { changedHands: r.changedHands } : {}),
      ...(r.nftTransfers ? { nftTransfers: r.nftTransfers } : {}),
    };
  });
}
