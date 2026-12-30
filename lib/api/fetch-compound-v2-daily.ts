// A Compound V2 account's life added up by the server
// (`/api/compound-v2/flows/daily`): over the whole of it, and by day.

import type { CompoundV2Totals } from "@/lib/compound-v2/flow-totals";
import type { CompoundV2Values } from "@/lib/compound-v2/flow-values";
import { fetchPatiently, laterOf } from "@/lib/api/fetch-patiently";
import type { ReadTerms } from "@/lib/shared/waited-read";
import { canUnzip, jsonOf, ZIPPED } from "@/lib/api/fetch-zipped";

/** Null from a backend that has no such read: a 404, or a 400 where it knows
 *  the route and not the part. An error or an ask for a wait throws. */
async function fetchPart<T>(
  wallet: string,
  part: "totals" | "values",
  { signal, asking }: Partial<ReadTerms> = {},
): Promise<T | null> {
  const qs = new URLSearchParams({ wallet, part });
  // By day a long life is megabytes.
  if (part === "values" && canUnzip()) qs.set(ZIPPED, "1");
  const res = await fetchPatiently(
    () =>
      fetch(`/api/compound-v2/flows/daily?${qs.toString()}`, {
        cache: "no-store",
        signal,
      }),
    signal,
    asking,
  );
  const later = laterOf(res);
  if (later) throw later;
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`the account's ${part} were not read: ${res.status}`);
  return jsonOf<T>(res);
}

/** Null too from a backend whose peaks are not yet whole units in strings. */
export async function fetchCompoundV2Totals(
  wallet: string,
  terms?: Partial<ReadTerms>,
): Promise<CompoundV2Totals | null> {
  const got = await fetchPart<CompoundV2Totals>(wallet, "totals", terms);
  return got?.peaks.every(([, , debt]) => typeof debt === "string") ? got : null;
}

export const fetchCompoundV2Values = (wallet: string, terms?: Partial<ReadTerms>) =>
  fetchPart<CompoundV2Values>(wallet, "values", terms);
