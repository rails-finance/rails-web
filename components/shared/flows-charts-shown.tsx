"use client";

// The Lifetime flows panel tells its page whether the charts are open, so a
// page can hold reads only the charts draw until they can be seen
// (lib/shared/health-read-gate.ts). The page provides the setter around the
// panel; LifetimeFlowsPanel calls it with its view toggle's state.

import { createContext } from "react";

/** The liquidation prices of a page whose charts open with it: they cost a
 *  read per event day, so the page reads them once the reader asks. */
export interface FlowsLevelsAsk {
  asked: boolean;
  ask: () => void;
  /** Read, and none could be worked out. */
  none: boolean;
}
export const FlowsLevelsAskContext = createContext<FlowsLevelsAsk | null>(null);

export const FlowsChartsShownContext = createContext<((shown: boolean) => void) | null>(null);
