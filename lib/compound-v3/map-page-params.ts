// The Compound V3 map pages' query (ui-jobs 998), the same on Ethereum, Base
// and Arbitrum: the address from the path, and the redirects. A mixed-case
// address redirects to the lower-cased address; a market map's old URL
// (`?market=<key>`, the family map's) redirects for good to the one map with
// `?focus=<key>`. Both keep `?tx=`.

import { permanentRedirect, redirect } from "next/navigation";
import { compoundV3MapHref } from "@/lib/compound-v3/map-routes";

export interface CompoundMapQuery {
  tx?: string | string[];
  market?: string | string[];
  focus?: string | string[];
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The path's address, or null where it names none. */
export function compoundMapAddress(raw: string): string | null {
  const a = decodeURIComponent(raw).trim();
  return /^0x[0-9a-fA-F]{40}$/.test(a) ? a : null;
}

/** The page's address, `?tx=` and `?focus=`; redirects where the path's
 *  address is not lower-cased or the query names an old market map. */
export function compoundMapRedirect(
  raw: string,
  found: string,
  sp: CompoundMapQuery,
  chain: "ethereum" | "base" | "arbitrum",
): { address: string; tx: string | undefined; focus: string | null } {
  const address = found.toLowerCase();
  const tx = first(sp.tx);
  const market = first(sp.market)?.toLowerCase();
  const focus = market ?? first(sp.focus)?.toLowerCase() ?? null;
  if (address !== decodeURIComponent(raw) || market != null) {
    const keep = new URLSearchParams();
    if (focus) keep.set("focus", focus);
    if (tx) keep.set("tx", tx);
    const to = `${compoundV3MapHref(address, chain)}${keep.size ? `?${keep}` : ""}`;
    if (market != null) permanentRedirect(to);
    redirect(to);
  }
  return { address, tx, focus };
}
