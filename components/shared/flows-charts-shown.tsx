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
  /** Asked, and the reads have answered: an asset with no level by now has none. */
  settled: boolean;
  /** The button's words where the reads draw something other than a
   *  liquidation price (LlamaLend's soft-liquidation bands). */
  word?: string;
}
export const FlowsLevelsAskContext = createContext<FlowsLevelsAsk | null>(null);

export const FlowsChartsShownContext = createContext<((shown: boolean) => void) | null>(null);
