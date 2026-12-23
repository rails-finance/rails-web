// The Sky Savings position page's first view: its headings and
// the tip each one opens. Sky keeps no strings file; its words live in its
// lib modules (event-label.ts, learn-more.ts), and these beside them.

export const SKY_FIRST_VIEW = {
  protocolTip:
    "Sky is the protocol MakerDAO became. USDS deposited in its savings module earns the Savings Rate, which Sky governance sets.",
  marketLabel: "sUSDS vault",
  marketTip:
    "sUSDS is the share token of Sky's savings module. Depositing USDS mints sUSDS at the share price of the moment; withdrawing burns it for what it is worth then.",
  glance: "Share of the vault",
  glanceTip: (part: string, total: string) =>
    `Everything the sUSDS vault holds in blue, ${total} USDS, and this position's part of it in green: ${part}.`,
  glanceTipUnread: "Everything the sUSDS vault holds in blue and this position's part of it in green.",
  statusOpen: "Open",
  statusClosed: "Closed",
  summaryOpen:
    "This position holds {shares} sUSDS, worth {worth} USDS. It has earned {earned} USDS of interest, at a Savings Rate of {rate} a year now.",
  summaryClosed: "This position holds no sUSDS now. It earned {earned} USDS of interest.",
} as const;
