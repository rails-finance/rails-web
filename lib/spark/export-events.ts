// The newest events of a SparkLend account in its page's sentences, for the
// page's copy (lib/spark/position-to-markdown.ts; ui-jobs 1244, 1300), from the
// rows and the reads the page holds.

import { emodeSwitchHealth, emodeSwitchSentences } from "@/components/protocol/aave-v3/aave-family-emode-switch-card";
import { sparkT1Caption } from "@/components/protocol/spark/spark-event-header";
import type { UnseenDebt } from "@/components/shared/unlisted-debt-context";
import { heldAaveV3PositionState } from "@/hooks/useAaveV3PositionState";
import { aaveFamilyTerms } from "@/lib/aave-family/terms";
import type { AaveV3Neighbours } from "@/lib/aave-v3/event-neighbours";
import { aaveFamilyEmodeWords } from "@/lib/aave-v3/head-words";
import { hfLabelV4 } from "@/lib/aave-v4/format";
import type { TellEvent } from "@/lib/shared/export-page";
import { soleFlowAddress } from "@/lib/shared/format-event";
import { isSparkEvent } from "@/lib/shared/types/event-shape";
import { sparkEventProse, sparkExplanationRuns } from "@/lib/spark/event-prose";
import { sparkEventState } from "@/lib/spark/event-state";
import { SPARK_HEAD_WORDS } from "@/lib/spark/event-templates";
import { sparkFeeLiquidation, type SparkTimelineEvent } from "@/lib/spark/liquidation-fee";

export interface SparkHeld {
  neighbours: ReadonlyMap<string, AaveV3Neighbours<SparkTimelineEvent>>;
  /** The blocks holding several of the owner's transactions, whose cards read nothing. */
  sharedBlocks: ReadonlySet<number>;
  /** How a card reads the event before it, a word where it cannot (useAaveFamilyHistory). */
  readBefore: (number: number) => unknown;
  /** The debts the live read finds that the events do not show. */
  unlisted: UnseenDebt | null;
}

export const tellSparkEvent =
  ({ neighbours, sharedBlocks, readBefore, unlisted }: SparkHeld): TellEvent =>
  (e) => {
    if (!isSparkEvent(e)) return null;
    const { wallet, blockNumber: block, txHash } = e;
    const ctx = e.context.data;
    const shared = sharedBlocks.has(block);
    const change = ctx.emodeSwitch;
    if (change) {
      const { kind, category } = aaveFamilyEmodeWords(change.toId, change.toLabel, SPARK_HEAD_WORDS);
      const data = shared ? undefined : heldAaveV3PositionState({ wallet, market: "spark", block, txHash });
      return {
        title: category ? `${kind} ${SPARK_HEAD_WORDS.sep} ${category}` : kind,
        sentences: emodeSwitchSentences(
          change,
          aaveFamilyTerms("spark").emode,
          data && emodeSwitchHealth(data),
          hfLabelV4,
        ),
        notLoaded: !shared && !data,
      };
    }
    const { siblings, previous, before } = neighbours.get(e.id) ?? {};
    const feeOf = sparkFeeLiquidation(ctx, siblings);
    // A liquidation's fee has no position of its own to read.
    const reads = !shared && !feeOf;
    const here = reads ? heldAaveV3PositionState({ wallet, market: "spark", block, txHash }) : undefined;
    const prior =
      reads && previous
        ? heldAaveV3PositionState({ wallet, market: "spark", block: previous.blockNumber, txHash: previous.txHash })
        : undefined;
    const reserveAddress = soleFlowAddress(e.flows, ctx.reserveSymbol);
    const prose = sparkEventProse({
      ctx,
      owner: wallet,
      siblings,
      state: sparkEventState(ctx, reserveAddress, here, prior),
      reserveAddress,
      // A read of the chain at the block has every debt.
      unlisted: here?.sources.balances === "chain-read-at-block" ? null : unlisted,
    });
    return {
      title: sparkT1Caption(ctx, feeOf),
      sentences: sparkExplanationRuns(prose).flatMap((run) => run.sentences.map((s) => s.text)),
      notLoaded:
        (reads && (!here || (previous != null && !prior))) ||
        (before != null && typeof readBefore(before + 1) !== "string"),
    };
  };
