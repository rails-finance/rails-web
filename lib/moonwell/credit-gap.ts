// Why a Moonwell account has no credit limit (`MoonwellGap`), in the few words
// that stand in a figure's place; the page's sentence on it is
// `moonwellGapNodes` (moonwell-account-notice.tsx). A gap leaves the limit, its share and
// the health factor unstated: none is worked out over the priced markets alone.

import type { MoonwellGap } from "@/lib/api/fetch-moonwell-position";
import { listWords } from "@/lib/shared/flows-sum";

/** In a figure's place. */
export function gapShort(gap: MoonwellGap): string {
  if (gap.kind === "prices-unread") return "oracle prices not read";
  if (gap.kind === "error") return "the Comptroller returned an error";
  const [a, b, ...more] = gap.symbols;
  return `no oracle price for ${more.length > 0 ? `${a}, ${b} and ${more.length} more` : listWords(gap.symbols)}`;
}
