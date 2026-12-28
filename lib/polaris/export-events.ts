// A Polaris position's events in the page's sentences, for its copy
// (lib/polaris/position-to-markdown.ts; ui-jobs 1244).

import {
  polarisEventProse,
  polarisExplanationRuns,
  polarisSentByOther,
  polarisT1Caption,
  polarisT1Words,
} from "@/lib/polaris/event-prose";
import type { TellEvent } from "@/lib/shared/export-page";
import { isPolarisEvent } from "@/lib/shared/types/event-shape";

/** An event's word and sentences; null for another family's. `holders`: who held the position at each event. */
export const tellPolarisEvent =
  (holders: ReadonlyMap<string, string | null | undefined>): TellEvent =>
  (e) => {
    if (!isPolarisEvent(e)) return null;
    const ctx = e.context.data;
    const holder = holders.get(e.id);
    const prose = polarisEventProse({ ctx, sentByOther: polarisSentByOther(ctx, holder) });
    return {
      title: polarisT1Caption(polarisT1Words(ctx, holder)),
      sentences: polarisExplanationRuns(prose).flatMap((run) => run.sentences.map((s) => s.text)),
    };
  };
