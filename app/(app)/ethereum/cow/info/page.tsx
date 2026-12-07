// focus: the explorer's explainer; the shell's gate stands over the explorer
// About this explorer — CoW Protocol on Ethereum, drawn on the typed template
// (rails-ops standards/info-page-template.md). Glossary sources are CoW Protocol's
// docs (rails-ops reference/official-docs/cow.md); the adapter's term cites Aave's.

import { GlossaryLink, ProtocolInfoPage, type InfoTerm, type InfoView } from "@/components/shared/protocol-info-page";
import { infoMetadata } from "@/lib/shared/page-metadata";
import { COW_DOCS } from "@/lib/cow/learn-more";
import { COW_TERMS } from "@/lib/cow/terms";

export const metadata = infoMetadata("cow");

const AAVE_SWAPS = "https://aave.com/docs/aave-v3/smart-contracts/swap-features#swap-tokens";
const SETTLEMENT_ADDRESS = "0x9008d19f58aabd9ed0d60971565aa8510560ab41";

const UL = "list-disc space-y-1 pl-5";

const glossary: readonly [InfoTerm, ...InfoTerm[]] = [
  {
    term: "Order",
    definition:
      "An order is a signed request to sell one token for another at a limit price. A sell order fixes the amount sold, and a buy order fixes the amount bought. The address that signs it is the order's owner.",
    sources: [
      { label: "Definitions", href: COW_DOCS.definitions },
      { label: "Order data", href: `${COW_DOCS.settlement}#gpv2orderdata-struct` },
    ],
  },
  {
    term: "Trade log",
    definition:
      "The settlement contract writes a Trade log for each fill of an order: its owner, the tokens, the amounts sold and bought, and any signed fee. An order filled in parts leaves one Trade log for each part.",
    sources: [{ label: "Settlement contract events", href: `${COW_DOCS.settlement}#indexing` }],
  },
  {
    term: "Batch auction",
    definition:
      "CoW Protocol collects open orders and auctions them to solvers in batches. It picks the bids that give the orders the most, and drops a combined bid that gives any order less than it would get alone.",
    sources: [{ label: "Fair combinatorial auction", href: COW_DOCS.auction }],
  },
  {
    term: "Solver",
    definition:
      "A solver is an independent party that competes to settle a batch, and each is bonded through CoW DAO. Only solvers on CoW Protocol's allow-list, its list of approved solvers, can call the settlement contract's settle().",
    sources: [
      { label: "Solvers", href: COW_DOCS.solvers },
      { label: "settle()", href: `${COW_DOCS.settlement}#settle` },
    ],
  },
  {
    term: "Settlement",
    definition:
      "A settlement is the transaction a winning solver sends for the orders it won. It carries the tokens and their prices, the trades, and the calls to other exchanges the trades need.",
    sources: [{ label: "Settlement contract", href: `${COW_DOCS.settlement}#architecture` }],
  },
  {
    term: "Clearing price",
    definition:
      "The solver sends a price for each token in the settlement. Orders trading the same tokens in one settlement normally clear at one price.",
    sources: [{ label: "Settlement contract", href: `${COW_DOCS.settlement}#architecture` }],
  },
  {
    term: "Limit price",
    definition:
      "The limit price is the worst price an order accepts. A market order is a limit order whose limit sits near the market price, with room for the price to move.",
    sources: [
      { label: "Limit orders", href: COW_DOCS.limitOrders },
      { label: "Market orders", href: COW_DOCS.marketOrders },
    ],
  },
  {
    term: "Surplus",
    definition:
      "Surplus is the improvement on an order's limit price. On a sell order it is more of the token bought; on a buy order, less of the token sold.",
    sources: [
      { label: "Surplus", href: `${COW_DOCS.definitions}#surplus` },
      { label: "How fees are charged", href: `${COW_DOCS.fees}#how-fees-are-charged` },
    ],
  },
  {
    term: "Fee",
    definition:
      "CoW Protocol takes its fees inside the trade's price. An older order could also sign a fee, paid in the sold token and counted in the amount sold.",
    sources: [
      { label: "Fees", href: COW_DOCS.fees },
      { label: "Order data", href: `${COW_DOCS.settlement}#gpv2orderdata-struct` },
    ],
  },
  {
    term: "Eth-flow",
    definition:
      "CoW Protocol trades only ERC-20 tokens, so ETH is sold through the Eth-flow contract. It wraps the ETH into WETH, the ERC-20 token form of ETH, and places the order for the seller, who receives what it buys.",
    sources: [{ label: "Eth-flow", href: `${COW_DOCS.ethFlow}#architecture` }],
  },
  {
    term: "Aave's adapter",
    definition:
      "Aave's app can make a position swap, such as a collateral swap or a debt swap, through CoW Protocol. Its adapter places the order from a contract made for that order, often with a flash loan, a loan repaid in the same transaction.",
    sources: [
      { label: "Aave swap features", href: AAVE_SWAPS },
      { label: "Paying debt with flash loans", href: COW_DOCS.payDebt },
    ],
  },
];

const views: readonly [InfoView, ...InfoView[]] = [
  {
    heading: "Wallet page",
    section: "intro",
    body: (
      <ul className={UL}>
        <li>
          The card at the top counts the wallet&apos;s trades and the tokens it sold or bought, with the dates of its
          first and last trade.
        </li>
        <li>Each trade is one Trade log, so an order filled in parts counts once for each part.</li>
        <li>
          Trades that Aave V3&apos;s adapter placed for the wallet are listed with its other trades, and each says so.
        </li>
        <li>
          ETH sold through the Eth-flow contract is not listed, because its Trade log names that contract as owner.
        </li>
      </ul>
    ),
  },
  {
    heading: "Trades",
    section: "intro",
    body: (
      <ul className={UL}>
        <li>
          Each card shows what the order sold and bought, the executed price and the settlement transaction. An order
          that signed a fee shows it as Fee. &ldquo;Settled alone&rdquo; means no other trade was in that settlement.
        </li>
        <li>
          Opening a card reads its settlement, shown as &ldquo;Reading the settlement&hellip;&rdquo; until it arrives.
          Where the solver&apos;s prices match the Trade logs, the card adds the surplus line and the fee line.
        </li>
        <li>
          On a sell order the surplus line reads &ldquo;Received &hellip; more than the sell order&apos;s limit of
          &hellip;&rdquo;, in the token bought. On a buy order it reads &ldquo;Paid &hellip; less than the buy
          order&apos;s limit of &hellip;&rdquo;, in the token sold.
        </li>
        <li>
          The fee line gives the fee in the trade&apos;s price, in tokens and in basis points (hundredths of a percent)
          of the trade. It includes the network cost the solver paid, so small trades show the most.
        </li>
        <li>
          The settlement panel lists the other trades in that settlement that sold and bought the same tokens. It says
          whether they cleared at one price, and its &ldquo;Also settled&rdquo; line names the other pairs.
        </li>
        <li>
          A trade that served an Aave V3 or V4 position swap links to that swap on the Aave position&apos;s timeline.
        </li>
      </ul>
    ),
  },
];

export default function InfoPage() {
  return (
    <ProtocolInfoPage
      session="cow"
      tracks="The Rails CoW Protocol explorer shows every trade a wallet's orders made through CoW Protocol on Ethereum, with what each sold and bought, its price and its settlement. Opening a trade shows its surplus, the fees in its price and the trades settled beside it."
      howItWorks={[
        <>
          A wallet signs an <GlossaryLink term="Order">order</GlossaryLink>, and CoW Protocol gathers open orders into a{" "}
          <GlossaryLink term="Batch auction">batch auction</GlossaryLink>.{" "}
          <GlossaryLink term="Solver">Solvers</GlossaryLink> bid to settle its orders, and CoW Protocol picks the bids
          that give the orders the most. One batch can have several winners.
        </>,
        <>
          Each winning solver sends one transaction, a <GlossaryLink term="Settlement">settlement</GlossaryLink>, to{" "}
          {COW_TERMS.settlement}. Each fill leaves a <GlossaryLink term="Trade log">Trade log</GlossaryLink> naming the
          order&apos;s owner, what it sold and what it bought. Orders trading the same tokens normally share one{" "}
          <GlossaryLink term="Clearing price">clearing price</GlossaryLink>.
        </>,
        <>
          Each order has a <GlossaryLink term="Limit price">limit price</GlossaryLink>, and anything it gets beyond that
          limit is its <GlossaryLink term="Surplus">surplus</GlossaryLink>. The{" "}
          <GlossaryLink term="Fee">fee</GlossaryLink> is taken inside the price, so the amounts traded are after it. An
          older order that signed a fee counts that fee in its amount sold.
        </>,
        <>
          Some orders are placed by a contract for a wallet. ETH is sold through{" "}
          <GlossaryLink term="Eth-flow">Eth-flow</GlossaryLink>, and{" "}
          <GlossaryLink term="Aave's adapter">Aave&apos;s adapter</GlossaryLink> places orders for Aave position swaps.
          Their Trade logs name that contract as the owner, so Rails lists the adapter&apos;s orders under the wallet
          they were placed for and leaves Eth-flow sales out.
        </>,
      ]}
      reads={{
        contracts: [
          {
            name: COW_TERMS.settlementContract,
            address: SETTLEMENT_ADDRESS,
            reads: "every Trade log, and for an opened trade the settlement's input: the signed orders and the prices",
          },
        ],
        how: "The Trade logs come from Rails's server store, which follows Ethereum block by block, and the wallet page names the block it read. A trade's settlement is read when its card opens.",
      }}
      glossary={glossary}
      views={views}
      search="The front door takes a wallet address or an ENS name. On a wallet's page, choosing tokens shows the trades that sold or bought them, and with two chosen a switch keeps the trades between them."
      guide="The (i) under a card says what its figures mean for that wallet or trade, and the ? beside it explains how CoW Protocol trades work. Press a figure to see where Rails read it."
      notCovered="CoW Protocol on chains other than Ethereum, and orders that never traded, aren't covered here."
      docs={{ label: "CoW Protocol documentation", href: COW_DOCS.home }}
    />
  );
}
