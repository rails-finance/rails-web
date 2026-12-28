// A token's icon on /start, which draws symbols alone: the icon matches the
// name printed beside it, so "ETH" is native ETH and "WETH" is WETH.

import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { NATIVE } from "@/lib/shared/asset-roster";

export function StartTokenIcon({ symbol, size }: { symbol: string; size: number }) {
  return (
    <TokenChipIcon
      symbol={symbol}
      address={symbol === "ETH" ? NATIVE : undefined}
      size={size}
      filterable={false}
      untitled
    />
  );
}
