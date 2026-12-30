"use client";

// The Explanation pane (zone Z2) of a Liquity V1 Trove event: the generator's
// sentences (lib/liquity-v1/event-prose.ts, its strings in
// content/liquity-v1/event-prose.yaml), one bullet each, under the three
// event headings when two of them hold two or more bullets. Each figure the
// header also prints echoes the header's receipt.

import type { LiquityV1Context } from "@/lib/shared/types/event-shape";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import { useLedgerDecimals } from "@/components/shared/event-ledger-context";
import { ProseSentenceText, type ProseEcho } from "@/components/shared/prose-sentence-text";
import { liquityV1EventProse, liquityV1ExplanationRuns, type LiquityV1EchoKey } from "@/lib/liquity-v1/event-prose";
import {
  closeRepaidProv,
  collDeltaProv,
  debtDeltaProv,
  liqSurplusProv,
  liqTakenProv,
  receivedProv,
  type LiquityV1Coords,
} from "@/lib/liquity-v1/event-provenance";
import { COLLATERAL_SYMBOL, DEBT_SYMBOL } from "@/lib/liquity-v1/asset-catalog";
import {
  LIQUITY_V1_RESERVE,
  drawOf,
  lessReserveExact,
  liquidationSplit,
  sidesOf,
  type LiquityV1LiquidationSplit,
} from "@/lib/liquity-v1/event-figures";
import {
  useLiquityV1EventReadState,
  useLiquityV1LiquidationSplit,
  type LiquityV1EventRead,
} from "@/lib/liquity-v1/use-event-read";
import type { LiquityV1OwnerOutcome } from "@/lib/liquity-v1/owner-outcome";
import { liquityV1EventPrice, liquityV1EventPriceExact } from "@/lib/liquity-v1/event-price";

export interface LiquityV1EventExplainerProps {
  ctx: LiquityV1Context;
  txHash?: string;
  blockNumber?: number;
  /** The Trove's owner: the receipt read filters on it. */
  wallet?: string;
  /** On a liquidation, what the Trove's life left its owner. */
  ownerOutcome?: LiquityV1OwnerOutcome | null;
  /** "lead": the first sentence alone, the event page's title (rails-ops
   *  decision 0045, "Ruled since"); "rest": every bullet after it, the page's
   *  pane. Unset: every bullet, the timeline card's pane. */
  part?: "lead" | "rest";
}

/** The event's "?" modal (it depends on the event's kind only). */
export function liquityV1LearnMoreContent(ctx: LiquityV1Context): LearnMoreContent {
  return liquityV1EventProse({ ctx }).L5.content;
}

/** The header's receipt each echoed figure registers against. The header
 *  prints a bare magnitude on opens, adjusts, redemptions and liquidations and
 *  a signed one on a close, so the echo keys its value the same way. */
function echoFor(
  key: LiquityV1EchoKey,
  ctx: LiquityV1Context,
  coords: LiquityV1Coords,
  read: LiquityV1EventRead | null,
  liq: LiquityV1LiquidationSplit | null,
): ProseEcho | null {
  const s = sidesOf(ctx);
  const labeled = ctx.eventType !== "closeTrove";
  switch (key) {
    case "coll_change":
      if (liq)
        return {
          info: liqTakenProv(coords, ctx, liq),
          value: chainTruthDeltaValue(-liq.taken, labeled, liq.takenExact),
          symbol: COLLATERAL_SYMBOL,
        };
      return {
        info: collDeltaProv(coords, {
          after: ctx.collAfter,
          before: ctx.collBefore,
        }),
        value: chainTruthDeltaValue(s.collDelta, labeled, ctx.collDelta),
        symbol: COLLATERAL_SYMBOL,
      };
    case "surplus":
      return liq
        ? {
            info: liqSurplusProv(coords, liq.from, read?.liquidation),
            value: chainTruthDeltaValue(-liq.surplus, labeled, liq.surplusExact),
            symbol: COLLATERAL_SYMBOL,
          }
        : null;
    case "debt_change":
      return {
        info: debtDeltaProv(coords, {
          after: ctx.debtAfter,
          before: ctx.debtBefore,
        }),
        value: chainTruthDeltaValue(s.debtDelta, labeled, ctx.debtDelta),
        symbol: DEBT_SYMBOL,
      };
    case "received": {
      const draw = drawOf(ctx, read);
      return draw
        ? {
            info: receivedProv(coords, ctx, draw),
            value: chainTruthDeltaValue(Number(draw.received), labeled, draw.received),
            symbol: DEBT_SYMBOL,
          }
        : null;
    }
    case "repaid":
      return {
        info: closeRepaidProv(coords, ctx.debtBefore),
        value: chainTruthDeltaValue(
          -Math.max(0, Math.abs(s.debtDelta) - LIQUITY_V1_RESERVE),
          false,
          lessReserveExact(ctx) ?? undefined,
        ),
        symbol: DEBT_SYMBOL,
      };
  }
}

export function LiquityV1EventExplainer(props: LiquityV1EventExplainerProps) {
  // The same read the opened grid makes; the hooks share one request.
  const { read } = useLiquityV1EventReadState(props.txHash, props.wallet);
  const liquidation = useLiquityV1LiquidationSplit(props.ctx, props.txHash, props.wallet);
  return <LiquityV1Explanation {...props} read={read} liquidation={liquidation} />;
}

/** The bullets with the event's read in hand; null while it is out. */
export function LiquityV1Explanation({
  ctx,
  txHash,
  blockNumber,
  ownerOutcome,
  part,
  read,
  liquidation = { split: liquidationSplit(ctx, null, read ?? ctx.eventRead), pending: false },
}: LiquityV1EventExplainerProps & {
  read: LiquityV1EventRead | null;
  /** How a liquidation's ETH divides; unset, what the row and `read` say. */
  liquidation?: ReturnType<typeof useLiquityV1LiquidationSplit>;
}) {
  const coords: LiquityV1Coords = { txHash, blockNumber, priceExact: liquityV1EventPriceExact(ctx, read) };
  const collDecimals = useLedgerDecimals("collateral");
  const prose = liquityV1EventProse({
    ...{ ctx, read, price: liquityV1EventPrice(ctx, read) },
    ...{ ownerOutcome, liquidation, collDecimals },
  });
  const echo = (key: LiquityV1EchoKey) => echoFor(key, ctx, coords, read, liquidation.split);
  const lead = prose.L4[0];
  if (part === "lead") return lead ? <ProseSentenceText s={lead} echo={echo} /> : null;
  const items = liquityV1ExplanationRuns(prose).flatMap((run) =>
    run.sentences
      .filter((s) => part !== "rest" || s !== lead)
      .map((s) => {
        const node = <ProseSentenceText key={s.sentence_id} s={s} echo={echo} />;
        return run.heading ? { group: run.heading, node } : node;
      }),
  );
  return <ProseExplainer items={items} />;
}
