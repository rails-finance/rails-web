// A Compound V2 account's life added up by the server
// (`/api/compound-v2/flows/daily`): over the whole of it, and by day.

import type { CompoundV2Totals } from "@/lib/compound-v2/flow-totals";
import type { CompoundV2Values } from "@/lib/compound-v2/flow-values";
import { fetchPatiently } from "@/lib/api/fetch-patiently";

/** Null from a backend that has no such read: a 404, or a 400 where it knows
 *  the route and not the part. */
async function fetchPart<T>(wallet: string, part: "totals" | "values"): Promise<T | null> {
  const qs = new URLSearchParams({ wallet, part });
  const res = await fetchPatiently(() => fetch(`/api/compound-v2/flows/daily?${qs.toString()}`, { cache: "no-store" }));
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`the account's ${part} were not read: ${res.status}`);
  return (await res.json()) as T;
}

export const fetchCompoundV2Totals = (wallet: string) => fetchPart<CompoundV2Totals>(wallet, "totals");
export const fetchCompoundV2Values = (wallet: string) => fetchPart<CompoundV2Values>(wallet, "values");
