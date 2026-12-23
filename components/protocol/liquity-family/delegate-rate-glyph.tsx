// The Liquity family's Type filter: a delegate-set rate shares the "Interest
// rate" label with the owner's own rate change (lib/shared/event-filter-helpers.ts),
// and the person glyph marks it as the delegate's action. useTimelineEvents's
// generic eventOptions builder has no slot for the glyph, so the Trove pages of
// Liquity V2 and its forks layer it on here.

import type { TimelineEventsState } from "@/hooks/useTimelineEvents";
import { UserGlyph } from "@/components/shared/rate-pill";

/** The glyph, and its words for a screen reader. */
const DELEGATE_MARK = (
  <>
    <UserGlyph />
    <span className="sr-only">, set by the delegate</span>
  </>
);

export function withDelegateRateGlyph(tl: TimelineEventsState): TimelineEventsState {
  return {
    ...tl,
    eventOptions: tl.eventOptions.map((o) =>
      o.key === "setBatchManagerAnnualInterestRate" ? { ...o, suffix: DELEGATE_MARK } : o,
    ),
  };
}
