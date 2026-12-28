// The export shapes for a Moonwell account on the position card's ⋮ (Copy
// Position, View as Markdown, Download CSV): the shared card draws them with
// `ExportMenu`; the Markdown is the Moonwell serializer, mirroring
// components/protocol/compound/compound-export-menu.tsx.

import type { WholeHistoryFetch } from "@/components/shared/export-menu";
import type { PositionCardExports } from "@/components/shared/position-card";
import { moonwellPositionToMarkdown, type MoonwellPositionMarkdownArgs } from "@/lib/moonwell/position-to-markdown";
import { fitExportPage, type ExportPage } from "@/lib/shared/export-page";

export function moonwellExports({
  csvFilename,
  scopeNote,
  fetchAllEvents,
  page,
  ...markdownArgs
}: Omit<MoonwellPositionMarkdownArgs, "generatedAt" | "page"> & {
  /** What the page says and holds, read at the press; Base's page gives none. */
  page?: () => ExportPage;
  /** Loads the position's whole history for the CSV, on a page that drew a
   *  window. Absent where the page already holds every event. */
  fetchAllEvents?: () => Promise<WholeHistoryFetch>;
  /** Output file name for the CSV download, including the `.csv` extension. */
  csvFilename: string;
  /** What the exported EVENT LIST covers, when the page drew a window. The
   *  position figures in the snapshot are whole-history either way — they are
   *  seeded from the opening balance — but the per-event rows are the window,
   *  and the menu says so rather than handing over a short spreadsheet. */
  scopeNote?: string;
}): PositionCardExports {
  return {
    buildMarkdown: () => {
      const args = { ...markdownArgs, generatedAt: new Date() };
      return page
        ? fitExportPage(page(), (held) => moonwellPositionToMarkdown({ ...args, page: held }))
        : moonwellPositionToMarkdown(args);
    },
    events: markdownArgs.events,
    fetchAllEvents,
    csvFilename,
    scopeNote,
  };
}
