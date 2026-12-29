// The Liquity V2 Trove's export shapes for the position card's ⋮ (Copy
// Position, View as Markdown, Download CSV): the shared card draws them with
// `ExportMenu` (components/shared/export-menu.tsx); the Trove's Markdown is
// lib/liquity/trove-to-markdown.ts.

import { fitRows } from "@/lib/shared/export-sentences";
import { MARKDOWN_EVENT_ROWS } from "@/lib/shared/markdown-history";
import type { WholeHistoryFetch } from "@/components/shared/export-menu";
import type { PositionCardExports } from "@/components/shared/position-card";
import { troveToMarkdown, type TroveExportPage, type TroveMarkdownArgs } from "@/lib/liquity/trove-to-markdown";

export function troveExports({
  csvFilename,
  fetchAllEvents,
  reading,
  page,
  ...markdownArgs
}: Omit<TroveMarkdownArgs, "generatedAt" | "page"> & {
  /** What the page says and holds, read at the press. */
  page: () => TroveExportPage;
  /** Output file name for the CSV download, including the `.csv` extension. */
  csvFilename: string;
  /** The whole history for the CSV, where the page holds part of it. */
  fetchAllEvents?: () => Promise<WholeHistoryFetch>;
  /** The debt in front is still being read. */
  reading?: boolean;
}): PositionCardExports {
  return {
    buildMarkdown: () => {
      const held = page();
      const generatedAt = new Date();
      return fitRows(MARKDOWN_EVENT_ROWS, (most) =>
        troveToMarkdown({ ...markdownArgs, page: { ...held, most }, generatedAt }),
      );
    },
    events: markdownArgs.events,
    csvFilename,
    fetchAllEvents,
    reading,
    ariaLabel: "Export this Trove",
  };
}
