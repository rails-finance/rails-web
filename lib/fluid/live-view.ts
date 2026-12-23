// The position as the live read has it: the index settles open positions on a
// timer, so a position emptied or funded again since its last pass takes its
// status from the vault. Client-safe.

import type { FluidPositionChainResponse } from "@/lib/api/fetch-fluid-position";
import type { FluidPositionView } from "@/components/protocol/fluid/fluid-position-card";

export function fluidLiveView(v: FluidPositionView, chain: FluidPositionChainResponse | null): FluidPositionView {
  if (!chain || !chain.found || chain.chainStale) return v;
  // The index has read a later block.
  if (v.settled?.updatedBlock != null && v.settled.updatedBlock > chain.blockNumber) return v;
  const status = chain.isEmpty ? "closed" : "open";
  return status === v.status ? v : { ...v, status };
}
