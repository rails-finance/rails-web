// The Sky Savings position page's first view (ui-jobs 1033): its headings and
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
  mapTip: "A map of this position's activity: from the holder's wallet into the sUSDS vault and back.",
  fullMap: "Open the full Sky Savings map",
  unread: "This position's activity could not be read.",
  events: "Position events",
  eventsEmpty: "No sUSDS event names this address.",
  toFull: "The full activity timeline",
} as const;
