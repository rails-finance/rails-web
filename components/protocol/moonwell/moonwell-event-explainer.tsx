"use client";

// The Explanation pane (zone Z2) of a Moonwell event: the generator's sentences
// (lib/moonwell/event-prose.ts, its strings in content/moonwell/event-prose.yaml),
// one bullet each, under the three event headings when two of them hold two or
// more bullets. Each figure the header or the detail grid also prints echoes
// that receipt. The "?" modal is the generator's too (the event's kind picks
// it). Moonwell's stream carries no cross-transaction sibling figure, so a
// liquidation states both its legs.

import type { MoonwellContext } from "@/lib/shared/types/event-shape";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import { ProseSentenceText, type ProseEcho } from "@/components/shared/prose-sentence-text";
import { useMoonwellCoords } from "@/lib/moonwell/deployment-context";
import {
  moonwellEventProse,
  moonwellExplanationRuns,
  type MoonwellEchoKey,
  type MoonwellEventProse,
} from "@/lib/moonwell/event-prose";
import { MOONWELL_WORDS } from "@/lib/moonwell/event-templates";
import {
  assetsDeltaProv,
  liqDebtRepaidProv,
  mTokensDeltaProv,
  seizeTokensProv,
  transferAmountProv,
  type MoonwellCoords,
} from "@/lib/moonwell/event-provenance";

export interface MoonwellEventExplainerProps {
  ctx: MoonwellContext;
  txHash?: string;
  blockNumber?: number;
  wallet?: string;
  /** A third party executed the event (owner neither signer nor party). */
  externalBy?: string;
}

/** The event's "?" modal: every event type maps to one, the default falling
 *  back to the generic Moonwell explainer. */
export function moonwellLearnMoreContent(ctx: MoonwellContext, coords: MoonwellCoords): LearnMoreContent {
  return moonwellEventProse({ ctx, mtoken: coords.mtoken, marketLabel: coords.marketLabel }).L5.content;
}

/** The receipt each echoed figure registers against: the spine flank's delta,
 *  or the detail grid's liquidation legs. */
function echoFor(key: MoonwellEchoKey, ctx: MoonwellContext, coords: MoonwellCoords): ProseEcho | null {
  const sym = ctx.marketSymbol ?? MOONWELL_WORDS.the_asset;
  const mSym = coords.marketLabel ?? `m${sym}`;
  const mDelta = chainTruthDeltaValue(Number(ctx.mTokensDelta), false, ctx.mTokensDelta ?? undefined);
  switch (key) {
    case "amount":
      return {
        info: assetsDeltaProv(sym, ctx.eventType as "mint" | "redeem" | "borrow" | "repay", coords, ctx.raw?.amount),
        value: chainTruthDeltaValue(Number(ctx.assetsDelta), false, ctx.assetsDelta),
        symbol: sym,
      };
    case "mtokens":
      return {
        info: mTokensDeltaProv(mSym, ctx.eventType as "mint" | "redeem", coords, ctx.raw?.mTokens),
        value: mDelta,
        symbol: mSym,
      };
    case "mtokens_in":
      return { info: transferAmountProv(mSym, "in", coords, ctx.raw?.mTokens), value: mDelta, symbol: mSym };
    case "mtokens_out":
      return { info: transferAmountProv(mSym, "out", coords, ctx.raw?.mTokens), value: mDelta, symbol: mSym };
    case "repaid":
      return {
        info: liqDebtRepaidProv(sym, coords, ctx.raw?.amount),
        value: chainTruthDeltaValue(Number(ctx.assetsDelta), true, ctx.assetsDelta),
        symbol: sym,
      };
    case "seized": {
      if (ctx.seizeTokens == null || !ctx.collateralSymbol) return null;
      const collMSym = `m${ctx.collateralSymbol}`;
      return {
        info: seizeTokensProv(collMSym, coords, ctx.raw?.seizeTokens),
        value: chainTruthDeltaValue(Number(ctx.seizeTokens), true, ctx.seizeTokens),
        symbol: collMSym,
      };
    }
  }
}

/** The explanation draws its groups' headings. */
export const isGroupedMoonwellExplanation = (prose: MoonwellEventProse) => prose.L4.some((s) => s.group);

/** The card's teaser: the first sentence, which the event page states as its
 *  title. A grouped explanation has none. */
export function MoonwellExplainerTeaser({
  ctx,
  coords,
  prose,
}: {
  ctx: MoonwellContext;
  coords: MoonwellCoords;
  prose: MoonwellEventProse;
}) {
  const lead = prose.L4[0];
  return lead ? <ProseSentenceText s={lead} echo={(key) => echoFor(key, ctx, coords)} /> : null;
}

export function MoonwellEventExplainer({ ctx, txHash, blockNumber, wallet, externalBy }: MoonwellEventExplainerProps) {
  const coords = useMoonwellCoords({ market: ctx.market, symbol: ctx.marketSymbol, txHash, blockNumber, wallet });
  const prose = moonwellEventProse({
    ctx,
    externalBy,
    mtoken: coords.mtoken,
    marketLabel: coords.marketLabel,
    wallet,
  });
  const echo = (key: MoonwellEchoKey) => echoFor(key, ctx, coords);
  const sentence = (s: MoonwellEventProse["L4"][number]) => <ProseSentenceText key={s.sentence_id} s={s} echo={echo} />;
  // Ungrouped, the card's teaser states the first sentence and the pane the
  // rest.
  if (!isGroupedMoonwellExplanation(prose)) return <ProseExplainer items={prose.L4.slice(1).map(sentence)} />;
  const items = moonwellExplanationRuns(prose).flatMap((run) =>
    run.sentences.map((s) => {
      const node = sentence(s);
      return run.heading ? { group: run.heading, node } : node;
    }),
  );
  return <ProseExplainer items={items} />;
}
