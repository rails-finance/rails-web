// The export shapes on the Polaris CDP's card ⋮ (and on the event route's
// Tools): the Polaris Markdown serializer and the activity CSV, handed to the
// shared <ExportMenu>.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import type { PositionCardExports } from "@/components/shared/position-card";
import { fitExportPage, type ExportPage } from "@/lib/shared/export-page";
import { polarisPositionToMarkdown, type PolarisPositionMarkdownArgs } from "@/lib/polaris/position-to-markdown";

export function polarisExports(
  d: PolarisDeployment,
  {
    csvFilename,
    readPage,
    ...markdownArgs
  }: Omit<PolarisPositionMarkdownArgs, "generatedAt" | "page"> & {
    /** What the page says and holds, read at the press. */
    readPage: () => ExportPage;
    /** Output file name for the CSV download, including the `.csv` extension. */
    csvFilename: string;
  },
): PositionCardExports {
  return {
    buildMarkdown: () => {
      const generatedAt = new Date();
      return fitExportPage(readPage(), (page) => polarisPositionToMarkdown(d, { ...markdownArgs, page, generatedAt }));
    },
    events: markdownArgs.events,
    csvFilename,
  };
}
