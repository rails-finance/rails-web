// The export shapes for a Compound V3 position on the position card's ⋮
// (Copy position, View as Markdown, Download CSV): the shared card draws them
// with `ExportMenu`.

import type { WholeHistoryFetch } from "@/components/shared/export-menu";
import type { PositionCardExports } from "@/components/shared/position-card";
import type { QueuedExportRequest } from "@/lib/shared/queued-export";
import { compoundPositionsToMarkdown, type CompoundPositionsMarkdownArgs } from "@/lib/compound/position-to-markdown";
import { fitExportPage, type ExportPage } from "@/lib/shared/export-page";
import { COMPOUND_V3_TERMS } from "@/lib/compound/product";

export function compoundExports({
  csvFilename,
  scopeNote,
  fetchAllEvents,
  queued,
  page,
  ...markdownArgs
}: Omit<CompoundPositionsMarkdownArgs, "generatedAt" | "page"> & {
  /** What the page says and holds, read at the press. */
  page?: () => ExportPage;
  /** Loads the position's whole history for the CSV, on a page that drew a
   *  window. Absent where the page already holds every event. */
  fetchAllEvents?: () => Promise<WholeHistoryFetch>;
  /** The queued export, for a history too large to build in the browser
   *  (rails-ops decision 0029). */
  queued?: QueuedExportRequest;
  /** Output file name for the CSV download, including the `.csv` extension. */
  csvFilename: string;
  /** What the exported EVENT LIST covers, when the page drew a window. The
   *  position figures in the snapshot are whole-history either way, but the
   *  per-event rows are the window, and the menu says so. */
  scopeNote?: string;
}): PositionCardExports {
  return {
    buildMarkdown: () => {
      const args = { ...markdownArgs, generatedAt: new Date() };
      return page
        ? fitExportPage(page(), (held) => compoundPositionsToMarkdown({ ...args, page: held }))
        : compoundPositionsToMarkdown(args);
    },
    events: markdownArgs.events,
    fetchAllEvents,
    queued,
    csvFilename,
    scopeNote,
    ariaLabel: `Export this ${COMPOUND_V3_TERMS.position.one}`,
  };
}
