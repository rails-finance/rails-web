// A Uniswap or PancakeSwap position's Learn more: how its amounts, prices and
// fees are worked out, and who can change its pool.

import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import { protocolName } from "./deployments";
import type { PoolPosition } from "./position";
import { poolTerms } from "./words";

export function uniswapFlowsContent(p: PoolPosition): LearnMoreContent {
  const [B, Q] = [p.base.symbol, p.quote.symbol];
  const at =
    p.version === "v4"
      ? "just before it"
      : "at that event, worked out from the two tokens a deposit or a withdrawal moved";
  return {
    title: `How a ${protocolName(p.protocol)} position works`,
    intro: `A position supplies ${B} and ${Q} to a pool, between the two prices its owner chose, and earns part of the pool's swap fees.`,
    stepsHeading: "How it earns:",
    steps: [
      "Each swap pays the pool's fee to the liquidity in range at that moment. Outside its range a position earns no fees.",
      `The two amounts follow the price: as it moves, the position trades one token for the other. Outside the range it holds only one of them.`,
      ...(p.version === "v3"
        ? [
            "A collection pays out withdrawn tokens and fees together. Tokens withdrawn and not yet collected are counted first, and the rest is fees.",
          ]
        : ["Every deposit and withdrawal also settles the fees earned since the event before it."]),
      ...(p.staked
        ? ["A staked position keeps earning the pool's swap fees, and earns CAKE while it is in range."]
        : []),
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Prices",
        text: `Each event is valued in ${Q} at the pool's price ${at}. Where that gives none, the nearest price read within ${NEAR_DAYS} days is used, and with none the event has its token amounts alone.`,
      },
      {
        bold: "Between events",
        text: "The liquidity does not change, so the two amounts on a day follow from that day's price. The pool's price is read once a day for the last 30 days.",
      },
      {
        bold: "Impermanent loss",
        text: "How much less the position is worth now than the tokens it held 30 days ago, both at today's price. With fees adds the 30-day fees to what it is worth now, and says how far that is ahead of holding those tokens or behind it.",
      },
      { bold: "Share", text: "The position's part of the liquidity in range now, the part that earns fees." },
      {
        bold: "Full range fees",
        text: "What a full-range position in this pool earned in fees in 30 days, as a share of its value. A donation to the pool counts as a fee.",
      },
      { bold: "The pool's terms", text: poolTerms(p).join(" ") },
    ],
  };
}
