// The newest events of an Ethereum Moonwell account in its page's sentences,
// for the page's copy (lib/moonwell/position-to-markdown.ts; ui-jobs 1244).

import { moonwellEventCaption } from "@/components/protocol/moonwell/moonwell-event-header";
import { moonwellEventProse, moonwellExplanationRuns } from "@/lib/moonwell/event-prose";
import { MOONWELL_ETHEREUM_IDENTITY } from "@/lib/moonwell/deployment-context";
import { readExportPage, type ExportPage, type HeldTimeline, type TellEvent } from "@/lib/shared/export-page";
import { externalActor } from "@/lib/shared/external-actor";
import { isMoonwellEvent } from "@/lib/shared/types/event-shape";

export const tellMoonwellEvent: TellEvent = (e) => {
  if (!isMoonwellEvent(e)) return null;
  const ctx = e.context.data;
  const { mtoken, mSymbol } = MOONWELL_ETHEREUM_IDENTITY.market(ctx.market, ctx.marketSymbol);
  const prose = moonwellEventProse({
    ctx,
    externalBy: externalActor({ txFrom: ctx.txFrom, poolCaller: ctx.caller }, e.wallet) ?? undefined,
    mtoken,
    marketLabel: mSymbol,
    wallet: e.wallet,
  });
  return {
    title: moonwellEventCaption(e, mtoken, mSymbol),
    sentences: moonwellExplanationRuns(prose).flatMap((run) => run.sentences.map((s) => s.text)),
  };
};

/** What the account's copy carries of its page, read at the press. */
export const moonwellExportPage = (tl: HeldTimeline): ExportPage => readExportPage(tl, tellMoonwellEvent);
