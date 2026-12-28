// The newest events of a Compound V2 account in its page's sentences, for the
// page's copy (lib/compound-v2/position-to-markdown.ts; ui-jobs 1244).

import { compoundV2ActedBy, compoundV2NamedCaption } from "@/components/protocol/compound-v2/compound-v2-event-header";
import type { UnseenDebt } from "@/components/shared/unlisted-debt-context";
import { compoundV2EventProse, compoundV2ExplanationRuns, type CompoundV2Event } from "@/lib/compound-v2/event-prose";
import type { TellEvent } from "@/lib/shared/export-page";
import { isCompoundV2Event } from "@/lib/shared/types/event-shape";

/** `siblings`: each transaction's events, by its hash; `unlisted`: the debts the live read finds that they do not show. */
export const tellCompoundV2Event =
  (siblings: ReadonlyMap<string, CompoundV2Event[]>, unlisted: UnseenDebt | null): TellEvent =>
  (e) => {
    if (!isCompoundV2Event(e)) return null;
    const prose = compoundV2EventProse({
      ctx: e.context.data,
      siblings: siblings.get(e.txHash) ?? [e],
      self: e,
      externalBy: compoundV2ActedBy(e) ?? undefined,
      blockNumber: e.blockNumber,
      unlisted,
    });
    return {
      title: compoundV2NamedCaption(e),
      sentences: compoundV2ExplanationRuns(prose).flatMap((run) => run.sentences.map((s) => s.text)),
    };
  };
