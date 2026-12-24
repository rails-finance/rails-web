// A Compound V2 account's life added up by the server
// (`/api/compound-v2/flows/daily`): over the whole of it, and by day.

import type { CompoundV2Totals } from "@/lib/compound-v2/flow-totals";
import type { CompoundV2Values } from "@/lib/compound-v2/flow-values";
import { fetchPatiently } from "@/lib/api/fetch-patiently";
import { canUnzip, jsonOf, ZIPPED } from "@/lib/api/fetch-zipped";

/** How long an answer may take before the read has failed. */
const ANSWER_MS = 20_000;

/** Null from a backend that has no such read: a 404, or a 400 where it knows
 *  the route and not the part. An error or no answer in time throws. */
async function fetchPart<T>(wallet: string, part: "totals" | "values"): Promise<T | null> {
  const qs = new URLSearchParams({ wallet, part });
  // By day a long life is megabytes.
  if (part === "values" && canUnzip()) qs.set(ZIPPED, "1");
  const res = await fetchPatiently(() =>
    fetch(`/api/compound-v2/flows/daily?${qs.toString()}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(ANSWER_MS),
    }),
  );
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`the account's ${part} were not read: ${res.status}`);
  return jsonOf<T>(res);
}

/** Null too from a backend whose peaks are not yet whole units in strings. */
export async function fetchCompoundV2Totals(wallet: string): Promise<CompoundV2Totals | null> {
  const got = await fetchPart<CompoundV2Totals>(wallet, "totals");
  return got?.peaks.every(([, , debt]) => typeof debt === "string") ? got : null;
}

export const fetchCompoundV2Values = (wallet: string) => fetchPart<CompoundV2Values>(wallet, "values");
