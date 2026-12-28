// The Liquity V2 Trove's export shapes for the position card's ⋮ (Copy
// Position, View as Markdown, Download CSV): the shared card draws them with
// `ExportMenu` (components/shared/export-menu.tsx); the Trove's Markdown is
// lib/liquity/trove-to-markdown.ts.

import type { PositionCardExports } from "@/components/shared/position-card";
import { troveToMarkdown, type TroveExportPage, type TroveMarkdownArgs } from "@/lib/liquity/trove-to-markdown";

export function troveExports({
  csvFilename,
  reading,
  page,
  ...markdownArgs
}: Omit<TroveMarkdownArgs, "generatedAt" | "page"> & {
  /** What the page says and holds, read at the press. */
  page: () => TroveExportPage;
  /** Output file name for the CSV download, including the `.csv` extension. */
  csvFilename: string;
  /** The debt in front is still being read. */
  reading?: boolean;
}): PositionCardExports {
  return {
    buildMarkdown: () => troveToMarkdown({ ...markdownArgs, page: page(), generatedAt: new Date() }),
    events: markdownArgs.events,
    csvFilename,
    reading,
    ariaLabel: "Export this Trove",
  };
}
