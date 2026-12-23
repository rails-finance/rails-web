"use client";

import { useMemo, useState } from "react";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";

/** Whether the reader has asked for the liquidation prices, which cost a read
 *  per event day (lib/shared/health-read-gate.ts). The flows hook takes
 *  `asked`; `usePriceLevels` then says what the button shows. */
export function useLevelsAsked() {
  const [asked, setAsked] = useState(false);
  return useMemo(() => ({ asked, ask: () => setAsked(true) }), [asked]);
}

/** The button's state. `read` is whether the reads are in (`levelsRead`). */
export function usePriceLevels(
  { asked, ask }: ReturnType<typeof useLevelsAsked>,
  read: boolean,
  word?: string,
): FlowsLevelsAsk {
  const settled = asked && read;
  return useMemo(() => ({ asked, ask, settled, word }), [asked, ask, settled, word]);
}
