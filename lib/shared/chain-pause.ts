// The paused page for a chain the site does not show (SHOWN_CHAINS, chains.ts). proxy.ts
// rewrites a hidden chain's routes to /paused/<the original path>; this module reads that path
// back into the chain. It imports chains.ts alone, so the proxy stays light.

import { hiddenChainOfPath, type ChainMeta } from "@/lib/shared/chains";

/** Where the paused page is served; proxy.ts rewrites to `${PAUSED_PREFIX}<original path>`. */
export const PAUSED_PREFIX = "/paused";

/** Site pages keyed by a chain slug in their second segment (`/coverage/base`). */
export const CHAIN_KEYED_PAGES = ["coverage", "status"];

/** The hidden chain a path belongs to: an explorer route (`/base/…`) or a chain-keyed page
 *  (`/coverage/base`). Null for a path on a shown chain. */
export function pausedChainOfPath(pathname: string): ChainMeta | null {
  const [, first, second] = pathname.split("/");
  if (CHAIN_KEYED_PAGES.includes(first) && second) return hiddenChainOfPath(`/${second}`);
  return hiddenChainOfPath(pathname);
}
