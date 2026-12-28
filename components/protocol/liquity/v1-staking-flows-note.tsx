// The Lifetime flows panel's "?" for a Liquity V1 LQTY
// stake (lib/liquity-v1/staking-flow-timelines.ts).

import type { LearnMoreContent } from "@/components/shared/learn-more-modal";

const DOCS = "https://docs.liquity.org/liquity-v1/faq/staking";

export function liquityV1StakeFlowsContent(): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro: "The bar adds up the stake's touches in LQTY, and the line under it draws the stake at the end of each day.",
    stepsHeading: "How it's built:",
    steps: ["LQTY: staked, less unstaked, is the stake."],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "LQTY staking",
        text: "LQTY staked in LQTYStaking earns a share of the protocol's fees: the borrowing fees in LUSD and the redemption fees in ETH, in proportion to the stake.",
        sources: [{ label: "Liquity docs", url: DOCS }],
      },
      {
        bold: "Touch",
        text: "a stake, an unstake or a claim (an unstake of 0). Every touch pays out the fees paid in since the last one.",
      },
    ],
    links: [{ label: "Liquity docs", url: DOCS }],
  };
}
