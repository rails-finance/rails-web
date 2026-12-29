// The event page's shared words (rails-ops TO-DO-ui-jobs 236): the event
// menu's rows beside the h1, the card's section headings, the side column's
// shared facts rows and the previous and next arrows, the same on every
// family. A family's words (its paragraph, its
// facts rows, its timeline hint) come with its contract
// (`lib/shared/explorer-adapter.ts`).

export const EVENT_PAGE_WORDS = {
  view_explorer: (explorer: string) => `View on ${explorer}`,
  view_explorer_hint: "The transaction's logs, in a new tab",
  view_markdown: "View as Markdown",
  view_markdown_hint: "This event as plain text, in a new tab",
  copy_link: "Copy link",
  copy_link_hint: "This page's address",
  share: "Share event",
  link_copied: "Link copied",
  link_not_copied: "Link not copied",
  block_number: (n: number) => `Block ${n}`,
  in_timeline: "View in timeline",
  in_timeline_hint: "This event in the position's timeline",
  copy_hash: "Copy transaction hash",
  copy_hash_hint: "The full hash",
  copy_llm: "Copy for LLM",
  copy_llm_hint: "This event as Markdown for an AI assistant",
  copying: "Copying…",
  copied: "Copied",
  not_copied: "Not copied. Press again.",
  explanation: "Explanation",
  figures: "Figures",
  event: "Event",
  /** `total` left out where the page does not count the events. */
  event_of: (n: number, total?: number, last?: number) =>
    `${n.toLocaleString("en-US")}${last != null ? `–${last.toLocaleString("en-US")}` : ""}${total != null ? ` of ${total.toLocaleString("en-US")}` : ""}`,
  time: "Time",
  block: "Block",
  transaction: "Transaction",
  title_and: "and",
  steps: "Previous and next events",
  previous: "Previous event",
  next: "Next event",
} as const;
