// Where a Compound V2 account stands before a stretch of its events
// (`/api/compound-v2/timeline/state`).

import type { CompoundV2State } from "@/lib/compound-v2/flow-stretch";
import type { ReadTerms } from "@/lib/shared/waited-read";
import { fetchPatiently, laterOf } from "@/lib/api/fetch-patiently";

/** Null from a backend that has no such read: a 404 with no code. */
export async function fetchCompoundV2State(
  wallet: string,
  first: string,
  last: string,
  { signal, asking }: Partial<ReadTerms> = {},
): Promise<CompoundV2State | null> {
  const qs = new URLSearchParams({ wallet, first, last });
  const res = await fetchPatiently(
    () =>
      fetch(`/api/compound-v2/timeline/state?${qs.toString()}`, {
        cache: "no-store",
        signal,
      }),
    signal,
    asking,
  );
  const later = laterOf(res);
  if (later) throw later;
  if (res.ok) return (await res.json()) as CompoundV2State;
  const body = (await res.json().catch(() => null)) as { code?: string } | null;
  if (res.status === 404 && !body?.code) return null;
  throw new Error(`fetchCompoundV2State failed: ${res.status} ${body?.code ?? ""}`.trim());
}
