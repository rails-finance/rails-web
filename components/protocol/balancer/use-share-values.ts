"use client";

// The pool's value per BPT at each of the wallet's events
// (/api/balancer/share-values). The first request for a wallet reads the chain
// once for each event's block, so the browser asks, once the page is open.

import { useEffect } from "react";
import { useAskedRead } from "@/hooks/useAskedRead";
import type { BalShareValues } from "@/lib/balancer/types";

export interface ShareValuesRead {
  values: BalShareValues | null;
  read: "reading" | "done" | "failed";
}

/** `sample`: a fixture's values, null where it says the read failed; undefined
 *  on a page that reads. `any` false: the wallet has no event to read at. */
export function useShareValues(
  pool: string,
  wallet: string,
  { any, sample }: { any: boolean; sample: BalShareValues | null | undefined },
): ShareValuesRead {
  const { got, read, ask } = useAskedRead(async () => {
    const res = await fetch(`/api/balancer/share-values?${new URLSearchParams({ pool, wallet })}`);
    if (!res.ok) throw new Error(`balancer share values: ${res.status}`);
    return (await res.json()) as BalShareValues;
  });
  const asks = sample === undefined && any;
  useEffect(() => {
    if (asks) ask();
  }, [asks, ask]);
  if (sample !== undefined) return { values: sample, read: sample ? "done" : "failed" };
  if (!any) return { values: null, read: "done" };
  return { values: got, read: read === "idle" ? "reading" : read };
}
