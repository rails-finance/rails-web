// What a position's copy takes from the drawn page under its overview: the
// page's notice (position-notice.tsx, position-notice-box.tsx,
// makerdao-vault-lines.tsx, spark-account-notice.tsx), then the text under More.

import { pastLineCopy } from "@/lib/aave-family/past-line";
import { moreMarkdown, saidBy, SHOWN } from "@/lib/shared/overview-markdown";

const NOTICE =
  "[data-spark-account-notice],[data-position-notice] p,[data-trove-position-notice] p,[data-maker-vault-notice] p";

/** The page's notice as Markdown lines, then what its Learn more says past the
 *  liquidation line; empty where it draws none. */
export const noticeMarkdown = (): string[] =>
  [
    ...[...document.querySelectorAll(NOTICE)].map((el) => saidBy(el, SHOWN)),
    ...[...document.querySelectorAll<HTMLElement>("[data-past-line]")].flatMap((el) =>
      pastLineCopy(el.dataset.pastLine, el.dataset.pastLineTitle),
    ),
  ]
    .filter(Boolean)
    .flatMap((said) => [said, ""]);

/** The notice, then More; empty where the page draws no notice and no "More", and waits on no read for one. */
export const underOverview = (overview: Element | null): string[] => [
  ...noticeMarkdown(),
  ...(overview?.querySelector("[data-more-pane],[data-more-toggle],[data-flows-out]") ? moreMarkdown(overview) : []),
];
