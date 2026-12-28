// The export shapes for an Ebisu, Asymmetry or Basedollar Trove on the
// position card's ⋮ (Copy position, View as Markdown, Download CSV): the
// shared card draws them with `ExportMenu`; the Markdown is the
// Liquity-fork serializer, shared by the three forks.

import type { WholeHistoryFetch } from "@/components/shared/export-menu";
import type { PositionCardExports } from "@/components/shared/position-card";
import { fitExportPage, type ExportPage } from "@/lib/shared/export-page";
import type { MarkdownHistoryScope } from "@/lib/shared/markdown-history";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import {
  liquityForkTroveToMarkdown,
  type LiquityForkTroveMarkdownArgs,
} from "@/lib/shared/liquity-fork-position-markdown";

/** The Trove's events with its surplus's claim, which the page draws as its
 *  newest and the index does not carry. */
export function withClaim<E extends BaseActivityEvent>(
  { events, history }: { events: E[]; history?: MarkdownHistoryScope },
  claim: BaseActivityEvent | null | undefined,
): { events: (E | BaseActivityEvent)[]; history?: MarkdownHistoryScope } {
  if (!claim || events.some((e) => e.id === claim.id)) return { events, history };
  const total = history?.totalEvents != null ? history.totalEvents + 1 : null;
  return {
    events: [...events, claim],
    history: history && {
      ...history,
      totalEvents: total,
      numbers: history.numbers && total != null ? new Map([...history.numbers, [claim.id, total]]) : history.numbers,
    },
  };
}

export function liquityForkExports({
  csvFilename,
  scopeNote,
  fetchAllEvents,
  claimRow,
  readPage,
  ...markdownArgs
}: Omit<LiquityForkTroveMarkdownArgs, "generatedAt" | "page"> & {
  /** Loads the Trove's whole history for the CSV, on a page that drew a
   *  window. Absent where the page already holds every event. */
  fetchAllEvents?: () => Promise<WholeHistoryFetch>;
  /** Output file name for the CSV download, including the `.csv` extension. */
  csvFilename: string;
  /** What the exported EVENT LIST covers, when the page drew a window. The
   *  position figures in the snapshot are whole-history either way — they are
   *  seeded from the opening balance — but the per-event rows are the window,
   *  and the menu says so rather than handing over a short spreadsheet. */
  scopeNote?: string;
  /** The Trove's collateral-surplus claim, which the index does not carry
   *  (lib/shared/liquity-coll-surplus-claim.ts): a CSV row of its own. */
  claimRow?: BaseActivityEvent | null;
  /** What the page says and holds, read at the press; absent, the copy states its own figures. */
  readPage?: () => ExportPage;
}): PositionCardExports {
  const csvRows = (events: BaseActivityEvent[]) => withClaim({ events }, claimRow).events;
  return {
    buildMarkdown: () => {
      const generatedAt = new Date();
      if (!readPage) return liquityForkTroveToMarkdown({ ...markdownArgs, generatedAt });
      const { history } = withClaim(markdownArgs, claimRow);
      return fitExportPage(readPage(), (page) =>
        liquityForkTroveToMarkdown({ ...markdownArgs, history, page, generatedAt }),
      );
    },
    events: csvRows(markdownArgs.events),
    fetchAllEvents:
      fetchAllEvents &&
      (async () => {
        const all = await fetchAllEvents();
        return { ...all, events: csvRows(all.events) };
      }),
    csvFilename,
    scopeNote,
  };
}
