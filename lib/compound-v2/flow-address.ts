// The address an event's token is marked by. The cETH market's flows name the
// market's contract beside "ETH", which is native ETH.

import { NATIVE } from "@/lib/shared/asset-roster";
import { soleFlowAddress } from "@/lib/shared/format-event";
import type { AssetFlow } from "@/lib/shared/types/event-shape";

export const compoundV2FlowAddress = (
  flows: AssetFlow[] | undefined,
  symbol: string | null | undefined,
): string | undefined => (symbol === "ETH" ? NATIVE : soleFlowAddress(flows, symbol));
