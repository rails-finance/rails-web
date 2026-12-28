// The newest events of an Ethereum Compound V3 account in its page's
// sentences, for the page's copy (lib/compound/position-to-markdown.ts;
// ui-jobs 1244).

import { compoundExternal, heldSmartAccount } from "@/components/protocol/compound/compound-event-explainer";
import { marketOf } from "@/lib/compound/asset-catalog";
import { compoundEventProse, compoundExplanationRuns, type CompoundEvent } from "@/lib/compound/event-prose";
import { compoundT1Caption } from "@/lib/compound/head-words";
import { compoundRowLabel } from "@/lib/compound/row-facts";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { TellEvent } from "@/lib/shared/export-page";
import { isCompoundEvent } from "@/lib/shared/types/event-shape";

/** `siblings`: each transaction's events, by its hash. */
export const tellCompoundEvent =
  (siblings: ReadonlyMap<string, CompoundEvent[]>): TellEvent =>
  (e) => {
    if (!isCompoundEvent(e)) return null;
    const ctx = e.context.data;
    const market = marketOf(ctx.market);
    const smart = heldSmartAccount(e, MAINNET_CHAIN_ID);
    const external = compoundExternal(ctx, e.wallet, MAINNET_CHAIN_ID, smart ?? false);
    const prose = compoundEventProse({ ctx, market, siblings: siblings.get(e.txHash) ?? [e], self: e, external });
    return {
      title: compoundT1Caption(ctx, compoundRowLabel(ctx, e.actionLabel, market.baseDecimals), market.baseDecimals),
      sentences: compoundExplanationRuns(prose).flatMap((run) => run.sentences.map((s) => s.text)),
      // Its card reads whether a bundler sent the owner's operation on opening.
      notLoaded: external != null && smart === undefined,
    };
  };
