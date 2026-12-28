// The export shapes for a Lido Lend position on the position card's ⋮ (Copy
// Position, View as Markdown, Download CSV): the shared card draws them with
// `ExportMenu`; the Markdown is lib/lido-lend/position-to-markdown.ts.

import type { PositionCardExports } from "@/components/shared/position-card";
import { lidoLendPositionToMarkdown, type LidoLendMarkdownArgs } from "@/lib/lido-lend/position-to-markdown";

export function lidoLendExports({
  csvFilename,
  csvNote,
  scopeNote,
  ...markdownArgs
}: Omit<LidoLendMarkdownArgs, "generatedAt"> & {
  /** The CSV's file name, with its `.csv`. */
  csvFilename: string;
  csvNote?: PositionCardExports["csvNote"];
  /** What the exported rows cover, where the page holds a window. */
  scopeNote?: string;
}): PositionCardExports {
  return {
    buildMarkdown: () => lidoLendPositionToMarkdown({ ...markdownArgs, generatedAt: new Date() }),
    events: markdownArgs.events,
    csvFilename,
    csvNote,
    scopeNote,
  };
}
