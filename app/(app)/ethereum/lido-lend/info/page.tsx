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
      "Only Lido's LidoLendOwner contract can create a Lido Lend market. Each market has fixed terms: the token lent, the collateral, the oracle, the interest rate model and the LLTV.",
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
      "The Lido DAO appoints committees to run the markets. The Lend Operational Committee configures them through Easy Track motions; the Lend Risk Steward Committee can only tighten a market's settings or freeze it; the Lend Emergency Brakes Committee can pause a market; guardians screen new collateral and can delay it or ban an account.",
    sources: [D.committees, D.governance],
  },
  {
    term: "Collateral activation",
    definition:
      "New collateral protects the position at once and counts toward borrow capacity only once it is active. The activation delay is 2 hours with no recent inflow, rising to 8 hours as the market's recent collateral inflow approaches 1,000 wstETH, and each guardian suspect report adds 12 hours. Activation completes once the guardians have reviewed past the end of the delay, or after 48 hours without that coverage. A supply below 1 wstETH reverts; one below 10 wstETH is held as dust, with no timer.",
    sources: [D.glossary, D.market],
  },
  {
    term: "Dust",
    definition:
      "A supply of collateral below 10 wstETH, the amount that starts activation, is held as dust: inactive and with no timer. A supply below 1 wstETH, the market's minimum deposit, reverts.",
    sources: [D.market, D.glossary],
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
      "A freeze stops new borrowing, collateral withdrawal while debt remains and the maturation of activating collateral. Supply, collateral supply, repayment, lender withdrawal, liquidation and settlement stay available. The market's steward, the Lend Risk Steward Committee, can freeze it; unfreezing takes an Easy Track motion of the Lend Operational Committee.",
    sources: [D.committees, D.governance, D.architecture],
  },
  {
    term: "Pause",
    definition:
      "The Lend Emergency Brakes Committee can pause a market's controller once per registration, through Lido Lend's CircuitBreaker, for a fixed time: 21 days in the initial configuration. The pause blocks every action that passes through the controller, repayment, lender withdrawal, liquidation, settlement and explicit interest accrual included. Interest keeps accruing, and the pause expires at the end of its time.",
    sources: [D.committees, D.governance, D.glossary],
  },
  {
    term: "Guardian ban",
    definition:
      "When guardian flags on an account reach the quorum, the account is banned in that market. A borrow reverts when its caller, the debt's owner or the loan's receiver is banned, and the account's activating collateral cannot mature. A ban does not block repayment, liquidation, settlement or collateral withdrawal. An Easy Track motion of the Lend Operational Committee clears it.",
    sources: [D.committees, D.glossary, D.governance],
  },
  {
    term: "Lender vault",
    definition:
      "LidoLendERC4626 is the vault depositors lend through. It holds one supply position in its market, and each depositor holds vault shares, which the explorer lists as a position.",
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
      notCovered="Staking ETH for stETH is on the Lido explorer."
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
              and exits, activation steps, freezes, pauses and bans.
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
