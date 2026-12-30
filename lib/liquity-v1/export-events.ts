// The newest events of a Liquity V1 Trove in its page's sentences, for the
// page's copy (lib/liquity-v1/position-to-markdown.ts; ui-jobs 1244), from what
// the page and the cards opened on it have read.

import {
  claimSentences,
  type CollSurplusClaimEvent,
} from "@/components/protocol/liquity-family/coll-surplus-claim-words";
import { drawOf, liquidationSplit } from "@/lib/liquity-v1/event-figures";
import { liquityV1EventPrice } from "@/lib/liquity-v1/event-price";
import { liquityV1EventProse, liquityV1ExplanationRuns } from "@/lib/liquity-v1/event-prose";
import { V1_WORDS } from "@/lib/liquity-v1/event-templates";
import { liquityV1T1Caption, liquityV1T1Words } from "@/lib/liquity-v1/head-words";
import type { LiquityV1OwnerOutcome } from "@/lib/liquity-v1/owner-outcome";
import type { LiquityV1EventRead, LiquityV1Surplus } from "@/lib/liquity-v1/use-event-read";
import { liquityEventDecimals } from "@/lib/liquity/event-ledgers";
import type { TellEvent } from "@/lib/shared/export-page";
import type { FocusEvent } from "@/lib/shared/flow-focus";
import type { FlowModel } from "@/lib/shared/flows-timeline";
import { sentenceWords } from "@/lib/shared/sentence-words";
import { isCollSurplusClaimEvent, isLiquityV1Event } from "@/lib/shared/types/event-shape";

export interface LiquityV1Held {
  readOf: (tx: string, wallet?: string) => LiquityV1EventRead | null;
  /** The page's replay, whose ledgers set the decimals of a collateral figure. */
  focus: { model: FlowModel | null; events: FocusEvent[] } | null;
  /** On a liquidated life, what it left its owner. */
  ownerOutcome: LiquityV1OwnerOutcome | null;
  /** The surplus the life's last event left, where it was read. */
  surplus: (Pick<LiquityV1Surplus, "surplusRaw" | "claimed"> & { tx: string }) | null;
  /** What the CollSurplusPool credited in wei for the life's last event, "0" where it credited nothing; null
   *  where it was not read. */
  credit?: { tx: string; raw: string } | null;
}

export const tellLiquityV1Event =
  ({ readOf, focus, ownerOutcome, surplus, credit }: LiquityV1Held): TellEvent =>
  (e, notes) => {
    if (isCollSurplusClaimEvent(e)) {
      const said = claimSentences(e as CollSurplusClaimEvent).map((s) => sentenceWords(s, notes));
      return { title: V1_WORDS.claim_head, sentences: said.every((s) => s != null) ? said : null };
    }
    if (!isLiquityV1Event(e)) return null;
    const ctx = e.context.data;
    const read = readOf(e.txHash, e.wallet);
    const price = liquityV1EventPrice(ctx, read);
    const liquidated = ctx.eventType === "liquidation";
    const creditRaw = credit?.tx.toLowerCase() === e.txHash.toLowerCase() ? credit.raw : null;
    const liquidation = { split: liquidationSplit(ctx, creditRaw, read ?? ctx.eventRead), pending: false };
    const prose = liquityV1EventProse({
      ...{ ctx, read, price, ownerOutcome: liquidated ? ownerOutcome : null, liquidation },
      collDecimals: focus?.model ? liquityEventDecimals(focus.model, focus.events, e.id, "collateral") : null,
    });
    const credited = surplus?.tx.toLowerCase() === e.txHash.toLowerCase() ? surplus : null;
    const draws = Number(ctx.debtDelta) > 0;
    return {
      title: liquityV1T1Caption(
        liquityV1T1Words(ctx, { surplusClaimed: credited?.claimed, surplusRaw: credited?.surplusRaw }),
      ),
      sentences: liquityV1ExplanationRuns(prose).flatMap((run) => run.sentences.map((s) => s.text)),
      // A liquidation needs what the life's receipts add up to; a Trove left
      // with debt, the price; a draw, what the owner received and the fee.
      notLoaded: liquidated
        ? !ownerOutcome
        : !read && ((Number(ctx.debtAfter) > 0 && price == null) || (draws && !drawOf(ctx, null))),
    };
  };
