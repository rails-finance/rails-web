// A Compound V2 account's life added up by the server
// (`/api/compound-v2/flows/daily?part=totals`).

import type { CompoundV2Totals } from "@/lib/compound-v2/flow-totals";
import { fetchPatiently } from "@/lib/api/fetch-patiently";

/** Null from a backend that has no such read: a 404, or a 400 where it knows
 *  the route and not the part. */
export async function fetchCompoundV2Totals(wallet: string): Promise<CompoundV2Totals | null> {
  const qs = new URLSearchParams({ wallet, part: "totals" });
  const res = await fetchPatiently(() => fetch(`/api/compound-v2/flows/daily?${qs.toString()}`, { cache: "no-store" }));
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`fetchCompoundV2Totals failed: ${res.status}`);
  return (await res.json()) as CompoundV2Totals;
}
