// The position page's view with each debt the live read's: borrowBalanceStored
// in place of what the account's last event in the market stated.

import type { CompoundV2PositionView } from "@/components/protocol/compound-v2/compound-v2-position-card";
import type { CompoundV2ChainResponse } from "@/lib/api/fetch-compound-v2-position";

/** A debt whose call did not answer is marked unread. One the read says is
 *  zero keeps the last event's figure, which the card labels as such. */
export const compoundV2WithLiveDebts = (
  view: CompoundV2PositionView,
  chain: CompoundV2ChainResponse,
): CompoundV2PositionView => ({
  ...view,
  borrows: view.borrows.map((b) => {
    const m = chain.markets.find((x) => x.market === b.market);
    if (!m) return b;
    if (m.borrowUnderlying == null || m.borrowBalanceRaw == null) return { ...b, unread: true as const };
    return m.borrowUnderlying > 0 ? { ...b, amount: m.borrowUnderlying, amountRaw: m.borrowBalanceRaw, live: true } : b;
  }),
});
