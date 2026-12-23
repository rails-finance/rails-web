// The Lido Lend T4 lessons: what each event kind does, true of any position,
// with the page of Lido's docs it rests on. A figure about one position
// belongs at T2 or T3, never here.

import type { LearnMoreContent, LearnMoreDetail, LearnMoreLink } from "@/components/shared/learn-more-modal";
import type { LidoLendEventType } from "@/lib/shared/types/event-shape";
import { LIDO_LEND_DOCS } from "@/lib/lido-lend/deployment";

const link = (d: { label: string; href: string }): LearnMoreLink => ({ label: d.label, url: d.href });
const D = LIDO_LEND_DOCS;

const FORK: LearnMoreDetail = {
  bold: "A fork of Morpho Blue",
  text: "Lido Lend's core keeps Morpho Blue's accounting: positions in shares, interest accrued on each action, liquidation above the market's LLTV. Lido added a controller per market that the core calls before most actions, and only the LidoLendOwner contract can create a market.",
  sources: [link(D.architecture)],
};
const ACTIVATION: LearnMoreDetail = {
  bold: "Collateral activation",
  text: "New collateral protects the position at once and counts toward borrow capacity only once it is active. The activation delay is 2 hours with no recent inflow, rising to 8 hours as the market's recent collateral inflow approaches 1,000 wstETH, and each guardian suspect report adds 12 hours. Activation completes once the guardians have reviewed past the end of the delay, or after 48 hours without that coverage. A supply below 1 wstETH reverts; one below 10 wstETH is held as dust, with no timer.",
  sources: [link(D.glossary), link(D.market)],
};
const SETTLE: LearnMoreDetail = {
  bold: "Settlement",
  text: "A lender can cancel part of their supply against a borrower's debt and take the borrower's collateral at the oracle price, with no liquidation incentive. The borrower's debt and collateral fall by the same value. The market enables settlement when it is created, and the core has no setting to turn it off.",
  sources: [link(D.glossary), link(D.architecture)],
};
const LIQUIDATION: LearnMoreDetail = {
  bold: "Liquidation",
  text: "A position whose debt passes the market's LLTV can be liquidated: anyone can repay its debt and take collateral worth that much plus a bonus. All of its collateral counts toward the LLTV, activating and dust included. Debt left with no collateral behind it is bad debt, and the market's lenders bear it.",
  sources: [link(D.market), link(D.architecture)],
};
const EXIT: LearnMoreDetail = {
  bold: "Fallback exit",
  text: "When the lender vault cannot pay a withdrawal from idle WETH, a depositor can take what WETH there is and settle the rest against borrowers, receiving their wstETH.",
  sources: [link(D.glossary), link(D.architecture)],
};
const VAULT: LearnMoreDetail = {
  bold: "The lender vault",
  text: "Depositors lend through an ERC-4626 vault that holds one supply position in the market. A deposit mints vault shares, a withdrawal burns them, and the shares can be sent from one account to another.",
  sources: [link(D.architecture)],
};
const FREEZE: LearnMoreDetail = {
  bold: "Freeze",
  text: "A freeze stops new borrowing, collateral withdrawal while debt remains and the maturation of activating collateral. Supply, collateral supply, repayment, lender withdrawal, liquidation and settlement stay available. The market's steward, the Lend Risk Steward Committee, can freeze it; unfreezing takes an Easy Track motion of the Lend Operational Committee.",
  sources: [link(D.committees), link(D.governance), link(D.architecture)],
};
const PAUSE: LearnMoreDetail = {
  bold: "Pause",
  text: "The Lend Emergency Brakes Committee can pause a market's controller once per registration, through Lido Lend's CircuitBreaker, for a fixed time: 21 days in the initial configuration. The pause blocks every action that passes through the controller, repayment, lender withdrawal, liquidation, settlement and explicit interest accrual included. Interest keeps accruing, and the pause expires at the end of its time.",
  sources: [link(D.committees), link(D.governance), link(D.glossary)],
};
const BAN: LearnMoreDetail = {
  bold: "Guardian bans",
  text: "When enough guardians flag an account, it is banned in that market. A borrow reverts when its caller, the debt's owner or the loan's receiver is banned, and the account's activating collateral cannot mature. A ban does not block repayment, liquidation, settlement or collateral withdrawal. An Easy Track motion of the Lend Operational Committee clears it.",
  sources: [link(D.committees), link(D.glossary), link(D.governance)],
};
const CAP: LearnMoreDetail = {
  bold: "Supply cap",
  text: "The controller holds a cap on what lenders can supply to the market, 5,000 WETH on WETH / wstETH. A supply that would pass it is refused.",
  sources: [link(D.market)],
};

const LINKS = [link(D.home), link(D.market), link(D.glossary)];

const LESSON: Record<LidoLendEventType, { title: string; intro: string; details: LearnMoreDetail[] }> = {
  supply: {
    title: "Supplying WETH",
    intro: "A lender supplies WETH to the market and receives supply shares, which earn the interest borrowers pay.",
    details: [CAP, FORK],
  },
  withdraw: {
    title: "Withdrawing WETH",
    intro:
      "A lender burns supply shares for the WETH they are worth, interest included, from what borrowers have not taken.",
    details: [EXIT, FORK],
  },
  borrow: {
    title: "Borrowing WETH",
    intro: "A borrower draws WETH against wstETH. Only active collateral counts toward what they can borrow.",
    details: [ACTIVATION, FORK],
  },
  repay: {
    title: "Repaying WETH",
    intro: "A repayment burns borrow shares for WETH, interest included, and lowers the position's debt.",
    details: [FORK],
  },
  supply_collateral: {
    title: "Adding wstETH collateral",
    intro: "A borrower adds wstETH to the position. It starts activating before it counts toward borrowing.",
    details: [ACTIVATION],
  },
  withdraw_collateral: {
    title: "Withdrawing wstETH collateral",
    intro: "A borrower takes wstETH out of the position, as far as the debt left allows.",
    details: [ACTIVATION],
  },
  liquidation: {
    title: "Liquidation",
    intro:
      "A position whose debt passes its 98% LLTV can be liquidated: a liquidator repays debt and takes collateral worth that much plus a 0.60% bonus, the market's Liquidation Incentive Factor.",
    details: [SETTLE, FORK],
  },
  settle: { title: "Settlement", intro: SETTLE.text, details: [SETTLE, EXIT] },
  fallback_exit: { title: "Fallback exit", intro: EXIT.text, details: [EXIT, SETTLE] },
  collateral_activating: { title: "Collateral activation", intro: ACTIVATION.text, details: [ACTIVATION, BAN] },
  collateral_activated: { title: "Collateral activation", intro: ACTIVATION.text, details: [ACTIVATION] },
  collateral_dusted: { title: "Dust collateral", intro: ACTIVATION.text, details: [ACTIVATION] },
  collateral_drained: { title: "Inactive collateral withdrawn", intro: ACTIVATION.text, details: [ACTIVATION] },
  frozen: { title: "Freezing a market", intro: FREEZE.text, details: [FREEZE, PAUSE] },
  unfrozen: { title: "Freezing a market", intro: FREEZE.text, details: [FREEZE] },
  paused: { title: "Pausing a market", intro: PAUSE.text, details: [PAUSE, FREEZE] },
  resumed: { title: "Pausing a market", intro: PAUSE.text, details: [PAUSE] },
  banned: { title: "Guardian bans", intro: BAN.text, details: [BAN, ACTIVATION] },
  unbanned: { title: "Guardian bans", intro: BAN.text, details: [BAN] },
  supply_cap_set: { title: "The supply cap", intro: CAP.text, details: [CAP] },
  vault_deposit: { title: "The lender vault", intro: VAULT.text, details: [VAULT, EXIT] },
  vault_withdraw: { title: "The lender vault", intro: VAULT.text, details: [VAULT, EXIT] },
  vault_transfer_in: { title: "The lender vault", intro: VAULT.text, details: [VAULT] },
  vault_transfer_out: { title: "The lender vault", intro: VAULT.text, details: [VAULT] },
  vault_transfer_self: { title: "The lender vault", intro: VAULT.text, details: [VAULT] },
  vault_settle: { title: "Fallback exit", intro: EXIT.text, details: [EXIT, SETTLE] },
};

export function lidoLendEventContent(kind: LidoLendEventType): LearnMoreContent {
  const l = LESSON[kind];
  return { title: l.title, intro: l.intro, detailsHeading: "Key concepts", details: l.details, links: LINKS };
}

/** How a position works, for the page's "?": what new collateral waits for,
 *  who can act on the position without its owner and what stops it. */
export const LIDO_LEND_POSITION_DETAILS: LearnMoreDetail[] = [
  ACTIVATION,
  SETTLE,
  LIQUIDATION,
  FREEZE,
  PAUSE,
  BAN,
  FORK,
];
