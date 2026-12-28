// The Alchemix "?" modals: one per act, the way Liquity V2 has one per
// operation, each true of any position on any line (rails-ops
// standards/detail-page-anatomy.md, "The disclosure ladder", T4).
// ----------------------------------------------------------------------------
// WHAT IS SAID HERE IS WHAT RAILS-OPS AND THE CHAIN VERIFY. The links go to
// Alchemix's own documentation for further reading, chosen and checked on
// 2026-09-27; nothing in the copy is taken from those pages. Where a page
// says something rails-ops does not, the copy stays with rails-ops.
//
// A figure about one position belongs at T2 or T3, never here.

import type { LearnMoreContent, LearnMoreLink } from "@/components/shared/learn-more-modal";
import { feePercent, protocolFeeNow, type ProtocolFeeStep } from "@/lib/alchemix/protocol-fee";
import { ALCHEMIX_V2_DOCS } from "@/lib/alchemix/transmuter-words";

const DOCS = "https://docs.alchemix.fi";

export const ALCHEMIX_DOCS = {
  selfRepayingLoans: { label: "Self-repaying loans", url: `${DOCS}/user/concepts/self-repaying-loans` },
  takeALoan: { label: "Take a loan", url: `${DOCS}/user/tutorials/borrowing-in-alchemix` },
  myt: { label: "The Mix-Yield Token (MYT)", url: `${DOCS}/user/concepts/myt-and-yield` },
  alAssets: { label: "alAssets", url: `${DOCS}/user/concepts/alAssets` },
  repay: { label: "Repay a loan", url: `${DOCS}/user/tutorials/repay-loan` },
  selfLiquidate: {
    label: "Flash repay or self-liquidation",
    url: `${DOCS}/user/borrow/repay#flash-repay`,
  },
  withdraw: { label: "Withdraw", url: `${DOCS}/user/tutorials/withdraw` },
  liquidations: { label: "Liquidations", url: `${DOCS}/user/concepts/liquidations` },
  borrowerFee: {
    label: "Fees: the borrower redemption fee",
    url: `${DOCS}/user/protocol/fees#borrower-redemption-fee`,
  },
  liquidatorFee: { label: "Fees: the liquidator fee", url: `${DOCS}/user/protocol/fees#liquidator-fee` },
  fees: { label: "Fees", url: `${DOCS}/user/concepts/fees` },
  transmuter: { label: "The Transmuter", url: `${DOCS}/user/concepts/transmuter` },
  redemptionRate: { label: "Redemption rate", url: `${DOCS}/user/concepts/redemption-rate` },
  transmuterFlow: {
    label: "The Transmuter: how transmutations flow",
    url: `${DOCS}/user/earn/transmuter#how-transmutations-flow`,
  },
  redemptionFlow: {
    label: "Redemption rate: how it works",
    url: `${DOCS}/user/borrow/redemption-rate#how-it-works`,
  },
  router: { label: "The AlchemistRouter contract", url: `${DOCS}/dev/alchemist/alchemist-router-contract` },
  positionNft: { label: "The position NFT contract", url: `${DOCS}/dev/alchemist/alchemist-v3-position-contract` },
  v3Migration: { label: "The V2 to V3 migration", url: `${DOCS}/user/v3-migration` },
  contractsEthereum: { label: "Contract addresses on Ethereum", url: `${DOCS}/dev/contracts/ethereum` },
  contractsBase: { label: "Contract addresses on Base", url: `${DOCS}/dev/contracts/base` },
  fixedYield: { label: "Fixed Yield (the app's Transmuter page)", url: `${DOCS}/user/tutorials/redeem-alassets` },
  v2Alchemist: { label: "Alchemix V2: the Alchemist", url: `${ALCHEMIX_V2_DOCS}/alchemix-ecosystem/alchemist` },
} satisfies Record<string, LearnMoreLink>;

// ── The shared core ─────────────────────────────────────────────────────────
// Three facts every act on a position moves or is checked against. Each
// per-act modal takes the ones its act touches.

const CORE_COLLATERAL = {
  bold: "Collateral",
  text: "vault shares: mixUSDC is a vault over USDC, mixWETH one over WETH. The position holds the shares, and what they are worth in the asset underneath moves with the vault's share price, which can fall as well as rise.",
};

const CORE_EARMARKED = {
  bold: "Earmarked debt",
  text: "set aside to be repaid by redemptions: the part of the debt the Transmuter has claimed as its depositors' deposits matured. It grows block by block. A redemption clears it, and so does the holder repaying with vault shares (the earmarked part is paid first, with the market's redemption fee) or closing the position with its collateral.",
};

const CORE_LTV = {
  bold: "LTV",
  text: "the debt divided by the collateral in the asset underneath, with one synthetic counted as one unit of that asset. Minting and withdrawing must leave it below the market's max LTV. At the market's liquidation threshold or above, anyone can liquidate the position.",
};

const CORE_NO_INTEREST = {
  bold: "Interest",
  text: "none accrues on the debt. It changes only when the holder mints, burns or repays, or when a redemption clears part of it.",
};

const CORE_ROUTER = {
  bold: "The router",
  text: "a contract on each market that can do several steps for the holder in one transaction. The position NFT can pass through it and come back inside that transaction, and nobody's ownership changes.",
};

// ── One modal per act ───────────────────────────────────────────────────────

const OPENING =
  "An Alchemix position is opened by depositing vault shares into the market's Alchemist, which mints an NFT that is the position.";

/** An opening that deposited and minted nothing. */
export const ALCHEMIX_OPEN_DEPOSIT: LearnMoreContent = {
  title: "Opening a position",
  intro: `${OPENING} A position opened this way starts with collateral and no debt; minting against it comes later.`,
  detailsHeading: "Key concepts",
  details: [CORE_COLLATERAL, CORE_LTV, CORE_ROUTER],
  links: [ALCHEMIX_DOCS.selfRepayingLoans, ALCHEMIX_DOCS.takeALoan, ALCHEMIX_DOCS.myt, ALCHEMIX_DOCS.router],
};

/** An opening that also minted in the same transaction. */
export const ALCHEMIX_OPEN_MINT: LearnMoreContent = {
  title: "Opening a position and minting",
  intro: `${OPENING} The same transaction can also mint the market's synthetic against that deposit, so the position starts with a debt as well as collateral. The debt is the synthetic minted, one for one, and the Alchemist refuses a mint beyond what the market's max LTV allows.`,
  detailsHeading: "Key concepts",
  details: [CORE_COLLATERAL, CORE_LTV, CORE_NO_INTEREST, CORE_ROUTER],
  links: [ALCHEMIX_DOCS.takeALoan, ALCHEMIX_DOCS.selfRepayingLoans, ALCHEMIX_DOCS.myt, ALCHEMIX_DOCS.router],
};

/** A deposit into a position that already exists, with nothing else moved. */
export const ALCHEMIX_DEPOSIT: LearnMoreContent = {
  title: "Depositing collateral",
  intro:
    "A deposit adds vault shares to a position that already exists. It moves the collateral only; the debt stays where it was, so the LTV falls.",
  detailsHeading: "Key concepts",
  details: [CORE_COLLATERAL, CORE_LTV, CORE_ROUTER],
  links: [ALCHEMIX_DOCS.takeALoan, ALCHEMIX_DOCS.myt, ALCHEMIX_DOCS.router],
};

/** A deposit and a mint in one transaction, on a position that already exists. */
export const ALCHEMIX_DEPOSIT_MINT: LearnMoreContent = {
  title: "Depositing and minting in one step",
  intro:
    "A holder can add vault shares and mint the market's synthetic against them in one transaction. The collateral rises by the shares deposited and the debt by the synthetic minted, one for one. The Alchemist checks the LTV once both have landed and refuses a mint beyond what the market's max LTV allows, so a holder minting as much as the deposit allows ends each step at about that max LTV.",
  detailsHeading: "Key concepts",
  details: [CORE_COLLATERAL, CORE_LTV, CORE_NO_INTEREST, CORE_ROUTER],
  links: [ALCHEMIX_DOCS.takeALoan, ALCHEMIX_DOCS.alAssets, ALCHEMIX_DOCS.myt, ALCHEMIX_DOCS.router],
};

export const ALCHEMIX_MINT: LearnMoreContent = {
  title: "Minting debt",
  intro:
    "Minting draws the market's synthetic (alUSD, alETH or alUSDb) against the position's collateral, and adds the amount minted to the debt one for one. The synthetic goes to an address the holder names.",
  detailsHeading: "Key concepts",
  details: [CORE_LTV, CORE_NO_INTEREST, CORE_EARMARKED],
  links: [ALCHEMIX_DOCS.takeALoan, ALCHEMIX_DOCS.alAssets, ALCHEMIX_DOCS.selfRepayingLoans],
};

export const ALCHEMIX_BURN_REPAY: LearnMoreContent = {
  title: "Paying debt down",
  intro:
    "Debt can be paid down at any time, in two ways. A burn returns the synthetic, one for one against the debt. A repay pays with vault shares instead.",
  detailsHeading: "Key concepts",
  details: [
    {
      bold: "Burn",
      text: "takes the synthetic out of circulation and lowers the debt by the same amount. The collateral does not move.",
    },
    CORE_EARMARKED,
    {
      bold: "Repay",
      text: `pays the debt with vault shares. Each share counts at its value in the asset underneath at that block, one synthetic per unit, and the market keeps its redemption fee, where one is charged, in shares on the part that pays off earmarked debt.`,
    },
  ],
  links: [ALCHEMIX_DOCS.repay, ALCHEMIX_DOCS.borrowerFee, ALCHEMIX_DOCS.transmuterFlow],
};

export const ALCHEMIX_WITHDRAW: LearnMoreContent = {
  title: "Withdrawing collateral",
  intro:
    "A withdrawal takes vault shares out of the position to an address the holder names. The debt does not move, so the LTV rises, and the Alchemist refuses a withdrawal that would not leave it below the market's max LTV.",
  detailsHeading: "Key concepts",
  details: [CORE_LTV, CORE_ROUTER, CORE_COLLATERAL],
  links: [ALCHEMIX_DOCS.withdraw, ALCHEMIX_DOCS.router, ALCHEMIX_DOCS.liquidations],
};

export const ALCHEMIX_SELF_LIQUIDATE: LearnMoreContent = {
  title: "Closing a position with its collateral",
  intro:
    "The holder can close a position in one step without bringing the synthetic back: the position's vault shares pay off all of its debt, and the collateral left over goes to an address the holder names. Alchemix calls this a self-liquidation. The holder chooses it, so no liquidator takes part.",
  detailsHeading: "What the close does",
  details: [
    {
      bold: "Earmarked debt",
      text: "set aside to be repaid by redemptions. It is paid first, as a force repay in the same transaction, whose event states the shares used and the fee.",
    },
    {
      bold: "The fee",
      text: `is the market's redemption fee, where one is charged, on those earmarked shares, paid to Alchemix's protocol fee receiver. The rest of the debt is paid without a fee.`,
    },
    {
      bold: "Shares used",
      text: "are in the close's own event, which counts every share that paid debt, the earmarked part included.",
    },
    {
      bold: "Collateral returned",
      text: "is what is left once the debt is paid. No event states it: the card measures it from the reading before the close.",
    },
    { bold: "Debt and collateral after", text: "are both zero: the position is closed." },
  ],
  links: [ALCHEMIX_DOCS.selfLiquidate, ALCHEMIX_DOCS.router, ALCHEMIX_DOCS.borrowerFee],
};

/** The protocol's central idea, the one a reader has to own to read an
 *  Alchemix timeline: Transmuter deposits maturing are what earmark debt and
 *  what redemptions clear. Opened from every redemption card. */
export const ALCHEMIX_HOW_IT_WORKS: LearnMoreContent = {
  title: "How Alchemix repays a loan",
  intro:
    "Every Alchemix market has two halves. The Alchemist holds borrowers' positions: vault shares in, a synthetic token such as alUSD out. The Transmuter takes that synthetic back from anyone who holds it and, over time, turns it into the vault shares borrowers put up. The second half is what repays the first.",
  stepsHeading: "How a redemption happens",
  steps: [
    "Someone holding alUSD deposits it in the market's Transmuter, where it vests over a term measured in blocks.",
    "As those deposits vest, the Alchemist earmarks a matching amount of debt across every open position on the market, in proportion to each position's unearmarked debt. That is each position's Earmarked debt figure, and it grows block by block.",
    `When a depositor claims, the Transmuter redeems: every open position's earmarked debt is cleared by the same ratio, and the Alchemist takes collateral for it. Vault shares worth one unit of the asset underneath (USDC, or WETH on alETH) for each unit of debt cleared go to the Transmuter, and the market's redemption fee, where one is charged, on top of those shares goes to Alchemix's protocol fee receiver.`,
    "The Transmuter pays the depositor in those vault shares (mixUSDC on the alUSD market) for the part of the deposit that has vested, one unit of the asset underneath for each alUSD, and returns the rest as alUSD.",
  ],
  // The depositor's side, which a borrower reading a redemption also needs: a
  // claim can come before maturity, and what that costs.
  extraParagraphs: [
    "A deposit vests a little every block, in equal parts from the block it is made to its maturity block. The depositor can claim at any time. A claim before maturity pays out only the part whose blocks have passed, returns the rest as alUSD and charges an early exit fee on that rest. To vest the rest, the depositor deposits it again and waits a new full term.",
  ],
  detailsHeading: "What it means for a borrower",
  details: [
    {
      bold: "The loan is repaid over time without the holder acting.",
      text: `Each redemption lowers the debt by what it clears and the collateral by that much plus the market's redemption fee, where one is charged, so the position's collateral less its debt falls by about that fee each time. Each redemption card states the difference for that position as its net and the fee inside it.`,
    },
    {
      bold: "The vault's share price decides what is left over.",
      text: "A rising share price grows the collateral while the debt stays put. A share price can also fall, and then the collateral shrinks.",
    },
    {
      bold: "A redemption row is the market's event.",
      text: "It names no position. The explorer reads each position before and after it to state what it cleared and took from that one.",
    },
    {
      bold: "The holder can still repay directly",
      text: "by burning the synthetic or repaying with vault shares, or close out with a self-liquidation, which pays the debt from the collateral.",
    },
    {
      bold: "A position that falls too low can be liquidated by anyone.",
      text: "Its LTV is the debt divided by the collateral in the asset underneath, with one synthetic counted as one unit of that asset. Minting more or withdrawing must leave it below the market's max LTV. If a falling share price takes it to the market's liquidation threshold or above, anyone can liquidate the position: the Alchemist uses its collateral to repay debt until the LTV is back below the max LTV, and pays the liquidator 1.5% of the collateral above the debt, in shares from the position. Where the collateral no longer covers the debt, or the whole market is below its global minimum collateralization, the entire debt is cleared from the collateral and the liquidator's fee, 1.5% of the debt, comes from the market's fee vault in the asset underneath. The position card states the max LTV and the liquidation threshold, read from the Alchemist.",
    },
  ],
  links: [
    ALCHEMIX_DOCS.selfRepayingLoans,
    ALCHEMIX_DOCS.transmuter,
    ALCHEMIX_DOCS.redemptionRate,
    ALCHEMIX_DOCS.borrowerFee,
    ALCHEMIX_DOCS.liquidations,
  ],
};

export const ALCHEMIX_LIQUIDATION: LearnMoreContent = {
  title: "When a position is liquidated",
  intro:
    "A position whose LTV reaches the market's liquidation threshold or rises above it can be liquidated by anyone: shares are taken from it and put against the debt, and the liquidator is paid a fee.",
  detailsHeading: "What the event states",
  details: [
    { bold: "Shares taken", text: "are in the log, so they are shown." },
    { bold: "Debt cleared", text: "shows in the card's before and after figures." },
    {
      bold: "The fee",
      text: "is 1.5% of the collateral above the debt, paid to the liquidator in shares from the position. Where the collateral no longer covers the debt, or the whole market is below its global minimum collateralization, the entire debt is cleared and the fee, 1.5% of the debt, is paid in the asset underneath from the market's fee vault. If the vault holds less, a fee shortfall event records what was owed and what was paid.",
    },
  ],
  links: [ALCHEMIX_DOCS.liquidations, ALCHEMIX_DOCS.liquidatorFee],
};

export const ALCHEMIX_LINE_WIDE: LearnMoreContent = {
  title: "Events that belong to the whole market",
  intro:
    "Some events on this timeline name no position at all. They are here because they fell inside this position's life, and the holder did none of them.",
  detailsHeading: "The kinds",
  details: [
    {
      bold: "Redemption",
      text: `clears every open position's earmarked debt on the market at once, by one ratio, and takes shares from each one's collateral: shares worth the debt cleared for the Transmuter, and the market's redemption fee, where one is charged, on top for Alchemix's protocol fee receiver.`,
    },
    {
      bold: "Batch liquidation",
      text: "carries the list of positions as a single hash, so which ones were in it cannot be recovered.",
    },
    { bold: "Fee shortfall", text: "records a liquidator being paid less than they were owed." },
  ],
  links: [ALCHEMIX_DOCS.redemptionFlow, ALCHEMIX_DOCS.liquidations],
};

export const ALCHEMIX_CUSTODY: LearnMoreContent = {
  title: "The position is a token that can be sold",
  intro:
    "An Alchemix position is an NFT. It can change hands at any time without the debt or the collateral moving, and without the position closing.",
  extraParagraphs: [
    "So the address holding it today need not be the address that opened it, or the address that did any of what is on this page. Each event says who acted in it.",
  ],
  links: [ALCHEMIX_DOCS.positionNft],
};

/** The position card's "?": what its figures are and how to read the
 *  timeline under it, true of any position on any line. Liquity V2's
 *  `liquityPositionContent` ("About This Position") is the model; this
 *  position's own figures are in the card's Explanation pane. `infoHref` is
 *  the explorer's Info page, where the earmarked entry sends the reader for
 *  the whole repayment cycle. */
export function alchemixPositionContent(status: string, infoHref: string): LearnMoreContent {
  return {
    title: "About this position",
    intro:
      status === "closed"
        ? "An Alchemix position is an NFT holding vault shares as collateral against a debt in the market's synthetic. This one has closed: its debt and collateral are zero, and the timeline below is its whole life."
        : "An Alchemix position is an NFT holding vault shares as collateral against a debt in the market's synthetic. No interest accrues on the debt, and the market's redemptions pay it down over time from the collateral.",
    detailsHeading: "Key concepts",
    details: [
      {
        bold: "Collateral",
        text: "vault shares. mixUSDC is a Morpho Vault V2 over USDC, and mixWETH one over WETH: the vault spreads what is deposited in it across several lending strategies, and what they earn or lose moves its share price, which can fall as well as rise. The card leads with the shares' value in the asset underneath; every Collateral figure on an event card is the share count.",
      },
      {
        bold: "The debt",
        text: "is owed in the market's synthetic (alUSD, alETH or alUSDb), a token the position minted against its collateral. Alchemix counts one synthetic as one unit of the asset underneath.",
      },
      {
        bold: "Earmarked debt",
        text: `set aside to be repaid by redemptions: the part of the debt the market's Transmuter has claimed. Holders of the synthetic deposit it in the Transmuter, and as those deposits vest the Alchemist earmarks a matching amount of debt across every open position on the market, in proportion to each position's unearmarked debt. The figure grows block by block, so a reading holds at its block. A redemption clears earmarked debt and takes vault shares worth it from the collateral, plus the market's redemption fee, where one is charged. The holder can also clear it: a repay with vault shares pays the earmarked part first, with the same fee, and closing the position with its collateral pays all of it. The explorer's Info page, linked below, walks through the whole cycle.`,
      },
      {
        bold: "LTV",
        text: "the debt divided by the collateral in the asset underneath, with one synthetic counted as one unit of that asset. Minting more or withdrawing must leave it below the market's max LTV.",
      },
      {
        bold: "What can bring a liquidation",
        text: "only the vault's share price. Debt and collateral are both counted in the asset underneath, so that asset's dollar price does not move the LTV; a fall in the share price can take a position to its liquidation threshold.",
      },
      {
        bold: "Liquidation",
        text: "at the market's liquidation threshold or above, anyone can liquidate the position. The Alchemist uses its collateral to repay debt until the LTV is back below the max LTV, and pays the liquidator 1.5% of the collateral above the debt, in shares from the position. Where the collateral no longer covers the debt, or the whole market is below its global minimum collateralization, the entire debt is cleared from the collateral and the liquidator's fee, 1.5% of the debt, comes from the market's fee vault in the asset underneath.",
      },
      {
        bold: "Before and after on an event card",
        text: "each card shows debt, collateral and earmarked debt before and after it. The after figures are the reading at the card's block, and the before figures the reading at the previous card's block.",
      },
      {
        bold: "The position NFT",
        text: "the position is a token that can be sold. It can change hands without the debt or the collateral moving and without closing, so the address shown as its holder is who holds it now and need not be who did any of what is on the timeline. Each event says who acted in it.",
      },
    ],
    links: [
      { label: "How Alchemix works, on this explorer's Info page", url: infoHref },
      ALCHEMIX_DOCS.selfRepayingLoans,
      ALCHEMIX_DOCS.myt,
      ALCHEMIX_DOCS.alAssets,
      ALCHEMIX_DOCS.transmuter,
      ALCHEMIX_DOCS.liquidations,
      ALCHEMIX_DOCS.liquidatorFee,
      ALCHEMIX_DOCS.positionNft,
    ],
  };
}

/** The Lifetime flows "?": what the bars and the line add up, in which unit,
 *  and what they leave out. */
/** The market's redemption fee now, and where it was read. */
function feeWords(fee: ProtocolFeeStep | null): string {
  if (!fee) return "The market's redemption fee was not read.";
  const read = `read from the Alchemist at block ${fee.lastRead.block.toLocaleString("en-US")} on ${fee.lastRead.date}`;
  return fee.bps === 0
    ? `This market charges no redemption fee now, ${read}.`
    : `This market's redemption fee is ${feePercent(fee.bps)} of the shares a redemption takes, ${read}.`;
}

export const alchemixLifetimeFlows = (chainId: number, lineKey: string): LearnMoreContent => ({
  title: "About the lifetime flows",
  intro:
    "The bars add up every event of this position over its whole life, and the line under them draws what it held and owed at the end of each day. Every figure is in the asset under the vault (USDC or WETH): the collateral at the vault's share price, each unit of the synthetic owed counted as one unit of that asset, as the Alchemist counts it. No dollar figure is used.",
  stepsHeading: "How it's built:",
  steps: [
    "Collateral: deposited, less withdrawn, put against earmarked debt, taken as repay fees, taken by the market's redemptions, used to pay the debt at a close or returned at a close, each at the share price of its block, plus the change in that share price since (Share price move), is what the position holds.",
    "Debt: minted, less burned, repaid, repaid from the collateral, cleared by the market's redemptions and paid off at a close, is what the position owes.",
    "The held and owed figures on each day are the getCDP reading in force, never a sum of the events.",
  ],
  detailsHeading: "Key concepts:",
  details: [
    {
      bold: "Redemptions",
      text: `a redemption belongs to the whole market and names no position. It clears part of each position's debt and takes collateral worth that much, plus the market's redemption fee where it charges one. What one position lost is the difference of the readings either side of it. ${feeWords(protocolFeeNow(chainId, lineKey))}`,
    },
    {
      bold: "Repays",
      text: "the shares a repay pays with come from the caller's wallet, so they are not drawn; only the redemption fee on the earmarked part leaves the collateral.",
    },
    {
      bold: "LTV",
      text: "the chart can draw the debt over the collateral against the liquidation threshold. The threshold is read at the block of the last event on each of the latest 60 days with events, and held from one read to the next. The days before the first read take its threshold, dotted.",
    },
    {
      bold: "Liquidation",
      text: "at the liquidation threshold anyone can liquidate, and it costs 1.5% of the collateral above the debt. The collateral repays debt until the LTV is back below the max LTV. Where it no longer covers the debt, or the whole market is below its minimum collateralization, all the debt is cleared from it.",
    },
    {
      bold: "Yield and interest",
      text: "the vault's yield raises what one of its shares is worth, and with it the collateral's worth. No interest accrues on an Alchemix debt, so no carrying cost is drawn.",
    },
  ],
  links: [ALCHEMIX_DOCS.selfRepayingLoans, ALCHEMIX_DOCS.transmuter, ALCHEMIX_DOCS.fees],
});

/** The one modal a V2 row carries on a V3 position's timeline. */
export const ALCHEMIX_V2: LearnMoreContent = {
  title: "Alchemix V2 events",
  intro:
    "Alchemix V2 is the version that ran before V3. Its positions were migrated to V3 in April 2026. Where a V2 account was carried into a V3 position, the V3 position's page shows the V2 events for context and adds no V2 figure to its own: they are one obligation at two points in time.",
  detailsHeading: "What a V2 event records",
  details: [
    {
      bold: "The amount it moved",
      text: "collateral deposited or withdrawn (a withdrawal in the yield token's shares), synthetic minted or burned, or the asset repaid.",
    },
    {
      bold: "The debt it cleared",
      text: "on a Repay or a Liquidate, where the log carries it. Logs from before 11 May 2022 do not.",
    },
    {
      bold: "A V2 Liquidate",
      text: "is what Alchemix's V2 docs call a self-liquidation: it uses the account's collateral to repay its debt. Only the holder could start one; by those docs, \"A user's collateral will never be liquidated unless they do it themselves\".",
    },
    {
      bold: "The account's figures",
      text: "are the migration's snapshot, read once from the paused contracts.",
    },
  ],
  links: [ALCHEMIX_DOCS.v3Migration, ALCHEMIX_DOCS.v2Alchemist],
};

/** The "?" on a Transmuter position's event. */
export const ALCHEMIX_TRANSMUTER: LearnMoreContent = {
  title: "How the Transmuter works",
  intro:
    "The Transmuter takes an alAsset and pays it out in vault shares over a fixed term, the Transmutation Time. A deposit opens a position, held as an NFT, that vests a little every block until it matures.",
  detailsHeading: "Key concepts:",
  details: [
    {
      bold: "Deposit",
      text: "the alAsset sent in when the position opens. The Transmuter holds it until the claim.",
    },
    {
      bold: "Maturity",
      text: "the block by which the whole deposit has vested. Before it, only the part of the term that has passed has vested.",
    },
    {
      bold: "Claim",
      text: "ends the position and burns its NFT. It pays out the vested part in vault shares, one unit of the asset underneath for each alAsset vested, and returns the alAsset not yet vested.",
    },
    {
      bold: "Early exit fee",
      text: "a claim before maturity pays a share of the alAsset not yet vested as a fee, which goes to Alchemix's protocol fee receiver. Alchemix's docs also call it the Early Transmutation Fee and the early exit penalty, and the app shows it as the Early Claim Penalty.",
    },
  ],
  links: [ALCHEMIX_DOCS.transmuter, ALCHEMIX_DOCS.fixedYield],
};
