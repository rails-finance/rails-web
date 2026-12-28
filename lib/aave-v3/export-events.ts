// The newest events of an Ethereum Aave V3 account in its page's sentences,
// for the page's copy (lib/aave-v3/position-to-markdown.ts; ui-jobs 1244),
// from the rows and the reads the page holds.

import { emodeSwitchHealth, emodeSwitchSentences } from "@/components/protocol/aave-v3/aave-family-emode-switch-card";
import { aaveV3T1Caption } from "@/components/protocol/aave-v3/aave-v3-ct-event-header";
import type { UnseenDebt } from "@/components/shared/unlisted-debt-context";
import { heldAaveV3PositionState } from "@/hooks/useAaveV3PositionState";
import { heldRouterSale } from "@/hooks/useRouterSale";
import { aaveFamilyTerms } from "@/lib/aave-family/terms";
import type { AaveV3MarketKey } from "@/lib/aave-v3/asset-catalog";
import type { AaveV3Neighbours, AaveV3TimelineEvent } from "@/lib/aave-v3/event-neighbours";
import { aaveV3EventProse, aaveV3ExplanationRuns } from "@/lib/aave-v3/event-prose";
import { v3StateRead } from "@/lib/aave-v3/event-state";
import { V3_HEAD_WORDS } from "@/lib/aave-v3/event-templates";
import { aaveFamilyEmodeWords } from "@/lib/aave-v3/head-words";
import { feeLiquidation } from "@/lib/aave-v3/liquidation-fee";
import { hfLabelV3 } from "@/lib/aave-v3/position-state";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { TellEvent } from "@/lib/shared/export-page";
import { isAaveV3Event } from "@/lib/shared/types/event-shape";

export interface AaveV3Held {
  market: AaveV3MarketKey;
  neighbours: ReadonlyMap<string, AaveV3Neighbours>;
  /** The blocks holding several of the owner's transactions, whose cards read nothing. */
  sharedBlocks: ReadonlySet<number>;
  /** How a card reads the event before it, a word where it cannot (useAaveFamilyHistory). */
  readBefore: (number: number) => unknown;
  /** The debts the live read finds that the events do not show. */
  unlisted: UnseenDebt | null;
}

export const tellAaveV3Event =
  ({ market, neighbours, sharedBlocks, readBefore, unlisted }: AaveV3Held): TellEvent =>
  (e) => {
    if (!isAaveV3Event(e)) return null;
    const { wallet, blockNumber: block, txHash } = e;
    const shared = sharedBlocks.has(block);
    const change = e.context.data.emodeSwitch;
    if (change) {
      const { kind, category } = aaveFamilyEmodeWords(change.toId, change.toLabel, V3_HEAD_WORDS);
      const data = shared ? undefined : heldAaveV3PositionState({ wallet, market: `chain:${market}`, block, txHash });
      return {
        title: category ? `${kind} ${V3_HEAD_WORDS.sep} ${category}` : kind,
        sentences: emodeSwitchSentences(
          change,
          aaveFamilyTerms("aave-v3").emode,
          data && emodeSwitchHealth(data),
          hfLabelV3,
        ),
        notLoaded: !shared && !data,
      };
    }
    const { siblings, previous, before } = neighbours.get(e.id) ?? {};
    const fee = feeLiquidation(e.context.data, siblings, MAINNET_CHAIN_ID);
    // A liquidation's fee has no position of its own to read.
    const reads = !shared && !fee;
    const here = reads ? heldAaveV3PositionState({ wallet, market, block, txHash }) : undefined;
    const prior =
      reads && previous
        ? heldAaveV3PositionState({ wallet, market, block: previous.blockNumber, txHash: previous.txHash })
        : undefined;
    const sold =
      e.context.data.eventType === "transfer_out" && !fee
        ? heldRouterSale({ chainId: MAINNET_CHAIN_ID, txHash, wallet, counterparty: e.context.data.counterparty })
        : null;
    const ctx = sold?.sale ? { ...e.context.data, sale: sold.sale } : e.context.data;
    const prose = aaveV3EventProse({
      ctx,
      // A read of the chain at the block has every debt.
      unlisted: here?.sources.balances === "chain-read-at-block" ? null : unlisted,
      protocol: "Aave V3",
      chainId: MAINNET_CHAIN_ID,
      state: v3StateRead(ctx, here, prior),
      owner: wallet,
      siblings,
      previousEvent: previous?.event,
      timestamp: e.timestamp,
      blockNumber: block,
    });
    return {
      title: aaveV3T1Caption(ctx, !!fee, MAINNET_CHAIN_ID, wallet),
      sentences: aaveV3ExplanationRuns(prose).flatMap((run) => run.sentences.map((s) => s.text)),
      notLoaded:
        sold === undefined ||
        (reads && (!here || (previous != null && !prior))) ||
        (before != null && typeof readBefore(before + 1) !== "string"),
    };
  };
