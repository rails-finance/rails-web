// CoW Protocol's "?" modals (rails-ops standards/learn-more-modal-grammar.md): how a
// CoW trade works, true of any wallet and any trade. Sources are CoW Protocol's own
// docs (docs.cow.fi, rails-ops reference/official-docs/cow.md); the About page
// (/ethereum/cow/info) carries the glossary.

import type { LearnMoreContent, LearnMoreLink } from "@/components/shared/learn-more-modal";

const DOCS = "https://docs.cow.fi";

/** CoW Protocol's docs pages the modals and the About page cite. */
export const COW_DOCS = {
  home: DOCS,
  auction: `${DOCS}/cow-protocol/concepts/introduction/fair-combinatorial-auction`,
  solvers: `${DOCS}/cow-protocol/concepts/introduction/solvers`,
  settlement: `${DOCS}/cow-protocol/reference/contracts/core/settlement`,
  definitions: `${DOCS}/cow-protocol/reference/core/definitions`,
  fees: `${DOCS}/governance/fees`,
  limitOrders: `${DOCS}/cow-protocol/concepts/order-types/limit-orders`,
  marketOrders: `${DOCS}/cow-protocol/concepts/order-types/market-orders`,
  ethFlow: `${DOCS}/cow-protocol/reference/contracts/periphery/eth-flow`,
  payDebt: `${DOCS}/cow-protocol/concepts/order-types/pay-debt-flash-loans`,
} as const;

/** The explorer's About page, a Quick link in each modal. */
const ABOUT: LearnMoreLink = { label: "About the CoW Protocol explorer", url: "/ethereum/cow/info" };

const AUCTION: LearnMoreLink = { label: "Batch auctions", url: COW_DOCS.auction };
const SOLVERS: LearnMoreLink = { label: "Solvers", url: COW_DOCS.solvers };

/** The wallet's account card: what a wallet's CoW trades are. */
export const COW_ACCOUNT_CONTENT: LearnMoreContent = {
  title: "About trading through CoW Protocol",
  intro:
    "A CoW Protocol order is signed off-chain and settled later, in a batch with other orders. Each fill of an order is one trade, recorded as a Trade log naming the order's owner.",
  detailsHeading: "Key concepts",
  details: [
    {
      bold: "Batch auction",
      text: "CoW Protocol collects open orders and auctions them to solvers in batches, picking the bids that give the orders the most.",
      sources: [AUCTION],
    },
    {
      bold: "Solver",
      text: "A solver is an independent party that competes to settle a batch, and each is bonded through CoW DAO. Only solvers on CoW Protocol's allow-list can call the settlement contract's settle().",
      sources: [SOLVERS],
    },
    {
      bold: "Owner",
      text: "The owner is the address that signed the order. For an ETH sell it is the Eth-flow contract, and for an Aave position swap a contract Aave's adapter made for that order.",
      sources: [{ label: "Eth-flow", url: `${COW_DOCS.ethFlow}#architecture` }],
    },
    {
      bold: "Partial fills",
      text: "An order that allows partial fills can trade in several batches, and each fill is one trade.",
      sources: [{ label: "Order data", url: `${COW_DOCS.settlement}#gpv2orderdata-struct` }],
    },
  ],
  links: [AUCTION, SOLVERS, { label: "Eth-flow", url: COW_DOCS.ethFlow }, ABOUT],
};

/** A trade card: how one trade settles. */
export const COW_TRADE_CONTENT: LearnMoreContent = {
  title: "How a CoW Protocol trade settles",
  intro:
    "A solver settles the trade on chain. The order receives at least its limit, and anything better is its surplus.",
  stepsHeading: "How it works",
  steps: [
    "The owner signs an order with a limit price: the worst price it accepts.",
    "CoW Protocol auctions the open orders to solvers in a batch and picks the bids that give the orders the most.",
    "Each winning solver sends a settlement transaction for the orders it won.",
    "The settlement contract checks each order's limit and moves the tokens.",
  ],
  detailsHeading: "Key concepts",
  details: [
    {
      bold: "Sell or buy order",
      text: "A sell order fixes the amount sold and sets the least it will receive; a buy order fixes the amount bought and sets the most it will pay.",
      sources: [{ label: "Order data", url: `${COW_DOCS.settlement}#gpv2orderdata-struct` }],
    },
    {
      bold: "Surplus",
      text: "Surplus is the improvement on the order's limit: a sell order receives more than its limit, and a buy order pays less than its limit.",
      sources: [{ label: "Surplus", url: `${COW_DOCS.definitions}#surplus` }],
    },
    {
      bold: "Fees in the trade's price",
      text: "CoW Protocol takes its fees, and the network cost the solver paid, inside the trade's price, so Sold and Bought are after both. An older order could also sign a fee in the sold token, and Sold includes it.",
      sources: [{ label: "How fees are charged", url: `${COW_DOCS.fees}#how-fees-are-charged` }],
    },
    {
      bold: "Clearing price",
      text: "The solver sends a price for each token in the settlement. Orders trading the same tokens in one settlement normally clear at one price.",
      sources: [{ label: "Settlement", url: `${COW_DOCS.settlement}#architecture` }],
    },
  ],
  links: [
    AUCTION,
    { label: "Surplus", url: `${COW_DOCS.definitions}#surplus` },
    { label: "Fees", url: COW_DOCS.fees },
    ABOUT,
  ],
};
