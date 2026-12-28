// The Lifetime flows panel's "?" for a Liquity V1
// stability-pool deposit (lib/liquity-v1/sp-flow-timelines.ts; decision 0022).

import type { LearnMoreContent } from "@/components/shared/learn-more-modal";

const DOCS = "https://docs.liquity.org";

export function liquityV1DepositFlowsContent(): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro:
      "The bar adds up the deposit's touches in LUSD, and the line under it draws the deposit at the end of each day.",
    stepsHeading: "How it's built:",
    steps: [
      "LUSD: deposited, less withdrawn and burned by liquidations, is the deposit.",
      "A day whose deposit is not known is left empty: liquidations used some of it before the next touch, and the pool records how much only then.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Stability Pool",
        text: "LUSD deposited in the pool repays the debt of liquidated Troves; each liquidation burns a share of every deposit and pays ETH in its place. The protocol also issues LQTY to depositors.",
        sources: [{ label: "Liquity docs", url: DOCS }],
      },
      {
        bold: "Touch",
        text: "an operation on the deposit (a deposit, a withdrawal or a claim). The pool writes what liquidations did to the deposit only then, and every touch pays out the ETH and LQTY gained.",
      },
    ],
    links: [{ label: "Liquity docs", url: DOCS }],
  };
}
