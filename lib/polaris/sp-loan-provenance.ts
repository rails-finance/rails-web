// Receipts for the Polaris Earn Pool deposit and Floor Loan pages: the
// pool's and the loans manager's getters at head (the chain lane), and the
// index's sums over a position's rows (rails-server migs 479 and 480).

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import type { Provenance, ProvVerify } from "@/components/shared/provenance";
import { FPETH, POLARIS_MARKET_CONFIG, type PolarisMarket } from "./asset-catalog";

const SP_VIA = "GET /api/chain/polaris/stability-pool";
const LOAN_VIA = "GET /api/chain/polaris/reserve-loan";

const stableOf = (m: PolarisMarket) => POLARIS_MARKET_CONFIG[m].stable.symbol;
const pool = (d: PolarisDeployment, m: PolarisMarket) => ({
  name: `Polaris ${stableOf(m)} StabilityPool`,
  address: d.contracts.markets[m].stabilityPool,
});
const manager = (d: PolarisDeployment) => ({
  name: "Polaris ReserveLoansManager",
  address: d.contracts.core.reserveLoansManager,
});
const curve = (d: PolarisDeployment) => ({ name: "Polaris BondingCurve", address: d.contracts.core.bondingCurve });

const ask = (method: string): ProvVerify => ({
  kind: "recompute",
  text: `To check: ask any Sepolia archive node for ${method} at the stamped block.`,
});

const SP_GETTER: Record<
  "compounded" | "stableGain" | "pendingPeth" | "bcGain" | "owner",
  { method: string; summary: (s: string) => string }
> = {
  compounded: {
    method: "getCompoundedStableTokenDeposit(id)",
    summary: (s) =>
      `Deposit now — the pool's getCompoundedStableTokenDeposit(id) at the latest block: the ${s} recorded at the last deposit, withdrawal or claim, less what liquidations have burned since, floor(recorded × P ÷ the P snapshot taken then).`,
  },
  stableGain: {
    method: "getDepositorStableTokenGainWithPending(id)",
    summary: (s) =>
      `${s} gain pending — the pool's getDepositorStableTokenGainWithPending(id) at the latest block: the yield the deposit has earned since the last deposit, withdrawal or claim, which the next one pays as its stable gain. What that one does not claim stays in the deposit.`,
  },
  pendingPeth: {
    method: "getDepositorBcTokenGain(id) + stashedBcTokens(id)",
    summary: () =>
      "pETH pending — the pool's getDepositorBcTokenGain(id), the pETH liquidations have paid the deposit since the last deposit, withdrawal or claim, plus stashedBcTokens(id), the pETH earlier ones left unclaimed, both at the latest block.",
  },
  bcGain: {
    method: "getDepositorBcTokenGain(id)",
    summary: () =>
      "pETH paid in since the last deposit, withdrawal or claim — the pool's getDepositorBcTokenGain(id) at the latest block: the pETH liquidations have paid the deposit since then, which the next one writes.",
  },
  owner: {
    method: "ownerOf(id)",
    summary: () => "Holder — the pool's ownerOf(id) at the latest block: the pool is the deposit NFT's contract.",
  },
};

export function spLiveProv(d: PolarisDeployment, what: keyof typeof SP_GETTER, market: PolarisMarket): Provenance {
  const g = SP_GETTER[what];
  return {
    kind: "chain",
    pclass: "state",
    verify: ask(g.method),
    summary: g.summary(stableOf(market)),
    contract: pool(d, market),
    via: `${SP_VIA} · ${g.method} @ head`,
  };
}

/** The pending loss: the recorded deposit less the deposit now. */
export function spPendingLossProv(
  d: PolarisDeployment,
  market: PolarisMarket,
  recorded: string,
  now: string,
): Provenance {
  const s = stableOf(market);
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: ask("deposits(id) and getCompoundedStableTokenDeposit(id)"),
    summary: `${s} burned since the last deposit, withdrawal or claim — the pool's deposits(id), the deposit recorded then, less its getCompoundedStableTokenDeposit(id), both at the latest block. The next one writes it as the operation's deposit loss.`,
    contract: pool(d, market),
    formula: "deposits(id) − getCompoundedStableTokenDeposit(id)",
    inputs: [
      { label: `deposits(id), ${s}`, value: recorded, kind: "chain", pclass: "state" },
      { label: `getCompoundedStableTokenDeposit(id), ${s}`, value: now, kind: "chain", pclass: "state" },
    ],
    via: `${SP_VIA} @ head`,
  };
}

const SP_SUM: Record<string, (s: string) => string> = {
  deposited: (s) => `${s} deposited — the sum of every DepositOperation's positive topUpOrWithdrawal on this deposit.`,
  withdrawn: (s) => `${s} withdrawn — the sum of every DepositOperation's negative topUpOrWithdrawal on this deposit.`,
  burned: (s) =>
    `${s} burned at events — the sum of every DepositOperation's depositLossSinceLastOperation: the deposit liquidations used, written at the next event.`,
  kept: (s) =>
    `Yield kept — the sum of every DepositOperation's stableTokenGainSinceLastOperation less its stableTokenGainClaimed: the ${s} gain the events left in the deposit, where it compounds.`,
  recorded: (s) =>
    `Recorded deposit — the last DepositUpdated's newDeposit on this deposit: the ${s} it held after that.`,
  stableGain: (s) =>
    `${s} gain paid at events — the sum of every DepositOperation's stableTokenGainSinceLastOperation.`,
  stableClaimed: (s) => `${s} gain claimed — the sum of every DepositOperation's stableTokenGainClaimed.`,
  bcGain: () => "pETH paid at events — the sum of every DepositOperation's bcTokenGainSinceLastOperation.",
  bcClaimed: () => "pETH claimed — the sum of every DepositOperation's bcTokenGainClaimed.",
  stashed: () => "pETH stashed — the last DepositUpdated's stashedBcTokens: pETH paid at events and left unclaimed.",
};

export function spSumProv(d: PolarisDeployment, what: keyof typeof SP_SUM, market: PolarisMarket): Provenance {
  return {
    kind: "derived",
    pclass: "indexed",
    summary: SP_SUM[what](stableOf(market)),
    contract: pool(d, market),
    via: "GET /api/polaris/stability-pool/timeline · position",
  };
}

type LoanGetter = "coll" | "debt" | "floor" | "owner";
const loanGetter = (
  d: PolarisDeployment,
): Record<LoanGetter, { method: string; summary: string; contract: Provenance["contract"] }> => ({
  coll: {
    method: "loans(id)",
    summary: `${FPETH.symbol} collateral — the loans manager's loans(id) at the latest block, its first field: the ${FPETH.symbol} the loan holds.`,
    contract: manager(d),
  },
  debt: {
    method: "getLoanDebt(id)",
    summary:
      "Debt — the loans manager's getLoanDebt(id) at the latest block: the WETH the loan owes, its shares at the debt per share, with the fees accrued since the last FeesAccrued.",
    contract: manager(d),
  },
  floor: {
    method: "floorPrice()",
    summary: `${FPETH.symbol} at the floor — the bonding curve's floorPrice() at the latest block: the WETH one ${FPETH.symbol} is worth at the floor, which the protocol only raises.`,
    contract: curve(d),
  },
  owner: {
    method: "ownerOf(id)",
    summary: "Holder — the loan NFT's ownerOf(id) at the latest block.",
    contract: { name: "Polaris ReserveLoansNFT", address: d.contracts.core.reserveLoansNft },
  },
});

export function loanLiveProv(d: PolarisDeployment, what: LoanGetter): Provenance {
  const g = loanGetter(d)[what];
  return {
    kind: "chain",
    pclass: what === "floor" ? "oracle" : "state",
    verify: ask(g.method),
    summary: g.summary,
    contract: g.contract,
    via: `${LOAN_VIA} · ${g.method} @ head`,
  };
}

export function loanCostProv(d: PolarisDeployment, debt: string, netBorrowed: string): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: ask("getLoanDebt(id)"),
    summary:
      "Cost so far — the loans manager's getLoanDebt(id) at the latest block less the WETH borrowed net of repayments, summed from the loan's LoanOpened and LoanAdjusted logs: the fees the loan has been charged.",
    contract: manager(d),
    formula: "getLoanDebt(id) − borrowed net of repayments",
    inputs: [
      { label: "getLoanDebt(id), WETH", value: debt, kind: "chain", pclass: "state" },
      { label: "borrowed net of repayments, WETH", value: netBorrowed, kind: "derived", pclass: "indexed" },
    ],
    via: `${LOAN_VIA} @ head`,
  };
}

export function loanAtFloorProv(d: PolarisDeployment, coll: string, floor: string): Provenance {
  return {
    kind: "chain-derived",
    pclass: "oracle",
    verify: ask("loans(id) and floorPrice()"),
    summary: `Collateral at the floor — the loan's ${FPETH.symbol} from loans(id) times the bonding curve's floorPrice(), both at the latest block, in WETH.`,
    contract: curve(d),
    formula: "loans(id).fpCollateral × floorPrice()",
    inputs: [
      { label: `loans(id).fpCollateral, ${FPETH.symbol}`, value: coll, kind: "chain", pclass: "state" },
      { label: "floorPrice(), WETH", value: floor, kind: "chain", pclass: "oracle" },
    ],
    via: `${LOAN_VIA} @ head`,
  };
}

const LOAN_SUM: Record<string, string> = {
  collDeposited: `${FPETH.symbol} deposited — the sum of the loan's LoanOpened fpCollateral and positive LoanAdjusted collChange.`,
  collReturned: `${FPETH.symbol} returned — the sum of the loan's negative LoanAdjusted collChange and its LoanClosed fpCollateralReturned.`,
  borrowed: "WETH borrowed — the sum of the loan's LoanOpened reserveBorrowed and positive LoanAdjusted debtChange.",
  repaid: "WETH repaid — the sum of the loan's negative LoanAdjusted debtChange and its LoanClosed reserveRepaid.",
  collHeld: `${FPETH.symbol} collateral — the loan's ${FPETH.symbol} deposited less returned, summed from its LoanOpened, LoanAdjusted and LoanClosed logs.`,
  debtAtLastTouch:
    "Debt at the last event — the loan's shares after its last event at the FeesAccrued index in force there, rounded up.",
  fees: "Fees at each event — the debt after the loan's last event, its shares at the FeesAccrued index in force there, less the WETH borrowed net of repayments.",
  pendingFee:
    "Fees since the last event — getLoanDebt(id) at the latest block less the debt after the loan's last event: the index's growth on its shares since.",
};

export function loanSumProv(d: PolarisDeployment, what: keyof typeof LOAN_SUM): Provenance {
  return {
    kind: "derived",
    pclass: "indexed",
    summary: LOAN_SUM[what],
    contract: manager(d),
    via: "GET /api/polaris/reserve-loans/timeline",
  };
}

/** A touch's index: the FeesAccrued log in force when it was written. */
export function loanIndexProv(d: PolarisDeployment, txHash: string | null, block: string | null): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    summary:
      "Debt per share at this event — the newDebtPerShare of the last FeesAccrued at or before the event, which the manager logs before the event in the same transaction.",
    contract: manager(d),
    ...(txHash || block ? { source: { ...(block ? { block } : {}), ...(txHash ? { txHash } : {}) } } : {}),
    via: "FeesAccrued.newDebtPerShare",
  };
}

/** One touch's field, from its log. */
export function touchProv(
  d: PolarisDeployment,
  summary: string,
  txHash: string,
  block: string,
  contract: "pool" | "loans",
  market?: PolarisMarket,
): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    summary,
    contract: contract === "pool" && market ? pool(d, market) : manager,
    source: { block, txHash },
  };
}

/** pETH in the market's stablecoin at its price feed, read with the deposit. */
export function spFeedProv(d: PolarisDeployment, market: PolarisMarket): Provenance {
  return {
    kind: "chain",
    pclass: "oracle",
    verify: ask("previewPrice()"),
    summary: `pETH in ${stableOf(market)} — the market's price feed, previewPrice() at the latest block: the price the protocol values pETH at in this market.`,
    contract: { name: `Polaris ${stableOf(market)} PriceFeed`, address: d.contracts.markets[market].priceFeed },
    via: `${SP_VIA} · previewPrice() @ head`,
  };
}

/** Where a listing row's figures come from on the wallet page: the wallet
 *  route's stored row (rails-server mig 529), or the listing route's row the
 *  page's head read took. */
export type PolarisRowVia = "wallet" | "listing";

const ROW_VIA: Record<"loan" | "sp", Record<PolarisRowVia, string>> = {
  loan: {
    wallet: "GET /api/wallet/<address>/positions · card",
    listing: "GET /api/polaris/reserve-loans · wallet",
  },
  sp: {
    wallet: "GET /api/wallet/<address>/positions · card",
    listing: "GET /api/polaris/stability-pool · wallet",
  },
};

const LOAN_ROW: Record<"coll" | "debtAtTouch" | "costAtTouch" | "debtAtIndex" | "costAtIndex", string> = {
  coll: LOAN_SUM.collHeld,
  debtAtTouch: LOAN_SUM.debtAtLastTouch,
  costAtTouch: LOAN_SUM.fees,
  debtAtIndex:
    "Debt at the latest index — the loan's shares at the deployment's latest FeesAccrued newDebtPerShare, rounded up: fees accrued since that log are left out.",
  costAtIndex:
    "Cost so far — the debt at the deployment's latest FeesAccrued index less the WETH borrowed net of repayments, summed from the loan's LoanOpened and LoanAdjusted logs.",
};

/** A Floor Loan's listing-row figure, as the wallet page draws it, at the
 *  block its row states it at. */
export function loanRowProv(
  d: PolarisDeployment,
  what: keyof typeof LOAN_ROW,
  via: PolarisRowVia,
  block?: number,
): Provenance {
  return {
    kind: "derived",
    pclass: "indexed",
    summary: LOAN_ROW[what],
    contract: manager(d),
    via: ROW_VIA.loan[via],
    ...(block != null ? { source: { block } } : {}),
  };
}

/** An Earn Pool deposit's listing-row figure, as the wallet page draws it,
 *  at the block its row states it at. */
export function spRowProv(
  d: PolarisDeployment,
  what: "recorded" | "bcGain" | "stableGain",
  market: PolarisMarket,
  via: PolarisRowVia,
  block?: number,
): Provenance {
  return {
    kind: "derived",
    pclass: "indexed",
    summary: SP_SUM[what](stableOf(market)),
    contract: pool(d, market),
    via: ROW_VIA.sp[via],
    ...(block != null ? { source: { block } } : {}),
  };
}
