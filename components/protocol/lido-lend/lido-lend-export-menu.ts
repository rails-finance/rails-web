// The export shapes for a Lido Lend position on the position card's ⋮ (Copy
// Position, View as Markdown, Download CSV): the shared card draws them with
// `ExportMenu`; the Markdown is lib/lido-lend/position-to-markdown.ts.

import type { PositionCardExports } from "@/components/shared/position-card";
import { fitExportPage, type ExportPage } from "@/lib/shared/export-page";
import { lidoLendPositionToMarkdown, type LidoLendMarkdownArgs } from "@/lib/lido-lend/position-to-markdown";

export function lidoLendExports({
  csvFilename,
  csvNote,
  scopeNote,
  page,
  ...markdownArgs
}: Omit<LidoLendMarkdownArgs, "generatedAt" | "page"> & {
  /** What the page says and holds, read at the press. */
  page: () => ExportPage;
  /** The CSV's file name, with its `.csv`. */
  csvFilename: string;
  csvNote?: PositionCardExports["csvNote"];
  /** What the exported rows cover, where the page holds a window. */
  scopeNote?: string;
}): PositionCardExports {
  return {
    buildMarkdown: () => {
      const generatedAt = new Date();
      return fitExportPage(page(), (held) => lidoLendPositionToMarkdown({ ...markdownArgs, page: held, generatedAt }));
    },
    events: markdownArgs.events,
    csvFilename,
    csvNote,
    scopeNote,
  };
}
