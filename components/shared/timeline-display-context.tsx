"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type TimelineDisplayKey =
  | "showTickerLabels"
  | "showInterestRates"
  | "showMarketNotes"
  | "showTxHashes"
  | "showEventTimes"
  | "followChart"
  | "figuresFirst"
  | "showPethAccountLinks";

export interface TimelineDisplayState {
  /** When true, position-snapshot rows show the asset ticker text alongside
   * the icon. Off by default — the icon alone identifies the asset. */
  showTickerLabels: boolean;
  /** When true, event-card headers show the per-event interest-rate badge
   * (Aave supply/borrow APR). Off by default — surfaced on demand. */
  showInterestRates: boolean;
  /** "Market notes" in Display. When true, receipted market notes
   * (facts about the market observed between two of the account's own events)
   * stand between the events they bracket, each as its collapsed row
   * (rails-ops TO-DO-ui-jobs items 118, 399). Off hides every note; nothing
   * else changes. */
  showMarketNotes: boolean;
  /** "Transaction hashes" in Display (ui-jobs 294, 1061): the timeline row's
   *  transaction column, from 640px, the short hash left of the event number.
   *  Off by default. */
  showTxHashes: boolean;
  /** "Date and time" in Display (ui-jobs 1061): the timeline row's date
   *  column, from 640px, each row's full date and time left of the
   *  transaction column. Off by default. */
  showEventTimes: boolean;
  /** "Follows chart", the sync button's lock beside the timeline's Display (ui-jobs
   *  305): the timeline is cut at the Lifetime flows cursor wherever it goes.
   *  Off by default. Set through the page's flow-focus store, which the
   *  timeline and the chart share (`useFollowPreference`). */
  followChart: boolean;
  /** "Figures first" in Display (ui-jobs 370): the default tab an opened
   *  timeline card opens on, Figures in place of Explanation. Off by default.
   *  A tab clicked on a card changes that card alone; changing this resets
   *  every opened card to it. The event page stands both open and ignores it. */
  figuresFirst: boolean;
  /** "Mark pETH account links" in Display (ui-jobs 872): on a Polaris CDP,
   *  deposit or reserve loan, the amount of an event that moved pETH or fpETH
   *  between the owner's wallet and the position wears a hairline border; it
   *  links the owner's pETH account event either way. On by default. */
  showPethAccountLinks: boolean;
  toggle: (key: TimelineDisplayKey) => void;
  set: (key: TimelineDisplayKey, value: boolean) => void;
}

const DEFAULTS = {
  showTickerLabels: false,
  showInterestRates: false,
  showMarketNotes: true,
  showTxHashes: false,
  showEventTimes: false,
  followChart: false,
  figuresFirst: false,
  showPethAccountLinks: true,
};
// A NEW key with a default needs no bump: the provider restores by spreading
// the stored object over DEFAULTS, so a reader whose stored preferences
// predate this key simply keeps the default for it.
const STORAGE_KEY = "timeline-display-v3";

const Ctx = createContext<TimelineDisplayState>({
  ...DEFAULTS,
  toggle: () => {},
  set: () => {},
});

/** The context, for a server render that sets a switch (the markup tests). */
export const TimelineDisplayContext = Ctx;

/** A stored preference drops the retired switches: `collapseRuns` (like
 *  events always collapse), `showTimelineValues`
 *  (the spine always carries the values), `showUsdValues`,
 *  `showChangeBars`, `showBalanceBars`, `showEventNumbers`, `showTimestamps`,
 *  `showUsdStable`, `showUsdOther`, `mobileSpine` (the phone's Timeline |
 *  List choice: the spine view is the only phone view),
 *  `showFullBreakdown` (the sheet's breakdown is each card's, ui-jobs 330),
 *  `flowsView` (the Lifetime flows panel draws both strips) and
 *  `showCollateralRatio` (Polaris's row ratio chip, ui-jobs 368) and
 *  `openAllMarketNotes` (every note is its row, ui-jobs 399). */
function migrate(
  parsed: Partial<typeof DEFAULTS> & {
    showUsdValues?: boolean;
    showChangeBars?: boolean;
    showBalanceBars?: boolean;
    showEventNumbers?: boolean;
    showTimestamps?: boolean;
    showUsdStable?: boolean;
    showUsdOther?: boolean;
    mobileSpine?: boolean;
    showTimelineValues?: boolean;
    collapseRuns?: boolean;
    showFullBreakdown?: boolean;
    flowsView?: unknown;
    showCollateralRatio?: boolean;
    openAllMarketNotes?: boolean;
  },
): Partial<typeof DEFAULTS> {
  /* eslint-disable @typescript-eslint/no-unused-vars */
  const {
    showUsdValues,
    showChangeBars,
    showBalanceBars,
    showEventNumbers,
    showTimestamps,
    showUsdStable,
    showUsdOther,
    mobileSpine,
    showTimelineValues,
    collapseRuns,
    showFullBreakdown,
    flowsView,
    showCollateralRatio,
    openAllMarketNotes,
    ...rest
  } = parsed;
  /* eslint-enable @typescript-eslint/no-unused-vars */
  return rest;
}

export function TimelineDisplayProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(DEFAULTS);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = migrate(JSON.parse(raw) as Partial<typeof DEFAULTS> & { showUsdValues?: boolean });
        setState((s) => ({ ...s, ...parsed }));
      }
    } catch {}
  }, []);

  const set = useCallback((key: TimelineDisplayKey, value: boolean) => {
    setState((prev) => {
      if (prev[key] === value) return prev;
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  const toggle = useCallback((key: TimelineDisplayKey) => {
    setState((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  return <Ctx.Provider value={{ ...state, toggle, set }}>{children}</Ctx.Provider>;
}

export function useTimelineDisplay(): TimelineDisplayState {
  return useContext(Ctx);
}
