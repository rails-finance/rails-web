// The export shapes for a Frankencoin position on the position card's ⋮
// (Copy position, View as Markdown, Download CSV): the shared card draws them
// with `ExportMenu`; the Markdown is the Frankencoin serializer.

import type { WholeHistoryFetch } from "@/components/shared/export-menu";
import type { PositionCardExports } from "@/components/shared/position-card";
import { fitExportPage, type ExportPage } from "@/lib/shared/export-page";
import {
  frankencoinPositionToMarkdown,
  type FrankencoinPositionMarkdownArgs,
} from "@/lib/frankencoin/position-to-markdown";

export function frankencoinExports({
  csvFilename,
  scopeNote,
  fetchAllEvents,
  page: readPage,
  ...markdownArgs
}: Omit<FrankencoinPositionMarkdownArgs, "generatedAt" | "page"> & {
  /** What the page says and holds, read at the press. */
  page: () => ExportPage;
  /** Output file name for the CSV download, including the `.csv` extension. */
  csvFilename: string;
  /** Loads the position's whole history for the CSV, on a page that drew a
   *  window. Absent where the page already holds every event. */
  fetchAllEvents?: () => Promise<WholeHistoryFetch>;
  /** What the exported EVENT LIST covers, when the page drew a window. The
   *  position figures in the snapshot are whole-history either way — they are
   *  seeded from the opening balance — but the per-event rows are the window,
   *  and the menu says so rather than handing over a short spreadsheet. */
  scopeNote?: string;
}): PositionCardExports {
  return {
    buildMarkdown: () =>
      fitExportPage(readPage(), (page) =>
        frankencoinPositionToMarkdown({ ...markdownArgs, page, generatedAt: new Date() }),
      ),
    events: markdownArgs.events,
    fetchAllEvents,
    csvFilename,
    scopeNote,
  };
}
