// What a listed Aave V4 position's balances are where its last read of the
// spoke is missing or older than its last event (`chainHfStale`, ui-jobs
// 1269). On Ethereum the server sends its events' amounts added up, which hold
// no interest; on Base, the last read it has. Client-safe.

export const AAVE_V4_STALE_ROW = {
  "aave-v4": {
    /** Under the figure. */
    short: "interest left out",
    /** In its receipt. */
    long: "The position's events added up, with no interest in it; the spoke's balance after its last event is not stored yet.",
  },
  "aave-v4-base": {
    short: "from an earlier read",
    long: "The spoke's balance at the last read Rails has, from before the position's last event or a read that failed.",
  },
} as const;
