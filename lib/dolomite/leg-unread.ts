// Whether a balance line's token amount was read. Client-safe.

import type { DolomiteBalanceAmount } from "@/lib/sources/api/dolomite-positions";

/** Its token's decimals or its market's interest index did not answer. */
export const legUnread = (l: DolomiteBalanceAmount): boolean => Boolean(l.decimalsUnread || l.indexUnread);
