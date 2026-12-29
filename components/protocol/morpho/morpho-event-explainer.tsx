"use client";

// The Explanation pane (zone Z2) of a Morpho event: the generator's sentences
// (lib/morpho/event-prose.ts, its strings in content/morpho/event-prose.yaml),
// one bullet each, under the three event headings when two of them hold two
// or more bullets. Each figure the header or the forensics block also prints
// echoes that receipt. The "?" modal depends on the event's kind only. The
// event page's card passes the first sentence as its title
// (`MorphoExplainerLead`, rails-ops decision 0045, "Ruled since") and the pane
// opens on the second (`leadOnTitle`).

import { CARD_READS } from "@/lib/shared/card-reads";
import type { MorphoContext } from "@/lib/shared/types/event-shape";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import { ProseSentenceText, type ProseEcho } from "@/components/shared/prose-sentence-text";
import {
  assetsDeltaProv,
  liqClearedValueProv,
  liqSeizedValueProv,
  type MorphoCoords,
} from "@/lib/morpho/event-provenance";
import { morphoEventProse, morphoExplanationRuns, type MorphoEchoKey } from "@/lib/morpho/event-prose";
import { morphoEventModal } from "@/lib/morpho/event-templates";
import { useUnseenDebt } from "@/components/shared/unlisted-debt-context";
import { useChainId } from "@/lib/shared/chain-context";
import { useMorphoAtBlock } from "@/hooks/useMorphoAtBlock";
import { useCaptureSource } from "@/lib/shared/capture-source";
import { useMorphoNeighbours } from "@/lib/morpho/timeline-neighbours";
import { isPendlePt } from "@/lib/morpho/pendle-pt";
import { formatNumber } from "@/lib/utils/format";

export interface MorphoEventExplainerProps {
  ctx: MorphoContext;
  txHash?: string;
  blockNumber?: number;
  /** The event's id, to find its neighbours (lib/morpho/timeline-neighbours). */
  eventId?: string;
  /** The event page states the first sentence as its title: the pane leaves
   *  it out. */
  leadOnTitle?: boolean;
}

/** The event's "?" modal (it depends on the event's kind, and on whether the
 *  collateral is a Pendle principal token). */
export function morphoLearnMoreContent(ctx: MorphoContext): LearnMoreContent {
  return morphoEventModal(ctx.eventType, { pt: isPendlePt(ctx.collateralSymbol) });
}

/** The receipt each echoed figure registers against: the moved amount the
 *  event header prints, and the liquidation's two legs the forensics block
 *  prints (same vocabulary, coordinates and value, so the entry key matches). */
function echoFor(
  key: MorphoEchoKey,
  ctx: MorphoContext,
  coords: MorphoCoords,
  values: Record<string, string | number | null>,
): ProseEcho | null {
  const collSym = ctx.collateralSymbol;
  const loanSym = ctx.loanSymbol;
  switch (key) {
    case "amount": {
      const movedSym = ctx.side === "collateral" ? collSym : loanSym;
      return {
        info: assetsDeltaProv(movedSym, ctx.side, coords, ctx.eventType),
        value: chainTruthDeltaValue(Number(ctx.assetsDelta) || 0, false, ctx.assetsDelta),
        symbol: movedSym,
      };
    }
    case "seized_value": {
      const seized = Number(values.seized);
      const value = Number(values.seized_value);
      const price = values.price_used;
      if (price == null || !(seized > 0) || !(Number(price) > 0)) return null;
      return {
        info: liqSeizedValueProv(collSym, loanSym, coords, { amount: formatNumber(seized), price }),
        value: `${formatNumber(value)} ${loanSym}`,
        symbol: collSym,
      };
    }
    case "cleared_value": {
      const cleared = Number(values.cleared_value);
      if (!(cleared > 0)) return null;
      return {
        info: liqClearedValueProv(loanSym, coords, { amount: formatNumber(cleared) }),
        // The head's exact figure for the cleared debt.
        value: chainTruthDeltaValue(-Number(ctx.loanRepaid), false, ctx.loanRepaid),
        symbol: loanSym,
      };
    }
  }
}

/** The generator's sentences for the event and the echo each figure takes. */
function useMorphoProse({ ctx, txHash, blockNumber, eventId }: MorphoEventExplainerProps) {
  const chainId = useChainId();
  const coords: MorphoCoords = {
    txHash,
    blockNumber,
    marketId: ctx.marketId,
    chainId,
    source: useCaptureSource(),
  };
  // The same request the opened card's grid makes (shared cache).
  const read = useMorphoAtBlock(ctx.marketId, blockNumber, chainId);
  // The events around this one, where the page provides them: the previous
  // event's market read (the same request that event's card makes) for the rate
  // between the two, and the kinds earlier in this transaction.
  const neighbours = useMorphoNeighbours(eventId);
  const rateEvent = ctx.eventType === "borrow" || ctx.eventType === "repay";
  const prevEventRead = useMorphoAtBlock(
    ctx.marketId,
    rateEvent ? neighbours?.prevBlock : undefined,
    chainId,
    true,
    CARD_READS.morphoPrevious,
  );
  const unlisted = useUnseenDebt();
  const prose = morphoEventProse({
    ctx,
    unlisted,
    read,
    prevEventRead,
    earlierInTx: neighbours?.earlierInTx,
    blockNumber,
    chainId,
  });
  const echo = (key: MorphoEchoKey) => echoFor(key, ctx, coords, prose.values);
  return { runs: morphoExplanationRuns(prose), echo };
}

/** The Explanation's first sentence as printed (the first run's first), for
 *  the event page's title. */
export function MorphoExplainerLead(props: MorphoEventExplainerProps) {
  const { runs, echo } = useMorphoProse(props);
  const lead = runs[0]?.sentences[0];
  return lead ? <ProseSentenceText s={lead} echo={echo} /> : null;
}

export function MorphoEventExplainer(props: MorphoEventExplainerProps) {
  const { runs, echo } = useMorphoProse(props);
  const items = runs.flatMap((run, r) =>
    run.sentences.flatMap((s, i) => {
      if (props.leadOnTitle && r === 0 && i === 0) return [];
      const node = <ProseSentenceText key={s.sentence_id} s={s} echo={echo} />;
      return [run.heading ? { group: run.heading, node } : node];
    }),
  );
  return <ProseExplainer items={items} />;
}
