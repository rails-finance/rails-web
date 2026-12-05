// focus: the explorer's explainer; the shell's gate stands over the explorer
// About this explorer — the page on the rail's sub-nav, drawn on the typed
// template (rails-ops standards/info-page-template.md). Every glossary term
// links the page of Lido's docs it rests on.

import Link from "next/link";
import { GlossaryLink, ProtocolInfoPage, type InfoTerm } from "@/components/shared/protocol-info-page";
import { infoMetadata } from "@/lib/shared/page-metadata";
import { protocolForSession } from "@/lib/shared/protocols";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { LIDO_LEND_DOCS, lidoLendMarketHref, WETH_WSTETH_MARKET } from "@/lib/lido-lend/deployment";

export const metadata = infoMetadata("lido-lend");

const D = LIDO_LEND_DOCS;
const LIDO = protocolForSession("lido")?.href ?? "/ethereum/lido";
const MARKET = lidoLendMarketHref(WETH_WSTETH_MARKET.id);

const GLOSSARY: readonly [InfoTerm, ...InfoTerm[]] = [
  {
    term: "Market creation",
    definition:
      "Only Lido's LidoLendOwner contract can create a Lido Lend market. Each market has fixed terms: the token lent, the collateral, the oracle, the interest rate model and the liquidation loan-to-value.",
    sources: [D.architecture, D.governance],
  },
  {
    term: "Market controller",
    definition:
      "Each market has a controller, a contract the core calls before most actions. It holds the supply cap, the freeze and pause states, the guardian bans and each account's collateral activation.",
    sources: [D.architecture],
  },
  {
    term: "Committees",
    definition:
      "Lido DAO appoints committees to run the markets. Risk stewards adjust parameters such as the supply cap within set bounds; the emergency brakes committee can pause a market; guardians watch new collateral and can delay it or ban an account.",
    sources: [D.committees],
  },
  {
    term: "Collateral activation",
    definition:
      "New collateral waits out an activation delay before it counts toward borrow capacity: 2 hours, up to 8 if a guardian flags it, and 48 hours while no guardian covers the market. Until then it is activating: it still protects the position in a liquidation.",
    sources: [D.glossary, D.market],
  },
  {
    term: "Dust",
    definition:
      "A supply of collateral below 10 wstETH, the amount that starts activation, is held as dust: inactive and with no timer. A supply below 1 wstETH is refused.",
    sources: [D.market],
  },
  {
    term: "Settlement",
    definition:
      "A lender can cancel part of their supply against a borrower's debt and take the borrower's collateral at the oracle price, with no liquidation incentive. A market enables settlement when it is created; WETH / wstETH has it on.",
    sources: [D.glossary, D.architecture],
  },
  {
    term: "Fallback exit",
    definition:
      "When the lender vault cannot pay a withdrawal from idle WETH, a depositor can take what WETH there is and settle the rest against borrowers, receiving their wstETH.",
    sources: [D.glossary, D.architecture],
  },
  {
    term: "Freeze",
    definition:
      "Stewards can freeze a market: no new supply and no new borrowing, while repayment, withdrawal and liquidation go on. Only an address with the unfreezer role lifts it.",
    sources: [D.committees, D.glossary],
  },
  {
    term: "Pause",
    definition:
      "The circuit breaker can pause a market for a set time, 21 days by default and between 5 and 60 days. Interest keeps accruing while it is paused, and the pause lapses when its time runs out.",
    sources: [D.committees, D.glossary],
  },
  {
    term: "Guardian ban",
    definition:
      "A guardian can ban an account from a market through the GuardianSignals contract. A banned account cannot open new borrowing or activate collateral until the ban is cleared.",
    sources: [D.committees, D.glossary],
  },
  {
    term: "Lender vault",
    definition:
      "LidoLendERC4626 is the vault depositors lend through. It holds one supply position in its market, so the explorer shows the depositors' lending as that one position.",
    sources: [D.architecture, D.contracts],
  },
];

export default function InfoPage() {
  return (
    <ProtocolInfoPage
      session="lido-lend"
      tracks={
        <>
          The Rails Lido Lend explorer shows every position in Lido Lend&apos;s markets on Ethereum, each one replayed
          from its events, and{" "}
          <Link href={MARKET} className={INLINE_LINK}>
            the WETH / wstETH market
          </Link>{" "}
          with its controls.
        </>
      }
      notCovered="Staking ETH for stETH is on the Lido explorer. Positions held through the lender vault show as the vault's one position."
      howItWorks={[
        <>
          Lido Lend is Lido&apos;s lending protocol, a fork of Morpho Blue. In the WETH / wstETH market a borrower posts
          wstETH and borrows WETH, and a lender supplies WETH and earns the interest borrowers pay. Staking is on the{" "}
          <Link href={LIDO} className={INLINE_LINK}>
            Lido explorer
          </Link>
          .
        </>,
        <>
          Lido sets the markets up:{" "}
          <GlossaryLink term="Market creation">only its owner contract creates one</GlossaryLink>, and each has a{" "}
          <GlossaryLink term="Market controller">controller</GlossaryLink> that{" "}
          <GlossaryLink term="Committees">Lido&apos;s committees</GlossaryLink> act through.
        </>,
        <>
          New collateral goes through <GlossaryLink term="Collateral activation">activation</GlossaryLink> before it
          backs borrowing, so a position&apos;s collateral can be part active and part activating.
        </>,
        <>
          Besides liquidation, a borrower&apos;s debt can end in a{" "}
          <GlossaryLink term="Settlement">settlement</GlossaryLink> or a depositor&apos;s{" "}
          <GlossaryLink term="Fallback exit">fallback exit</GlossaryLink>. A market can be{" "}
          <GlossaryLink term="Freeze">frozen</GlossaryLink> or <GlossaryLink term="Pause">paused</GlossaryLink>.
        </>,
        <>
          The market&apos;s oracle prices wstETH in WETH from stETH&apos;s share rate, counting one stETH as one ETH, so
          every figure is in WETH or wstETH. Lido Lend has no USD price feed.
        </>,
      ]}
      glossary={GLOSSARY}
      views={[
        {
          heading: "Listing",
          section: "positions",
          body: (
            <p>
              The listing shows one card for each side of a position: a borrow with its collateral and debt, a supply in
              the market, or a holding of the lender vault&apos;s shares. A side is Open while it holds collateral,
              debt, supply or vault shares. Search by address or ENS name.
            </p>
          ),
        },
        {
          heading: "Position page",
          section: "positions",
          body: (
            <p>
              The position page merges an account&apos;s sides in the market, and its timeline lists every event: Morpho
              Blue&apos;s supply, borrow and liquidation, and the kinds Lido adds, such as settlements, vault deposits
              and exits, activation steps, freezes, pauses and bans. How much collateral is active is a read of the
              market&apos;s controller that comes later.
            </p>
          ),
        },
        {
          heading: "Markets",
          section: "markets",
          body: (
            <p>
              The{" "}
              <Link href={MARKET} className={INLINE_LINK}>
                market page
              </Link>{" "}
              states the market&apos;s totals, its supply cap, whether it is frozen or paused and how often each has
              changed, its settlement setting, the lender vault and its fixed terms.
            </p>
          ),
        },
      ]}
      docs={{ label: "Lido Lend documentation", href: D.home.href }}
    />
  );
}
