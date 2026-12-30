// What a Polaris figure is, in words that hold no values
// (scripts/test/receipt-notes.test.mjs; lib/liquity/receipt-notes.ts says where a
// note shows). A figure at a testnet price says so here, once; a figure in
// tokens alone does not. Where a figure is of more than one kind, its receipt
// picks the note by the condition the figure is read under.

import type { ReceiptNote } from "@/components/shared/provenance";
import { eventNotes } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

/** After a figure worked out at a price, and after a price. */
const TEST_WORTH = "At the testnet's price; test tokens have no market value.";
const TEST_PRICE = "This is the testnet's price; test tokens have no market value.";

/** The figures on a position's page, in the wallet's totals and on the markets page. */
export const POLARIS_CDP_NOTES = note({
  collateral: {
    says: "The pETH in the position now: what its last event left, the reward pETH since, and its share of the pETH moved by mints and redemptions at the peg stability module (PSM).",
    working: "collateral at the last event + reward pETH + PSM share",
  },
  collateralLogged: {
    says: "The pETH in the position after its last event. What has built up since then is not in it.",
  },
  debt: {
    says: "What the position owes now: its debt at its last event, the interest since, and its share of the debt moved by mints and redemptions at the peg stability module (PSM), less its stability gains. Below zero, the position is owed the difference.",
    working: "debt at the last event + interest + PSM share − stability gains",
  },
  debtLogged: {
    says: "What the position owed after its last event. What has built up since then is not in it.",
  },
  interestPending: {
    says: "The interest built up on the debt since the last event. The next event adds it to the debt.",
  },
  stabilityGainPending: {
    says: "The position's share of the secondary-rate interest that this market's positions pay, built up since the last event. The next event takes it off the debt.",
  },
  rewardPending: {
    says: "The position's share of the pETH that Polaris pays out of its fees, built up since the last event. The next event adds it to the collateral.",
  },
  psmCollateralPending: {
    says: "The position's share of the pETH that mints and redemptions at the peg stability module (PSM) have moved since its last event. Mints add pETH to it and redemptions take pETH out.",
  },
  psmDebtPending: {
    says: "The position's share of the debt that mints and redemptions at the peg stability module (PSM) have moved since its last event. Mints add debt to it and redemptions clear debt.",
  },
  pending: {
    says: "What has built up since the last event, as one figure: stability gains, reward pETH and the position's share of mints and redemptions at the peg stability module (PSM), less interest. The pETH is counted at the market's price for it now.",
  },
  ratio: {
    says: "What the collateral is worth, as a share of the debt. Below the minimum, the position can be liquidated.",
  },
  ratioListed: {
    says: "What the collateral is worth, as a share of the debt, with both as the last event left them and the market's price now. What has built up since that event is not in it.",
  },
  minimumRatio: {
    says: "A position whose collateral ratio is below this can be liquidated. While the market is in defensive mode, a new position needs a higher ratio to open.",
  },
  defensiveMinimum: {
    says: "The collateral ratio a new position needs to open while the market is in defensive mode. Liquidation keeps the lower minimum.",
  },
  rate: {
    says: "The yearly interest that every position in this market pays on its debt. It moves with the market.",
  },
  primaryRate: {
    says: "The part of the yearly interest that moves with mints and redemptions at the peg stability module (PSM).",
  },
  secondaryRate: {
    says: "The part of the yearly interest that rises as the market's debt grows against its reserve. Polaris calls it the Health Rate.",
  },
  yearlyInterest: {
    says: "What the debt would cost over a year if the rate and the debt recorded at the last event stayed as they are.",
  },
  liquidationDrop: {
    says: "How far the pETH price can fall before the position's collateral ratio reaches the minimum. Interest shortens the distance as the debt grows.",
  },
  liquidationPrice: {
    says: "The pETH price at which the position's collateral ratio reaches the minimum. Interest raises it as the debt grows.",
  },
  mode: {
    says: "Whether the market is in defensive mode, which is on while its reserve is too small for its debt. Borrowing, withdrawing, and closing with debt are blocked until it ends.",
  },
  reserveRatio: {
    says: "The market's reserve against the debt it backs. When this falls too low, the market enters defensive mode.",
  },
  owner: { says: "The address that holds the position's NFT now. The holder controls the position." },
  collateralUsd: { says: `What the pETH in the position is worth in dollars. ${TEST_WORTH}` },
  debtUsd: {
    says: "The debt in dollars, with each USDp counted at one dollar. Test tokens have no market value.",
  },
  debtUsdGold: {
    says: `The debt in dollars, with each GOLDp counted as a troy ounce of gold. ${TEST_WORTH}`,
  },
  worth: { says: "What the collateral is worth now, in the token the position owes." },
  equity: { says: "What the collateral is worth now, less the debt, in the token the position owes." },
  equityMove: {
    says: "How much the position's equity has changed since its last event. Equity is what the collateral is worth, less the debt.",
  },
  equityFromPrice: {
    says: "How much of the change in equity comes from the pETH price moving since the last event, on the collateral that event left.",
  },
  psmPendingValued: {
    says: "What mints and redemptions at the peg stability module (PSM) have done to the position's equity since its last event: its share of the pETH they moved, at the price now, less its share of the debt.",
  },
  rewardPendingValued: {
    says: "The position's share of the pETH that Polaris pays out of its fees, built up since the last event, at the price now.",
  },
  ratioAtEvent: { says: "The collateral ratio the last event left, at the pETH price at its block." },
  liquidationPriceAtEvent: {
    says: "The pETH price at which the position would have reached the minimum ratio, with the collateral and debt the last event left.",
  },
  againstHolding: {
    says: "What the position comes to in pETH, less the pETH put into it. Above zero, it has done better than keeping the pETH.",
  },
  againstHoldingShare: {
    says: "How far the position is ahead of keeping the pETH put into it, or behind, as a share of that pETH.",
  },
  psmOutcome: {
    says: "What mints and redemptions at the peg stability module (PSM) have done to the position's equity over its life: its share of the pETH they moved, at the price when each share was recorded, less its share of the debt.",
  },
  psmOutcomeNow: {
    says: "What mints and redemptions at the peg stability module (PSM) have done to the position's equity over its life: its share of the pETH they moved, at the price now, less its share of the debt.",
  },
  peakCollateral: { says: "The most pETH the position has held after any of its events." },
  peakCollateralLiquidated: {
    says: "The most pETH the position held after any of its events, or just before its liquidation.",
  },
  peakDebt: { says: "The most the position has owed after any of its events." },
  peakDebtLiquidated: {
    says: "The most the position owed after any of its events, or just before its liquidation.",
  },
  pethPrice: {
    says: `The price this market puts on pETH, which a position's collateral ratio is worked out at. ${TEST_PRICE}`,
  },
  curvePrice: { says: "The price of pETH in ETH on Polaris's bonding curve now." },
  curvePriceEnded: {
    says: "The price of pETH in ETH on Polaris's bonding curve at the block the position ended.",
  },
  ethPrice: { says: `The price Polaris uses for ETH now. ${TEST_PRICE}` },
  goldPrice: { says: `The price Polaris uses for a troy ounce of gold now. ${TEST_PRICE}` },
  marketCollateral: {
    says: "All the pETH in the market's positions now, with what mints and redemptions at the peg stability module (PSM) have moved.",
  },
  marketDebt: {
    says: "All the debt of the market's positions now, with what mints and redemptions at the peg stability module (PSM) have moved. Interest since each position's last event is not in it.",
  },
  marketCollateralUsd: {
    says: `What all the pETH in the market's positions is worth in dollars. ${TEST_WORTH}`,
  },
  earnPool: {
    says: "What is deposited in the market's Earn Pool now. It clears the debt of liquidated positions, and the depositors are paid in their pETH.",
  },
  earnPoolLeft: {
    says: "What is left of each token deposited when the Earn Pool opened. Liquidations have used the rest, and their pETH was paid to the depositors.",
  },
  positionsOpened: { says: "How many positions have been opened in this market." },
  psmTrades: {
    says: "How many times someone has minted or redeemed at the market's peg stability module (PSM).",
  },
  liquidations: { says: "How many of the market's positions have been liquidated." },
  earnPoolMoves: { says: "How many deposits, withdrawals and claims the market's Earn Pool has had." },
  openCollateral: {
    says: "The pETH in the market's open positions, each as its last event left it.",
    working: "the collateral of each open position, added up",
  },
  openDebt: {
    says: "What the market's open positions owe, each as its last event left it.",
    working: "the debt of each open position, added up",
  },
  walletCollateral: {
    says: "The pETH in the wallet's open positions, each as its last event left it.",
  },
  walletCollateralUsd: {
    says: `What the pETH in the wallet's open positions is worth in dollars. ${TEST_WORTH}`,
  },
  walletDebt: { says: "What the wallet's open positions owe, each as its last event left it." },
  walletDebtUsd: {
    says: "The debt of the wallet's open positions in dollars, with each USDp counted at one dollar and each GOLDp as a troy ounce of gold at the testnet's price. Test tokens have no market value.",
  },
  walletDeposits: {
    says: "What the wallet has in its open Earn Pool deposits, each as its last event left it. Liquidations since then may have used some of it.",
  },
  walletLoans: {
    says: "What the wallet's open Floor Loans owe, each at the debt per share last stored. The fee since then is not in it.",
  },
});

/** The totals over a position's life. */
export const POLARIS_LIFE_NOTES = note({
  deposited: { says: "All the pETH its holders have put into the position.", working: "each deposit, added up" },
  withdrawn: { says: "All the pETH its holders have taken out of the position.", working: "each withdrawal, added up" },
  collateralLiquidated: { says: "The pETH the liquidation took from the position." },
  collateralFromPsm: {
    says: "The position's share of the pETH that mints at the peg stability module (PSM) have added, over its life.",
    working: "the pETH added at each event, added up",
  },
  collateralToPsm: {
    says: "The position's share of the pETH that redemptions at the peg stability module (PSM) have taken, over its life.",
    working: "the pETH taken at each event, added up",
  },
  reward: {
    says: "The pETH Polaris has paid the position out of its fees.",
    working: "the reward pETH at each event, added up",
  },
  borrowed: { says: "All the position has borrowed over its life.", working: "each amount borrowed, added up" },
  repaid: { says: "All that has been paid back to the position over its life.", working: "each repayment, added up" },
  debtLiquidated: { says: "The debt the liquidation took off the position." },
  interest: {
    says: "The interest added to the debt over the position's life.",
    working: "the interest added at each event, added up",
  },
  stabilityGains: {
    says: "The position's share of the secondary-rate interest that this market's positions pay, taken off its debt over its life.",
    working: "the gain at each event, added up",
  },
  debtFromPsm: {
    says: "The position's share of the debt that mints at the peg stability module (PSM) have added, over its life.",
    working: "the debt added at each event, added up",
  },
  debtToPsm: {
    says: "The position's share of the debt that redemptions at the peg stability module (PSM) have cleared, over its life.",
    working: "the debt cleared at each event, added up",
  },
  mintedToHolder: {
    says: "What the position's holders were paid when its debt fell below zero.",
    working: "each amount paid, added up",
  },
});

/** An Earn Pool deposit's figures. Its events are deposits, withdrawals and claims. */
export const POLARIS_DEPOSIT_NOTES = note({
  now: {
    says: "What is in the deposit now: what its last event left, less what liquidations have used since.",
    working: "deposit at the last event − used by liquidations",
  },
  recorded: {
    says: "What was in the deposit after its last event. Liquidations since then may have used some of it.",
  },
  lossPending: {
    says: "What liquidations have used from the deposit since its last event. The pool pays the depositor pETH for it.",
  },
  yieldPending: {
    says: "The yield the deposit has earned since its last event. The next event pays it out or adds it to the deposit.",
  },
  pethToClaim: {
    says: "The pETH the holder can claim: what liquidations have paid the deposit since its last event, and any left unclaimed before it.",
    working: "pETH paid since the last event + pETH left unclaimed",
  },
  pethSince: { says: "The pETH liquidations have paid the deposit since its last event." },
  pethUnclaimed: { says: "The pETH paid to the deposit up to its last event that the holder has not claimed." },
  pethSinceValued: {
    says: "What the pETH that liquidations have paid since the last event is worth now, in the token deposited.",
  },
  changeSince: {
    says: "How the deposit has changed since its last event: the pETH paid to it, at the price now, and its yield, less what liquidations have used.",
  },
  beforeNext: { says: "What the next deposit, withdrawal or claim starts from: the deposit now and its yield." },
  pethPrice: { says: "The price this market puts on pETH now, in the token deposited." },
  owner: { says: "The address that holds the deposit's NFT now. The holder controls the deposit." },
  deposited: { says: "All that has been put into the deposit over its life.", working: "each deposit, added up" },
  withdrawn: {
    says: "All that has been taken out of the deposit over its life.",
    working: "each withdrawal, added up",
  },
  used: {
    says: "What liquidations have used from the deposit, up to its last event.",
    working: "the loss at each event, added up",
  },
  yieldKept: {
    says: "The yield that was left in the deposit, where it earns more.",
    working: "yield paid at each event − yield claimed",
  },
  yieldPaid: {
    says: "All the yield the deposit has earned, up to its last event.",
    working: "the yield at each event, added up",
  },
  yieldClaimed: { says: "All the yield the holder has claimed.", working: "each claim of yield, added up" },
  pethPaid: {
    says: "All the pETH liquidations have paid the deposit, up to its last event.",
    working: "the pETH at each event, added up",
  },
  pethClaimed: { says: "All the pETH the holder has claimed.", working: "each claim of pETH, added up" },
});

/** A Floor Loan's figures. The floor is the least fpETH is worth in WETH. */
export const POLARIS_LOAN_NOTES = note({
  collateral: { says: "The fpETH the loan holds now." },
  collateralLogged: {
    says: "The fpETH in the loan after its last event.",
    working: "fpETH deposited − fpETH returned",
  },
  debt: { says: "The WETH the loan owes now, with the fees up to now." },
  debtLogged: { says: "The WETH the loan owed after its last event. Fees since then are not in it." },
  debtStored: {
    says: "The WETH the loan owes, with the fees up to the last time Polaris stored them. Fees since then are not in it.",
  },
  cost: { says: "The fees the loan has been charged so far: what it owes now, less what is left of what it borrowed." },
  costLogged: {
    says: "The fees the loan had been charged by its last event: what it owed then, less what was left of what it borrowed.",
    working: "debt after the last event − WETH borrowed and not repaid",
  },
  costStored: {
    says: "The fees the loan has been charged, up to the last time Polaris stored them.",
    working: "debt as last stored − WETH borrowed and not repaid",
  },
  feesSince: {
    says: "The fees the loan has been charged since its last event.",
    working: "debt now − debt after the last event",
  },
  floor: {
    says: "What one fpETH is worth in WETH at the floor, the lowest price Polaris's bonding curve puts on it. The floor can only rise.",
  },
  floorMove: { says: "How far the floor has risen since the loan's last event." },
  collateralAtFloor: { says: "What the loan's fpETH is worth in WETH at the floor price now." },
  collateralMove: {
    says: "How much more WETH the loan's fpETH is worth at the floor price now than at its last event.",
  },
  changeSince: {
    says: "How the loan has changed since its last event: what the rise in the floor added to its fpETH, less the fees charged.",
  },
  owner: { says: "The address that holds the loan's NFT now. The holder controls the loan." },
  deposited: { says: "All the fpETH put into the loan over its life.", working: "each deposit, added up" },
  returned: { says: "All the fpETH the loan has given back.", working: "each amount returned, added up" },
  borrowed: { says: "All the WETH borrowed over the loan's life.", working: "each amount borrowed, added up" },
  repaid: { says: "All the WETH paid back to the loan over its life.", working: "each repayment, added up" },
});

/** What one event of a position did, where the sentence is Polaris's own. */
export const POLARIS_TOUCH_NOTES = note({
  holderCollateral: { says: "The pETH the holder put into the position in this event, or took out of it." },
  holderDebt: { says: "How much the holder borrowed or paid back in this event." },
  reward: { says: "The reward pETH built up since the event before this one, added to the collateral by this event." },
  psmCollateral: {
    says: "The position's share of the pETH that mints and redemptions at the peg stability module (PSM) moved since the event before this one.",
  },
  psmDebt: {
    says: "The position's share of the debt that mints and redemptions at the peg stability module (PSM) moved since the event before this one.",
  },
  psmNet: {
    says: "The position's share of the mints and redemptions at the peg stability module (PSM) since the event before this one, as one figure: what its pETH was worth at this event's block, less its debt.",
  },
  interest: { says: "The interest built up since the event before this one, added to the debt by this event." },
  stabilityGain: {
    says: "The position's share of the interest the market charged since the event before this one, taken off its debt by this event.",
  },
  mintedToHolder: {
    says: "What this event paid the holder. The position's debt had fallen below zero, and the event paid out the difference and set the debt to zero.",
  },
  debtJustBefore: { says: "What the position owed just before this event, with the interest up to then." },
  seized: { says: "All the pETH the liquidation took from the position." },
  poolDebt: { says: "The debt the Earn Pool cleared in the liquidation." },
  sharedDebt: { says: "The debt the Earn Pool could not clear, shared out among the market's other positions." },
  sharedCollateral: { says: "The pETH that went to the market's other positions with the debt they took on." },
  surplus: { says: "The pETH left over after the liquidation, set aside for the owner to claim." },
  surplusClaimed: { says: "When the owner claimed what was left over. A claim pays out all the owner has set aside." },
  surplusUnread: {
    says: "Whether the owner has claimed what was left over is not known yet: claims have been read only to a block before this liquidation.",
  },
  escrowPaid: { says: "The pETH set apart when the position opened, paid to the liquidator." },
  liquidatorShare: { says: "The share of the collateral the liquidator kept." },
  liquidator: { says: "The address that carried out the liquidation." },
  poolCollateral: {
    says: "The pETH the Earn Pool received: all that was taken, less what was left for the owner and what the liquidator kept.",
  },
  legWorth: { says: "What this pETH was worth at this event's block, in the token the position owed." },
  clearedWorth: {
    says: "The debt the liquidation cleared. Polaris counts it at face value when it works out a collateral ratio.",
  },
  premium: { says: "How much more the collateral taken was worth than the debt it cleared, as a share of that debt." },
  ratioLiquidated: {
    says: "What all the collateral taken was worth when the position was liquidated, as a share of its debt.",
  },
  escrowSent: {
    says: "The pETH the holder set apart, beside the collateral, to open the position. It comes back when the position closes, or pays the liquidator.",
  },
  escrowReturned: { says: "The pETH set apart when the position opened, returned to the holder as it closed." },
  escrowHeld: {
    says: "The pETH set apart when the position opened. It comes back when the position closes, or pays the liquidator.",
  },
  penalty: { says: "What a liquidation costs the position on top of its debt, as a share of that debt." },
  minimumRatio: { says: "The collateral ratio under which a position can be liquidated." },
  liquidationPrice: { says: "The price of pETH at which the collateral ratio would meet the market's minimum." },
  liquidationPriceMoved: {
    says: "How far this event moved the price of pETH at which the position can be liquidated.",
  },
  rate: {
    says: "The market's primary rate at this event. Mints and redemptions at the peg stability module (PSM) move it, and the secondary rate is charged on top.",
  },
  transfer: {
    says: "The position's NFT went to a new address, and control of the position with it. Its collateral and debt did not change.",
  },
  sender: { says: "The address that sent this transaction. It was not the position's holder." },
  collateralAtPrice: { says: `What this row's pETH was worth in dollars at this event's block. ${TEST_WORTH}` },
  debtAtPrice: {
    says: "What this row's debt came to in dollars, with each USDp counted at one dollar. Test tokens have no market value.",
  },
  debtAtPriceGold: {
    says: `What this row's debt came to in dollars, with each GOLDp counted as a troy ounce of gold at this event's block. ${TEST_WORTH}`,
  },
  collateralWorth: {
    says: "What the collateral was worth once this event was done, at the price at its block, in the token the position owes.",
  },
  runSum: {
    says: "How much these events together added to the position, or took out of it.",
    working: "the amount at each event, added up",
  },
  marketMove: {
    says: `What the change in prices did, in dollars, to what the position held or owed between the two events. ${TEST_WORTH}`,
  },
  marketMoveUnread: {
    says: "What the change in prices did between the two events is not known: a price was not read.",
  },
});

/** A position's figures before and after an event: every protocol's words, and the ratio in Polaris's. */
export const POLARIS_EVENT_NOTES = note({
  ...eventNotes("polaris"),
  opened: { says: "The position held nothing and owed nothing before this event opened it." },
  ratio: {
    says: "What the collateral was worth once this event was done, as a share of the debt, at the price at its block.",
    working: "collateral × price ÷ debt",
  },
  ratioBefore: {
    says: "What the collateral was worth just before this event, as a share of the debt, at the price at this event's block.",
    working: "collateral × price ÷ debt",
  },
  noDebt: { says: "There is no ratio here, because the position owed nothing once this event was done." },
  noPrice: { says: "There is no ratio here, because the price at this event's block was not read." },
});

/** What the market's rate did between a position's two events. */
export const POLARIS_STRETCH_NOTES = note({
  rates: {
    says: "The market's primary rate at each of the position's two events. Mints and redemptions at the peg stability module (PSM) move it.",
  },
  ratesNow: {
    says: "The market's primary rate at the position's last event, and now. Mints and redemptions at the peg stability module (PSM) move it.",
  },
  set: {
    says: "The market's primary rate, as a mint or redemption at the peg stability module (PSM) set it. The rate is the market's, the same for every position in it.",
  },
  move: { says: "How far the market's primary rate moved between the position's two events." },
  moveNow: { says: "How far the market's primary rate has moved since the position's last event." },
  steps: {
    says: "How many times in a row the rate moved the same way from one of the position's events to the next. This row states them as one.",
  },
  resets: { says: "How many times the market changed its primary rate between the position's two events." },
  trades: {
    says: "How many mints and redemptions were made at the peg stability module (PSM) between the position's two events. Each one changes the market's primary rate, so the changes are counted.",
  },
  elapsed: { says: "The time between the position's two events." },
  elapsedNow: { says: "The time since the position's last event." },
  debt: { says: "What the position owed after the earlier event." },
  yearBefore: { says: "What that debt would cost over a year at the rate at the earlier event." },
  yearAfter: { says: "What that debt would cost over a year at the rate at the later event." },
  yearNow: { says: "What that debt would cost over a year at the rate now." },
});

/** What one event of an Earn Pool deposit did. */
export const POLARIS_DEPOSIT_EVENT_NOTES = note({
  last: { says: "What was in the deposit after the event before this one." },
  used: { says: "What liquidations used from the deposit between the event before this one and this one." },
  yield: { says: "The yield the deposit earned between the event before this one and this one." },
  before: { says: "What was in the deposit just before this event's own change." },
  moved: { says: "How much this event put into the deposit, or took out of it." },
  yieldClaimed: { says: "The yield this event paid out to the holder. The rest stays in the deposit." },
  after: { says: "What was in the deposit once this event was done." },
  pethLast: { says: "The pETH the holder had left unclaimed after the event before this one." },
  pethPaid: {
    says: "The pETH liquidations paid the deposit between the event before this one and this one.",
  },
  pethBefore: { says: "The pETH the holder could claim just before this event." },
  pethClaimed: { says: "The pETH this event paid out to the holder." },
  pethAfter: { says: "The pETH left unclaimed once this event was done." },
  block: { says: "The block this event is in." },
});

/** What one event of a Floor Loan did, where the sentence is a loan's own. */
export const POLARIS_LOAN_EVENT_NOTES = note({
  ...eventNotes("polarisLoan"),
  fees: { says: "The fees the loan was charged between the event before this one and this one." },
  debtJustBefore: { says: "What the loan owed just before this event, with the fees up to then." },
  floor: { says: "What one fpETH was worth in WETH at the floor, at this event." },
  collateralAtFloor: { says: "What the loan's fpETH was worth in WETH at the floor, once this event was done." },
  debtPerShare: {
    says: "How much WETH one share of the debt stood for at this event. A loan's debt is a number of shares, and fees raise what each one stands for.",
  },
  block: { says: "The block this event is in." },
});

/** A pETH account's figures and its events'. The floor is the lowest price the bonding curve puts on pETH. */
export const POLARIS_PETH_NOTES = note({
  ethIn: {
    says: "The ETH and WETH this address has paid for pETH and fpETH. A trade through the Swap router counts the change it handed back, so this can read slightly high.",
    working: "each amount paid, added up",
  },
  ethOut: {
    says: "The ETH and WETH this address has received for pETH and fpETH. A mint at the peg stability module (PSM) and a conversion to POLAR pay in other tokens, so they are not in it.",
    working: "each amount received, added up",
  },
  fees: {
    says: "The fees the bonding curve has taken, in pETH, on this address's trades and on those the Swap router made for it.",
    working: "each fee, added up",
  },
  ethInThen: {
    says: "The ETH and WETH this address had paid for pETH and fpETH once this transaction was done.",
    working: "each amount paid up to then, added up",
  },
  ethOutThen: {
    says: "The ETH and WETH this address had received for pETH and fpETH once this transaction was done.",
    working: "each amount received up to then, added up",
  },
  feesThen: {
    says: "The fees the bonding curve had taken on this address's trades once this transaction was done, in pETH.",
    working: "each fee up to then, added up",
  },
  pethHeld: { says: "The pETH in this address's wallet now." },
  fpethHeld: { says: "The fpETH in this address's wallet now. fpETH is the floor part of pETH." },
  vpethHeld: { says: "The vpETH in this address's wallet now. vpETH is the part of pETH above the floor." },
  svpethHeld: {
    says: "The svpETH in this address's wallet now. Each svpETH is a share of the vault its vpETH was deposited in.",
  },
  svpethVpeth: { says: "The vpETH this address's svpETH converts to now." },
  tokenHeld: { says: "How much of this token is in the address's wallet now." },
  spot: { says: "The price of one pETH on Polaris's bonding curve now, in ETH." },
  floor: { says: "The lowest price Polaris's bonding curve puts on one pETH, in ETH. It can only rise." },
  pethAtSpot: { says: "What the pETH in this address's wallet is worth in ETH, at the bonding curve's price now." },
  pethAtFloor: { says: "What the pETH in this address's wallet is worth in ETH at the floor." },
  fpethAtFloor: { says: "What the fpETH in this address's wallet is worth in ETH at the floor." },
  spotOverFloor: {
    says: "How much more the pETH in this address's wallet is worth at the spot price than at the floor.",
  },
  cdpCollateral: {
    says: "The pETH in the CDP after its last event. Reward pETH and peg stability module (PSM) shares built up since are not in it.",
  },
  depositPeth: {
    says: "The pETH paid to the deposit up to its last event that the holder has not claimed. pETH paid since is not in it.",
  },
  cdpTotal: { says: "The pETH in all the CDPs this address holds, each after its last event." },
  depositTotal: {
    says: "The pETH left unclaimed in all the Earn Pool deposits this address holds, each after its last event.",
  },
  loanTotal: { says: "The fpETH in all the open Floor Loans this address holds." },
  rewards: {
    says: "An estimate of the pETH rewards owed to this address's svpETH that the Fee router still holds. The vault updates what it owes each share only when its rewards are moved on.",
  },
  poolShare: {
    says: "The part of the pETH in this pool that belongs to this address. Pool tokens it has staked elsewhere are not counted.",
  },
  poolTotal: {
    says: "The part of the pETH in the three liquidity pools that belongs to this address. The other tokens in the pools are not in it.",
  },
  lineIn: { says: "How much of this token came to the address in this transaction." },
  lineOut: { says: "How much of this token left the address in this transaction." },
  liquidated: { says: "The pETH the liquidation took from the CDP." },
  rowEthIn: { says: "The ETH or WETH this address paid in this transaction." },
  rowEthInRouter: {
    says: "The ETH or WETH this address paid in this transaction. It counts the change the Swap router handed back, so it can read slightly high.",
  },
  rowEthOut: { says: "The ETH or WETH this address received in this transaction." },
  rowFee: { says: "The fee the bonding curve took on this trade, in pETH." },
  tradePrice: { says: "The ETH this trade paid or received for each pETH." },
  psmMintUsdp: {
    says: "What the USDp from this mint at the peg stability module (PSM) was worth in ETH, at the USDp market's price for ETH at this block. ETH out does not count it.",
    working: "(USDp received + fee) ÷ the market's price for ETH",
  },
  psmMintGoldp: {
    says: "What the GOLDp from this mint at the peg stability module (PSM) was worth in ETH, at the protocol's gold and ETH prices at this block. ETH out does not count it.",
    working: "(GOLDp received + fee) × gold price ÷ ETH price",
  },
  psmMintSpot: {
    says: "What the pETH given up in this mint at the peg stability module (PSM) was worth in ETH, at the bonding curve's price at this block.",
    working: "pETH × the curve's price",
  },
  psmMintFloor: {
    says: "What the pETH given up in this mint at the peg stability module (PSM) was worth in ETH, at the floor at this block.",
    working: "pETH × floor price",
  },
  polarAtFloor: {
    says: "What the pETH burned for POLAR was worth in ETH, at the floor at this block. ETH out does not count it.",
    working: "pETH × floor price",
  },
  arrivedSpot: {
    says: "What the pETH that arrived was worth in ETH, at the bonding curve's price at this block. No ETH was paid for it.",
    working: "pETH × the curve's price",
  },
  arrivedFloor: {
    says: "What the pETH that arrived was worth in ETH, at the floor at this block. No ETH was paid for it.",
    working: "pETH × floor price",
  },
  block: { says: "The block this transaction is in." },
  before: {
    says: "How much of this token the address held just before this transaction.",
    working: "each amount in − each amount out, added up",
  },
  after: {
    says: "How much of this token the address held once this transaction was done.",
    working: "each amount in − each amount out, added up",
  },
});

/** The columns of the position list. */
export const POLARIS_TABLE_NOTES = note({
  collateral: {
    says: "The pETH in the position after its last event, and what it is worth at the testnet's last stored price. For a position that has ended, the most it held.",
    working: "collateral × price",
  },
  debt: {
    says: "What the position owed after its last event, with each USDp counted at one dollar and each GOLDp at the testnet's last stored gold price. For a position that has ended, the most it owed. Test tokens have no market value.",
    working: "debt × price",
  },
});
