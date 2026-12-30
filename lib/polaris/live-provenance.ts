// Provenance vocabulary for the Polaris live reads — the chain overlay's
// sources (/api/chain/polaris/position and /markets). Two lanes:
//
//   • STATE — the cdpManager's own getters at the latest Sepolia block: the
//     recorded slots, the entire-debt/entire-coll figures that add the pending
//     legs, each pending leg, the ICR the contract computes, the rate and
//     mode in force, the MCRs, the totals; the cdpNft's ownerOf; the
//     Earn Pool's depth and P.
//   • ORACLE — the protocol's own price legs: the market's price feed (pETH
//     in the debt unit — what the ICR is judged at), the bonding curve (pETH
//     in ETH) and the medianisers (ETH/USD, XAU/USD). USD on this explorer is
//     always one of these legs or a product of two of them, and the receipt
//     names which.
//
// Every figure is a Sepolia TESTNET figure. The words of a receipt at a price
// say so (./receipt-notes.ts), where a reader would otherwise take it for money.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import type { Provenance, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import { POLARIS_MARKET_CONFIG, type PolarisMarket } from "./asset-catalog";
import { formatExact } from "@/lib/utils/format";
import { priceText } from "@/lib/shared/shown-usd";
import {
  POLARIS_ETH_FALLBACK,
  POLARIS_NO_LIVE,
  POLARIS_XAU_FALLBACK,
  medianiserStateSentence,
  polarisFeedPriceNote,
} from "./price-notes";
import type { MedianiserState } from "./medianiser-state";
import { sumRows } from "@/lib/shared/sum-receipt";
import { POLARIS_CDP_NOTES } from "./receipt-notes";
import type { PolarisAgainstHolding } from "./against-holding";

const LANE_VIA = "GET /api/chain/polaris/position";
/** Where a read names its block: "at block N"; else "at the latest block". */
const readAt = (block?: number | null): string =>
  block != null && block > 0 ? `at block ${block.toLocaleString("en-US")}` : "at the latest block";
const readVia = (block?: number | null): string =>
  block != null && block > 0 ? `block ${block.toLocaleString("en-US")}` : "head";
const BOARD_VIA = "GET /api/chain/polaris/markets";

const stableOf = (market: PolarisMarket): string => POLARIS_MARKET_CONFIG[market].stable.symbol;
const manager = (d: PolarisDeployment, market: PolarisMarket) => ({
  name: `Polaris ${stableOf(market)} CDPManager`,
  address: d.contracts.markets[market].cdpManager,
});
const feed = (d: PolarisDeployment, market: PolarisMarket) => ({
  name: `Polaris ${stableOf(market)} PriceFeed`,
  address: d.contracts.markets[market].priceFeed,
});
const pool = (d: PolarisDeployment, market: PolarisMarket) => ({
  name: `Polaris ${stableOf(market)} StabilityPool`,
  address: d.contracts.markets[market].stabilityPool,
});

const recompute = (method: string): ProvVerify => ({
  kind: "recompute",
  text: `Re-run ${method} against any Sepolia node at the stamped block — the figure is the contract's own answer.`,
});

/** getCDPEntireColl / getCDPEntireDebt — the whole figure, pending legs in. */
export function liveEntireProv(d: PolarisDeployment, what: "coll" | "debt", market: PolarisMarket): Provenance {
  const stable = stableOf(market);
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute(what === "coll" ? "getCDPEntireColl(id)" : "getCDPEntireDebt(id)"),
    words: what === "coll" ? POLARIS_CDP_NOTES.collateral : POLARIS_CDP_NOTES.debt,
    summary:
      what === "coll"
        ? "pETH the position holds NOW — the cdpManager's own getCDPEntireColl(id) at the latest block: the recorded collateral plus every pending leg (the peg stability module (PSM) share and reward pETH accrued since the last event). The identity the contract keeps, and the verifier asserts: entireColl = coll + mintRedeemCollChange + bcTokenGain."
        : `${stable} the position owes NOW — the cdpManager's own getCDPEntireDebt(id) at the latest block: the recorded debt with interest accrued since the last event, the pending peg stability module (PSM) share, and the pending stability gain netted off. The identity the contract keeps: entireDebt = debt + accruedInterest + mintRedeemDebtChange − accruedStables. The getter is signed: when the pending legs clear more than the recorded debt it answers below zero, and the position is owed the difference. Its next event mints that difference in ${stable} to the holder of the position's NFT and writes the debt at zero.`,
    contract: manager(d, market),
    via: `${LANE_VIA} · ${what === "coll" ? "getCDPEntireColl" : "getCDPEntireDebt"}(id) @ head`,
  };
}

export type PolarisPendingLeg =
  | "accruedInterest"
  | "accruedStables"
  | "bcTokenGain"
  | "mintRedeemColl"
  | "mintRedeemDebt";

const PENDING: Record<PolarisPendingLeg, { method: string; words: ReceiptNote; summary: (stable: string) => string }> =
  {
    accruedInterest: {
      method: "getCDPAccruedInterest(id)",
      words: POLARIS_CDP_NOTES.interestPending,
      summary: (s) =>
        `Interest accrued since the last event — the cdpManager's own getCDPAccruedInterest(id) at the latest block: simple accrual at the market's rate on the recorded debt, in ${s}. Pending: it is written into the debt at the position's next event, where it becomes the CDPUpdated's _accruedInterest.`,
    },
    accruedStables: {
      method: "getCDPAccruedStables(id)",
      words: POLARIS_CDP_NOTES.stabilityGainPending,
      summary: (s) =>
        `${s} gain pending against the debt — the cdpManager's own getCDPAccruedStables(id) at the latest block: the position's share of the secondary-rate (Health Rate) interest the market's positions pay, in proportion to its collateral, not yet credited. Applied as a debt reduction at the next event (the CDPUpdated's _stableGain).`,
    },
    bcTokenGain: {
      method: "getCDPBcTokenGain(id)",
      words: POLARIS_CDP_NOTES.rewardPending,
      summary: () =>
        "Reward pETH pending into the collateral — the cdpManager's own getCDPBcTokenGain(id) at the latest block: the position's share, in proportion to its debt, of the pETH the protocol pays out of its fees (bonding-curve swap fees, Floor Loan fees and pETH-to-POLAR conversions, per the Polaris docs), not yet settled. Added to the collateral at the next event (the CDPUpdated's _bcTokenGain).",
    },
    mintRedeemColl: {
      method: "getCDPMintRedeemCollChange(id)",
      words: POLARIS_CDP_NOTES.psmCollateralPending,
      summary: () =>
        "pETH pending from the peg stability module (PSM) — the cdpManager's own getCDPMintRedeemCollChange(id) at the latest block: the position's pro-rata share of collateral the PSM's mints (positive) and redemptions (negative) moved since the last event.",
    },
    mintRedeemDebt: {
      method: "getCDPMintRedeemDebtChange(id)",
      words: POLARIS_CDP_NOTES.psmDebtPending,
      summary: (s) =>
        `${s} of debt pending from the peg stability module (PSM) — the cdpManager's own getCDPMintRedeemDebtChange(id) at the latest block: the position's pro-rata share of debt the PSM's mints (positive) and redemptions (negative) moved since the last event.`,
    },
  };

/** getCDP(id).coll — the collateral as the last touch wrote it. */
export function liveRecordedCollProv(d: PolarisDeployment, market: PolarisMarket): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute("getCDP(id).coll"),
    words: POLARIS_CDP_NOTES.collateralLogged,
    summary:
      "pETH collateral as the position's last event recorded it — the cdpManager's own getCDP(id).coll at the latest block, before the pending legs.",
    contract: manager(d, market),
    via: `${LANE_VIA} · getCDP(id).coll @ head`,
  };
}

/** getCDP(id).debt — the debt as the last touch wrote it, the base the
 *  contract accrues interest on. */
export function liveRecordedDebtProv(d: PolarisDeployment, market: PolarisMarket): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute("getCDP(id).debt"),
    words: POLARIS_CDP_NOTES.debtLogged,
    summary: `${stableOf(market)} debt as the position's last event recorded it — the cdpManager's own getCDP(id).debt at the latest block, before the pending legs. Interest accrues on this figure, so the yearly cost is stated on it.`,
    contract: manager(d, market),
    via: `${LANE_VIA} · getCDP(id).debt @ head`,
  };
}

/** One pending leg — a state read the next touch will write into the ledger. */
export function livePendingProv(d: PolarisDeployment, leg: PolarisPendingLeg, market: PolarisMarket): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute(PENDING[leg].method),
    words: PENDING[leg].words,
    summary: PENDING[leg].summary(stableOf(market)),
    contract: manager(d, market),
    via: `${LANE_VIA} · ${PENDING[leg].method} @ head`,
  };
}

/** The four pending legs netted at the feed in the debt unit — the page's
 *  "Not recorded yet" (lib/polaris/economics.ts `polarisPendingAtFeed`). Each
 *  leg is its own getter, listed in native units with the feed price. */
export function livePendingToSettleProv(
  d: PolarisDeployment,
  market: PolarisMarket,
  legs: {
    accruedInterest: number;
    accruedStables: number;
    bcTokenGain: number;
    mintRedeemCollChange: number;
    mintRedeemDebtChange: number;
  },
  pethInDebt: number,
): Provenance {
  const stable = stableOf(market);
  const leg = (label: string, value: number, note: string) => ({
    label,
    value: formatExact(value),
    kind: "chain" as const,
    pclass: "state" as const,
    note,
  });
  return {
    kind: "chain-derived",
    pclass: "oracle",
    verify: recompute("the five pending getters and previewPrice()"),
    words: POLARIS_CDP_NOTES.pending,
    summary: `What settles into the position at its next event, as one figure in ${stable} at the latest block. The pending stability gain less the pending interest, plus the pending peg stability module (PSM) share (its pETH at the feed less its debt) and the pending reward pETH at the feed. Each leg is the cdpManager's own getter; the netting is computed in the browser.`,
    contract: manager(d, market),
    via: `${LANE_VIA} · pending getters × previewPrice() @ head`,
    formula: `stability gain − interest + (PSM share in pETH × feed price − PSM share in ${stable}) + reward pETH × feed price`,
    inputs: [
      leg("interest", legs.accruedInterest, `${stable}, getCDPAccruedInterest(id), a cost`),
      leg("stability gain", legs.accruedStables, `${stable}, getCDPAccruedStables(id), a credit`),
      leg("PSM share in pETH", legs.mintRedeemCollChange, "getCDPMintRedeemCollChange(id)"),
      leg(`PSM share in ${stable}`, legs.mintRedeemDebtChange, "getCDPMintRedeemDebtChange(id)"),
      leg("reward pETH", legs.bcTokenGain, "getCDPBcTokenGain(id)"),
      {
        label: "feed price",
        value: formatExact(pethInDebt),
        kind: "chain",
        pclass: "oracle",
        note: `pETH in ${stable}, previewPrice() at the latest block`,
      },
    ],
  };
}

/** getICR(id) — the contract's own collateral ratio at its own price. */
export function liveIcrProv(
  d: PolarisDeployment,
  market: PolarisMarket,
  /** The feed's price as read, and its block: the price row's value. */
  price?: { pethInDebt: number; block: number | null } | null,
  /** The entire collateral and debt as read: their rows' values. */
  amounts?: { coll: number; debt: number } | null,
): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute("getICR(id)"),
    words: POLARIS_CDP_NOTES.ratio,
    summary: `Collateral ratio — the cdpManager's own getICR(id) at the latest block: entire collateral × the market's price feed ÷ entire debt, computed by the contract. The protocol judging its own position against MCR, the floor in every mode; the verifier asserts the identity entireColl × price ÷ entireDebt.`,
    contract: manager(d, market),
    via: `${LANE_VIA} · getICR(id) @ head (÷ 1e18)`,
    formula: "entire collateral × price ÷ entire debt",
    inputs: [
      {
        label: "entire collateral",
        ...(amounts ? { value: `${formatExact(amounts.coll)} pETH` } : {}),
        kind: "chain",
        pclass: "state",
        note: "getCDPEntireColl(id)",
      },
      {
        label: "price",
        ...(price ? { value: `${priceText(price.pethInDebt).slice(1)} ${stableOf(market)}` } : {}),
        kind: "chain",
        pclass: "oracle",
        note: price
          ? polarisFeedPriceNote(stableOf(market), price.block)
          : "the market's PriceFeed — pETH in the debt unit",
      },
      {
        label: "entire debt",
        ...(amounts ? { value: `${formatExact(amounts.debt)} ${stableOf(market)}` } : {}),
        kind: "chain",
        pclass: "state",
        note: "getCDPEntireDebt(id)",
      },
    ],
  };
}

/** A yearly rate as a receipt's row states it. */
const yearly = (rate: number): string => `${formatExact(rate * 100)}% a year`;

/** The rate in force — getInterestRate() = primaryRate() + secondaryRate(). */
export function liveRateProv(
  d: PolarisDeployment,
  which: "combined" | "primary" | "secondary",
  market: PolarisMarket,
  board = false,
  /** The two parts as read: the combined rate's rows. */
  parts?: { primary: number | null; secondary: number | null } | null,
): Provenance {
  const part = (rate: number | null | undefined) => (rate != null ? { value: yearly(rate) } : {});
  const method = which === "combined" ? "getInterestRate()" : which === "primary" ? "primaryRate()" : "secondaryRate()";
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute(method),
    words:
      which === "combined"
        ? POLARIS_CDP_NOTES.rate
        : which === "primary"
          ? POLARIS_CDP_NOTES.primaryRate
          : POLARIS_CDP_NOTES.secondaryRate,
    summary:
      which === "combined"
        ? "The interest rate in force on this market's debt — the cdpManager's own getInterestRate() at the latest block, primary + secondary, 1e18 = 100% per year. Algorithmic: no holder chose it, and Polaris governance sets how strongly the primary reacts. Simple accrual on each position's recorded debt since its last event."
        : which === "primary"
          ? "The primary rate — the cdpManager's own primaryRate() at the latest block: the market's set rate, moved by PrimaryRateSet on mints and redemptions at the peg stability module (PSM)."
          : "The secondary rate — the cdpManager's own secondaryRate() at the latest block: the Health Rate, a kinked function of the market's debt-to-reserve ratio: 0.02667 × debt ÷ reserve below the 0.75 kink, steeper above it.",
    contract: manager(d, market),
    via: `${board ? BOARD_VIA : LANE_VIA} · ${method} @ head (÷ 1e18)`,
    ...(which === "combined"
      ? {
          formula: "primary + secondary",
          inputs: [
            { label: "primary", ...part(parts?.primary), kind: "chain", pclass: "state", note: "primaryRate()" },
            { label: "secondary", ...part(parts?.secondary), kind: "chain", pclass: "state", note: "secondaryRate()" },
          ],
        }
      : {}),
  };
}

/**
 * What a year of interest costs at the rate in force — recorded debt × rate.
 *
 * THE BASE IS THE RECORDED DEBT, NOT THE ENTIRE DEBT, and the summary says so
 * because the two differ enough to invite a correction: on usdp/8 a large PSM
 * mint share is pending, so the entire figure ran a quarter above the recorded
 * one when this was written. Recorded is right because it is the base the
 * contract itself accrues on — liveRateProv's own summary above states the
 * rule ("simple accrual on each CDP's recorded debt since its last touch").
 * The pending share joins the recorded debt at the next touch, and the cost
 * rises then; the figure is a projection at today's rate, and the rate is
 * algorithmic and moves.
 *
 * The base is Liquity V2's: the recorded debt times its rate.
 */
export function polarisAnnualCostProv(market: PolarisMarket, read: { debt: number; rate: number }): Provenance {
  const stable = stableOf(market);
  return {
    kind: "derived",
    summary: `Estimated interest for a year at the rate in force — the position's recorded debt times the market's current rate, in ${stable}. A projection at today's rate, computed in the browser: the contract accrues on the recorded debt since the last event and writes the interest in at the next one, the pending peg stability module (PSM) share joins the recorded debt then, and the rate is algorithmic and moves.`,
    words: POLARIS_CDP_NOTES.yearlyInterest,
    formula: "recorded debt × rate",
    inputs: [
      {
        label: "recorded debt",
        value: `${formatExact(read.debt)} ${stable}`,
        kind: "chain",
        pclass: "state",
        note: "getCDP(id).debt at the latest block — the recorded slot, before the pending legs",
      },
      {
        label: "rate",
        value: yearly(read.rate),
        kind: "chain",
        pclass: "state",
        note: "getInterestRate() at the latest block — primary + secondary",
      },
    ],
  };
}

/** MCR() — the minimum collateral ratio, the floor in every mode. In
 *  defensive mode the receipt cites DEFENSIVE_MODE_MCR() as the open gate. */
export function liveMcrProv(
  d: PolarisDeployment,
  defensive: boolean | null,
  market: PolarisMarket,
  board = false,
): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute("MCR()"),
    words: POLARIS_CDP_NOTES.minimumRatio,
    summary: defensive
      ? "The minimum collateral ratio — the cdpManager's own MCR() (115%) at the latest block. A position below it can be liquidated in either mode. While isDefensiveMode() is true, opening a new position needs DEFENSIVE_MODE_MCR() (150%)."
      : "The minimum collateral ratio — the cdpManager's own MCR() (115%) at the latest block. A position below it can be liquidated. In defensive mode, opening a new position needs DEFENSIVE_MODE_MCR() (150%).",
    contract: manager(d, market),
    via: `${board ? BOARD_VIA : LANE_VIA} · MCR() @ head (÷ 1e18)`,
  };
}

/** Where the 115% the liquidation check compares with was read, per market. */
const liquidationRatioNote = (market: PolarisMarket): string =>
  market === "usdp"
    ? "the 115% in the USDp cdpManager's bytecode, where the liquidation check compares the ratio with it; MCR() answers the same at this block"
    : "the GOLDp cdpManager's own MCR(); the bytecode check was read on the USDp market's manager";

/** How far pETH can fall before the ratio reaches the line, and the price at
 *  which it does (lib/polaris/liquidation-line.ts). */
export function liquidationDropProv(
  d: PolarisDeployment,
  what: "drop" | "price",
  market: PolarisMarket,
  read: { icr: number; mcr: number; pethInDebt: number | null; block: number },
): Provenance {
  const stable = stableOf(market);
  const inputs: Provenance["inputs"] = [
    {
      label: "minimum ratio",
      value: `${formatExact(read.mcr * 100)}%`,
      kind: "chain",
      pclass: "state",
      note: liquidationRatioNote(market),
    },
    {
      label: "collateral ratio",
      value: `${formatExact(read.icr * 100)}%`,
      kind: "chain",
      pclass: "state",
      note: "getICR(id): the entire collateral at the market's price ÷ the entire debt, which counts the interest since the last event",
    },
  ];
  return {
    kind: "chain-derived",
    pclass: "oracle",
    verify: recompute("getICR(id) and MCR()"),
    words: what === "drop" ? POLARIS_CDP_NOTES.liquidationDrop : POLARIS_CDP_NOTES.liquidationPrice,
    summary:
      what === "drop"
        ? `Liquidates on a drop of. How far the pETH price can fall from its price ${readAt(read.block)} before the collateral ratio reaches the minimum. The debt keeps building interest, which brings the line closer.`
        : `Liquidates at. The pETH price, in ${stable}, at which the collateral ratio reaches the minimum, with the collateral and the debt as they are ${readAt(read.block)}.`,
    contract: manager(d, market),
    via: `${LANE_VIA} · getICR(id), MCR() @ ${readVia(read.block)}`,
    formula: what === "drop" ? "1 − minimum ratio ÷ collateral ratio" : "price × minimum ratio ÷ collateral ratio",
    inputs:
      what === "price" && read.pethInDebt != null
        ? [
            {
              label: "price",
              value: `${formatExact(read.pethInDebt)} ${stable}`,
              kind: "chain",
              pclass: "oracle",
              note: polarisFeedPriceNote(stable, read.block),
            },
            ...inputs,
          ]
        : inputs,
  };
}

/** DEFENSIVE_MODE_MCR() — what opening a new position needs in defensive mode. */
export function liveDefensiveMcrProv(d: PolarisDeployment, market: PolarisMarket, board = false): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute("DEFENSIVE_MODE_MCR()"),
    words: POLARIS_CDP_NOTES.defensiveMinimum,
    summary:
      "The ratio a new position needs to open in defensive mode — the cdpManager's own DEFENSIVE_MODE_MCR() (150%) at the latest block. The contract checks it on opening only; liquidation stays at MCR() (115%).",
    contract: manager(d, market),
    via: `${board ? BOARD_VIA : LANE_VIA} · DEFENSIVE_MODE_MCR() @ head (÷ 1e18)`,
  };
}

/** isDefensiveMode() — the market's mode. */
export function liveModeProv(d: PolarisDeployment, market: PolarisMarket, board = false): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute("isDefensiveMode()"),
    words: POLARIS_CDP_NOTES.mode,
    summary:
      "Whether the market is in defensive mode — the cdpManager's own isDefensiveMode() at the latest block. On when the reserve-to-debt ratio is below 1.10; until it recovers, borrowing, withdrawing and closing with debt are blocked, and a new position needs DEFENSIVE_MODE_MCR() (150%) to open. Below 1.00 the market is in recovery.",
    contract: manager(d, market),
    via: `${board ? BOARD_VIA : LANE_VIA} · isDefensiveMode() @ head`,
  };
}

/** getReserveToDebtRatio() — the market's reserve backing its debt. */
export function liveReserveRatioProv(d: PolarisDeployment, market: PolarisMarket, board = false): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute("getReserveToDebtRatio()"),
    words: POLARIS_CDP_NOTES.reserveRatio,
    summary:
      "The reserve-to-debt ratio — the cdpManager's own getReserveToDebtRatio() at the latest block, 1e18 = 1.00: the market's reserve against the debt it backs. The defensive-mode threshold is 1.10 and recovery is 1.00, both the contract's own constants.",
    contract: manager(d, market),
    via: `${board ? BOARD_VIA : LANE_VIA} · getReserveToDebtRatio() @ head (÷ 1e18)`,
  };
}

/** ownerOf(id) — the current holder, from the NFT itself. */
export function liveOwnerProv(d: PolarisDeployment, market: PolarisMarket): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute("cdpNft.ownerOf(id)"),
    words: POLARIS_CDP_NOTES.owner,
    summary:
      "The position's current holder — the cdpNft's own ownerOf(id) at the latest block. The position is an NFT, so this is who may act on it now; the index's owner is the last Transfer's recipient, and the two agree on every open position (the verifier asserts it). Reverts once the NFT is burned.",
    contract: { name: `Polaris ${stableOf(market)} CDP NFT`, address: d.contracts.markets[market].cdpNft },
    via: `${LANE_VIA} · ownerOf(id) @ head`,
  };
}

/** getTotalColl() / getTotalDebt() — the market's whole book at head. */
export function liveTotalProv(d: PolarisDeployment, what: "coll" | "debt", market: PolarisMarket): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute(what === "coll" ? "getTotalColl()" : "getTotalDebt()"),
    words: what === "coll" ? POLARIS_CDP_NOTES.marketCollateral : POLARIS_CDP_NOTES.marketDebt,
    summary:
      what === "coll"
        ? "All pETH in the market's positions — the cdpManager's own getTotalColl() at the latest block: the active collateral the manager accounts for, the chain's own figure."
        : `All ${stableOf(market)} owed across the market's positions — the cdpManager's own getTotalDebt() at the latest block: the recorded debt the manager accounts for, before interest pending on each position since its last event.`,
    contract: manager(d, market),
    via: `${BOARD_VIA} · ${what === "coll" ? "getTotalColl" : "getTotalDebt"}() @ head`,
  };
}

/** stabilityPool.getTotalStableTokenDeposits() — the pool's depth. */
export function liveSpDepositsProv(d: PolarisDeployment, market: PolarisMarket): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute("stabilityPool.getTotalStableTokenDeposits()"),
    words: POLARIS_CDP_NOTES.earnPool,
    summary: `${stableOf(market)} deposited in the Earn Pool — the pool's own getTotalStableTokenDeposits() at the latest block: what stands ready to absorb a liquidation's debt in exchange for its collateral.`,
    contract: pool(d, market),
    via: `${BOARD_VIA} · getTotalStableTokenDeposits() @ head`,
  };
}

/** stabilityPool.P() — the pool's running product. */
export function liveSpPProv(d: PolarisDeployment, market: PolarisMarket): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute("stabilityPool.P()"),
    words: POLARIS_CDP_NOTES.earnPoolLeft,
    summary:
      "The Earn Pool's running product P — the pool's own P() at the latest block, 1e36 at deploy: each liquidation the pool absorbs scales it down by the share of deposits consumed, which is how every depositor's compounded deposit is derived. Liquity V2's own mechanism, verbatim. The card states it as the fraction of deploy still standing; the value beside this receipt is the contract's raw integer.",
    contract: pool(d, market),
    via: `${BOARD_VIA} · P() @ head`,
  };
}

// ── the oracle legs ──────────────────────────────────────────────────────────

/** priceFeed.previewPrice() — pETH in the market's debt unit. */
export function livePethInDebtProv(
  d: PolarisDeployment,
  market: PolarisMarket,
  board = false,
  /** The read's block, named on the receipt (ui-jobs 743). */
  block?: number | null,
  /** The medianisers' oracles flagged live (ui-jobs 921). */
  xauState?: MedianiserState | null,
  ethState?: MedianiserState | null,
  /** The price's legs as read: their rows' values. */
  legs?: { curve: number | null; ethUsd: number | null; xauUsd: number | null } | null,
): Provenance {
  const leg = (v: number | null | undefined, unit: "ETH" | "USD") =>
    v != null ? { value: unit === "ETH" ? `${formatExact(v)} ETH` : `$${formatExact(v)}` } : {};
  const stable = stableOf(market);
  return {
    kind: "chain",
    pclass: "oracle",
    verify: recompute("priceFeed.previewPrice()"),
    words: POLARIS_CDP_NOTES.pethPrice,
    summary:
      market === "usdp"
        ? `pETH's price in ${stable} — the market's own PriceFeed ${readAt(block)} (previewPrice(), the view twin of the getPrice() the manager calls): the bonding curve's pETH-in-ETH price × the ETH/USD medianiser. The price the ICR is judged at. The medianiser reads Sepolia oracles.`
        : `pETH's price in ${stable} — the market's own PriceFeed ${readAt(block)} (previewPrice(), the view twin of the getPrice() the manager calls): the bonding curve's pETH-in-ETH price × ETH/USD ÷ XAU/USD, so the unit is troy ounces of gold. The price the ICR is judged at.`,
    contract: feed(d, market),
    via: `${board ? BOARD_VIA : LANE_VIA} · previewPrice() @ ${readVia(block)} (÷ 1e18)`,
    formula: market === "usdp" ? "curve × ETH/USD" : "curve × ETH/USD ÷ XAU/USD",
    inputs: [
      {
        label: "curve",
        ...leg(legs?.curve, "ETH"),
        kind: "chain",
        pclass: "oracle",
        note: "bondingCurve.currentPrice() — pETH in ETH",
      },
      {
        label: "ETH/USD",
        ...leg(legs?.ethUsd, "USD"),
        kind: "chain",
        pclass: "oracle",
        note:
          ethState === "fallback"
            ? `${POLARIS_ETH_FALLBACK}; ${POLARIS_NO_LIVE}`
            : "the ETH/USD medianiser's previewExternalPrice()",
      },
      ...(market === "goldp"
        ? [
            {
              label: "XAU/USD",
              ...leg(legs?.xauUsd, "USD"),
              kind: "chain" as const,
              pclass: "oracle" as const,
              note:
                xauState === "fallback"
                  ? `${POLARIS_XAU_FALLBACK}; ${POLARIS_NO_LIVE}`
                  : "the XAU/USD medianiser's previewExternalPrice()",
            },
          ]
        : []),
    ],
  };
}

/** bondingCurve.currentPrice() — pETH in ETH. */
export function liveCurvePriceProv(d: PolarisDeployment, board = false, block?: number | null): Provenance {
  return {
    kind: "chain",
    pclass: "oracle",
    verify: recompute("bondingCurve.currentPrice()"),
    words: POLARIS_CDP_NOTES.curvePrice,
    summary: `pETH's price in ETH — the bonding curve's own currentPrice() ${readAt(block)}. pETH is minted on the curve against ETH, and this is the curve's spot price for it (1e18 = 1 ETH); the first leg of every price the protocol values pETH at.`,
    contract: { name: "Polaris BondingCurve", address: d.contracts.core.bondingCurve },
    via: `${board ? BOARD_VIA : LANE_VIA} · currentPrice() @ ${readVia(block)} (÷ 1e18)`,
  };
}

/** The same curve price at a past block — a closed CDP's closing row, read by
 *  the oracle-at-block lane. */
export function curvePriceAtBlockProv(d: PolarisDeployment, block: number): Provenance {
  return {
    kind: "chain",
    pclass: "oracle",
    verify: recompute("bondingCurve.currentPrice()"),
    words: POLARIS_CDP_NOTES.curvePriceEnded,
    summary: `pETH's price in ETH — the bonding curve's own currentPrice() at the closing row's block ${block.toLocaleString("en-US")}. pETH is minted on the curve against ETH (1e18 = 1 ETH).`,
    contract: { name: "Polaris BondingCurve", address: d.contracts.core.bondingCurve },
    via: `oracle-at-block lane · currentPrice() @ ${block} (÷ 1e18)`,
  };
}

/** A medianiser's previewExternalPrice() — ETH/USD or XAU/USD. `state` is
 *  the head read's count of its oracles flagged live
 *  (lib/polaris/medianiser-state.ts, ui-jobs 921): the summary states that
 *  count, says which price it answers only when none is flagged live, and
 *  makes no claim when the count is unknown. */
export function liveMedianiserProv(
  d: PolarisDeployment,
  which: "eth" | "xau",
  board = false,
  block?: number | null,
  state?: MedianiserState | null,
): Provenance {
  const slots = state === "fallback" ? " · oracles(0..2).isLive: false, false, false" : "";
  const how = medianiserStateSentence(state) ? ` ${medianiserStateSentence(state)}` : "";
  return {
    kind: "chain",
    pclass: "oracle",
    verify: recompute("medianiser.previewExternalPrice()"),
    words: which === "eth" ? POLARIS_CDP_NOTES.ethPrice : POLARIS_CDP_NOTES.goldPrice,
    summary:
      which === "eth"
        ? `ETH in USD — the ETH/USD medianiser's previewExternalPrice() ${readAt(block)} (the view twin of getExternalPrice()).${how}`
        : `Gold in USD — the XAU/USD medianiser's previewExternalPrice() ${readAt(block)}.${how}`,
    contract:
      which === "eth"
        ? { name: "Polaris ETH/USD Medianiser", address: d.contracts.core.ethUsdMedianiser }
        : { name: "Polaris XAU/USD Medianiser", address: d.contracts.core.xauUsdMedianiser },
    via: `${board ? BOARD_VIA : LANE_VIA} · previewExternalPrice() @ ${readVia(block)} (÷ 1e18)${slots}`,
  };
}

// ── the listing's derived figures ────────────────────────────────────────────
// The listing states an APPROXIMATE ratio: one read of the market board per
// page load (never one per row) priced against each row's last emitted
// figures. The CDP's own page states the contract's getICR(id) instead.

/** coll × the market's feed ÷ debt on the row's last emitted figures. */
export function listingIcrProv(
  d: PolarisDeployment,
  market: PolarisMarket,
  row: { coll: number; debt: number; pethInDebt: number | null },
): Provenance {
  const stable = stableOf(market);
  return {
    kind: "chain-derived",
    pclass: "oracle",
    verify: {
      kind: "recompute",
      text: "Re-run the market's priceFeed.previewPrice() at the stamped block, multiply the position's last emitted collateral by it and divide by its last emitted debt.",
    },
    words: POLARIS_CDP_NOTES.ratioListed,
    summary:
      "Collateral ratio, approximate — the position's last emitted collateral × the market's price feed at the time of the listing read ÷ its last emitted debt. The same formula the cdpManager's getICR computes, but on the last stated figures: interest accrued since the last event and the pending peg stability module (PSM) share are settled only at the position's next event, so the contract's own figure can differ. The position's page states getICR(id).",
    contract: feed(d, market),
    via: `${BOARD_VIA} · last emitted coll × previewPrice() ÷ last emitted debt`,
    formula: "collateral × price ÷ debt",
    inputs: [
      {
        label: "collateral",
        value: `${formatExact(row.coll)} pETH`,
        kind: "chain",
        pclass: "emitted",
        note: "the position's last emitted coll, from the index",
      },
      {
        label: "price",
        ...(row.pethInDebt != null ? { value: `${formatExact(row.pethInDebt)} ${stable}` } : {}),
        kind: "chain",
        pclass: "oracle",
        note: `the market's PriceFeed — pETH in ${stable}`,
      },
      {
        label: "debt",
        value: `${formatExact(row.debt)} ${stable}`,
        kind: "chain",
        pclass: "emitted",
        note: "the position's last emitted debt, from the index",
      },
    ],
  };
}

// ── the holder strip's derived figures ───────────────────────────────────────
// A wallet search states its own positions at a glance above the cards. Two of
// those figures are sums over the wallet's OPEN CDPs — one in a single token
// (pETH is the collateral in both markets), one that had to be priced to be
// summed at all where the wallet borrows in both markets (USDp and GOLDp are
// different units). Both are summed from the rows the page is showing, and both
// carry the same caveat the listing's ratio does: what each CDP has built up
// since its last touch settles only at its next touch and is in none of it, so
// the strip marks both ≈ (ui-jobs 690).

/** The rows of a sum over the wallet's open positions. */
const positionsAdded = (events: number) =>
  sumRows({ events, of: "open positions", within: "each as of its last event" });

/** Σ last emitted coll over the wallet's open CDPs — pETH, one token, as of
 *  each CDP's last touch. */
export function holderCollProv(positions: number): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    verify: {
      kind: "recompute",
      text: "Add the last emitted collateral of each open position the wallet holds — every one of them is on the page under this strip.",
    },
    words: POLARIS_CDP_NOTES.walletCollateral,
    summary:
      "All the pETH the wallet's open positions hold — the sum of each position's last emitted collateral, from the index. pETH is the collateral in both markets, so the legs are one token and the sum is a quantity of it. The reward pETH and peg stability module (PSM) shares built up since each position's last event are not in it; they land on the position at its next event.",
    via: "GET /api/polaris/positions?wallet=… · Σ last emitted coll over the open rows",
    formula: "Σ coll over the wallet's open positions",
    inputs: positionsAdded(positions),
  };
}

/** Σ last emitted debt over the wallet's open CDPs in ONE market — one token,
 *  so the sum is a quantity of it and nothing is converted. */
export function holderDebtSumProv(d: PolarisDeployment, market: PolarisMarket, positions: number): Provenance {
  const stable = stableOf(market);
  return {
    kind: "chain",
    pclass: "emitted",
    verify: {
      kind: "recompute",
      text: `Add the last emitted debt of each open position the wallet holds in the ${stable} market — every one of them is on the page under this strip.`,
    },
    words: POLARIS_CDP_NOTES.walletDebt,
    summary: `${stable} the wallet's open positions owe — the sum of each position's last emitted debt, from the index. The wallet borrows in this market only, so the sum is a quantity of one token and nothing was converted to reach it. The interest, stability gains and peg stability module (PSM) shares built up since each position's last event are not in it; they settle at that position's next event.`,
    contract: manager(d, market),
    via: "GET /api/polaris/positions?wallet=… · Σ last emitted debt over the open rows",
    formula: `Σ debt over the wallet's open ${stable} positions`,
    inputs: positionsAdded(positions),
  };
}

/** "Against holding pETH" (ui-jobs 695): the position's quantities now and
 *  over its life, against the pETH it deposited, its debt side converted at
 *  the feed now. Each term is an operand row with its source. */
export function againstHoldingProv(d: PolarisDeployment, r: PolarisAgainstHolding, market: PolarisMarket): Provenance {
  const stable = stableOf(market);
  const at = `at block ${r.feed.block.toLocaleString("en-US")}`;
  const lifetime = (what: string, leg: string): string =>
    `${what}, the holder's ${leg} summed over the position's ${r.touches} ${r.touches === 1 ? "event" : "events"}`;
  const surplusRows = [
    ...(r.surplusClaimed > 0
      ? [
          {
            label: "surplus claimed",
            value: formatExact(r.surplusClaimed),
            kind: "chain" as const,
            pclass: "indexed" as const,
            note: "a liquidation's collateral surplus the owner has claimed from the CollSurplusPool",
          },
        ]
      : []),
    ...(r.surplusOwed > 0
      ? [
          {
            label: "surplus to claim",
            value: formatExact(r.surplusOwed),
            kind: "chain" as const,
            pclass: "indexed" as const,
            note: "a liquidation's collateral surplus still in the CollSurplusPool, owed to the owner and counted as held",
          },
        ]
      : []),
    ...(r.surplusUnread > 0
      ? [
          {
            label: "surplus, claim not read",
            value: formatExact(r.surplusUnread),
            kind: "chain" as const,
            pclass: "indexed" as const,
            note: "a liquidation's collateral surplus credited to the owner in the CollSurplusPool; whether it was claimed has not been read, and the figure counts it as the owner's either way",
          },
        ]
      : []),
  ];
  return {
    kind: "derived",
    pclass: "oracle",
    summary:
      `Against holding pETH. What the position comes to in pETH, set against keeping the pETH it deposited: the pETH ` +
      `it holds now, withdrew and was left as surplus, less any gas compensation escrow a liquidation paid to the ` +
      `liquidator and the pETH deposited, plus the ${stable} it borrowed and the ${stable} minted to the holder where a debt went below zero, less ` +
      `the ${stable} it repaid and owes now, converted to pETH at the market's price feed ${at}. Interest, stability ` +
      `gains, reward pETH and peg stability module (PSM) shares are in the collateral and debt now. A debt below zero counts as the ${stable} ` +
      `the next event mints to the holder, as the chain shows on USDp position 2736 at block 11,706,332; the docs ` +
      `say the pAsset is minted to settle it and do not name who receives it.`,
    words: POLARIS_CDP_NOTES.againstHolding,
    // Each term is a row below; the surplus, the escrow and the minted debt only where the position has them.
    formula: `(${[
      "collateral now",
      "+ pETH withdrawn",
      ...surplusRows.map((row) => `+ ${row.label}`),
      ...(r.escrowLost > 0 ? ["− gas compensation escrow lost"] : []),
      "− pETH deposited",
    ].join(" ")}) + (${[
      `${stable} borrowed`,
      ...(r.settled > 0 ? [`+ ${stable} minted to the holder`] : []),
      `− ${stable} repaid`,
      "− debt now",
    ].join(" ")}) ÷ pETH in ${stable} now`,
    contract: feed(d, market),
    inputs: [
      {
        label: "collateral now",
        value: formatExact(r.collNow),
        kind: "chain",
        pclass: "state",
        note: r.closed ? "the position is closed, so it holds none" : `getCDPEntireColl(id) ${at}`,
      },
      {
        label: "pETH withdrawn",
        value: formatExact(r.withdrawn),
        kind: "chain",
        pclass: "indexed",
        note: lifetime("CDPUpdated", "negative collChange"),
      },
      ...surplusRows,
      ...(r.escrowLost > 0
        ? [
            {
              label: "gas compensation escrow lost",
              value: formatExact(r.escrowLost),
              kind: "chain" as const,
              pclass: "indexed" as const,
              note: "the LiquidationGasComp log's _flatComp: the escrow held since the open, paid to the liquidator",
            },
          ]
        : []),
      {
        label: "pETH deposited",
        value: formatExact(r.deposited),
        kind: "chain",
        pclass: "indexed",
        note: lifetime("CDPUpdated", "positive collChange"),
      },
      {
        label: `${stable} borrowed`,
        value: formatExact(r.borrowed),
        kind: "chain",
        pclass: "indexed",
        note: lifetime("CDPUpdated", "positive debtChange"),
      },
      {
        label: `${stable} repaid`,
        value: formatExact(r.repaid),
        kind: "chain",
        pclass: "indexed",
        note: lifetime("CDPUpdated", "negative debtChange"),
      },
      ...(r.settled > 0
        ? [
            {
              label: `${stable} minted to the holder`,
              value: formatExact(r.settled),
              kind: "chain" as const,
              pclass: "indexed" as const,
              note: lifetime("CDPUpdated", "_stablesMintedToEnsureZeroDebt"),
            },
          ]
        : []),
      {
        label: "debt now",
        value: formatExact(r.debtNow),
        kind: "chain",
        pclass: "state",
        note: r.closed
          ? "the position is closed, so it owes none"
          : r.debtNow < 0
            ? `getCDPEntireDebt(id) ${at}, below zero: the ${stable} the next event mints to the holder`
            : `getCDPEntireDebt(id) ${at}`,
      },
      {
        label: `pETH in ${stable} now`,
        value: formatExact(r.feed.pethInDebt),
        kind: "chain",
        pclass: "oracle",
        note: `the market's price feed, previewPrice() ${at}`,
        contract: feed(d, market),
      },
    ],
    source: { block: r.feed.block },
  };
}

/** The figure as a share of the pETH deposited. */
export function againstHoldingShareProv(r: PolarisAgainstHolding): Provenance {
  return {
    kind: "derived",
    pclass: "oracle",
    summary:
      "Share of pETH deposited. The gain against holding pETH divided by the pETH the holder deposited over the position's life.",
    words: POLARIS_CDP_NOTES.againstHoldingShare,
    formula: "gain against holding pETH ÷ pETH deposited",
    inputs: [
      { label: "gain against holding pETH", value: formatExact(r.gain), kind: "derived" },
      { label: "pETH deposited", value: formatExact(r.deposited), kind: "chain", pclass: "indexed" },
    ],
    source: { block: r.feed.block },
  };
}
