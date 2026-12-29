// A Liquity V2 fork's Trove events in the page's sentences, for the position's
// copy (lib/shared/liquity-fork-position-markdown.ts; ui-jobs 1244), and what
// the card and the copy both read of an event.

import {
  claimSentences,
  type CollSurplusClaimEvent,
} from "@/components/protocol/liquity-family/coll-surplus-claim-words";
import type { CollSurplusState } from "@/components/protocol/liquity-family/coll-surplus-context";
import type { LiquityForkDeployment } from "@/components/protocol/liquity-fork/liquity-fork-event-card";
import { liquityEventDecimals } from "@/lib/liquity/event-ledgers";
import { liquityT1Caption } from "@/lib/liquity/event-prose";
import { redemptionPath } from "@/lib/liquity-fork/shutdown";
import { withCollDecimals } from "@/lib/shared/coll-figure";
import { eventClauses } from "@/lib/shared/explainer-prose";
import type { TellEvent } from "@/lib/shared/export-page";
import type { FocusEvent } from "@/lib/shared/flow-focus";
import type { FlowModel } from "@/lib/shared/flows-timeline";
import { claimMarkdownLabel } from "@/lib/shared/liquity-coll-surplus-claim";
import { recordedShutdown } from "@/lib/shared/liquity-family-shutdown";
import {
  liquityForkEventSlots,
  type LiquityForkEventContext,
  type LiquityForkEventFacts,
} from "@/lib/shared/liquity-fork-explainer-clauses";
import { liquityForkT1Words } from "@/lib/shared/liquity-fork-head-words";
import type { LiquityForkCoords } from "@/lib/shared/liquity-fork-provenance";
import { clauseWords, sentenceWords } from "@/lib/shared/sentence-words";
import { isCollSurplusClaimEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

type ForkEvent = BaseActivityEvent & { context: { data: LiquityForkEventContext } };

/** Where an event's figures come from. */
export const forkEventCoords = ({ txHash, blockNumber, context: { data: ctx } }: ForkEvent): LiquityForkCoords => ({
  txHash,
  blockNumber,
  collateralType: ctx.collateralSymbol,
  isBatched: ctx.isBatched,
  priceExact: ctx.priceAtBlock?.exact,
  ...(ctx.eventType === "transferTrove" ? { carried: true } : {}),
});

/** A redemption on a shut-down branch is the urgent path (redemptionPath);
 *  the branch's shutdown is the catalog's record, no read of its own. */
export const forkEventFacts = (
  family: string,
  { timestamp, context: { data: ctx } }: ForkEvent,
): LiquityForkEventFacts => ({
  redemption: redemptionPath(timestamp, recordedShutdown(family, ctx.collateralSymbol)?.shutdown.at),
});

/** The zero-delta adjust, as the timeline's transform classifies it. */
export const forkNoChange = (event: BaseActivityEvent): boolean => event.actionType === "adjustTrove_noChange";

export interface ForkHeld {
  is: (e: BaseActivityEvent) => boolean;
  /** The page's replay, whose ledgers set the decimals of a collateral figure. */
  focus: { model: FlowModel | null; events: FocusEvent[] } | null;
  /** The liquidation's surplus, where it was read. */
  surplus: CollSurplusState | null;
}

/** An event's word and sentences; null for another family's. */
export const tellForkEvent =
  (fork: Pick<LiquityForkDeployment, "family" | "words" | "provs" | "minDebt">, held: ForkHeld): TellEvent =>
  (e, notes) => {
    if (isCollSurplusClaimEvent(e)) {
      const said = claimSentences(e as CollSurplusClaimEvent).map((s) => sentenceWords(s, notes));
      return {
        title: claimMarkdownLabel(e.context.data),
        sentences: said.every((s) => s != null) ? said : null,
      };
    }
    if (!held.is(e)) return null;
    const event = e as ForkEvent;
    const ctx = event.context.data;
    const { model, events } = held.focus ?? { model: null, events: [] };
    const decimals = model ? liquityEventDecimals(model, events, e.id, "collateral") : null;
    const { surplus } = held;
    const surplusClaimed = surplus?.creditTx.toLowerCase() === e.txHash.toLowerCase() ? surplus.claimed : null;
    return {
      title: liquityT1Caption(
        liquityForkT1Words(ctx, { noChange: forkNoChange(e), minDebt: fork.minDebt, surplusClaimed }),
      ),
      sentences: withCollDecimals(decimals, () =>
        clauseWords(
          eventClauses(
            liquityForkEventSlots(
              ctx,
              forkEventCoords(event),
              fork.words,
              fork.provs,
              forkEventFacts(fork.family, event),
            ),
          ),
          notes,
        ),
      ),
    };
  };
