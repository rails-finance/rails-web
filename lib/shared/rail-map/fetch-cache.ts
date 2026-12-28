// How a rail answer's server fetch is cached (ui-jobs 987). A map page, and a
// timeline's line filter that resolves against the map, read the answer fresh
// on every request; a position page's map strip, a still that may lag the
// page by up to a minute, reads it through Next's data cache for
// RAIL_STRIP_REVALIDATE seconds, and none older (lib/api/kept-read.ts). Next
// keys that cache on the URL and the request's headers, the reader's IP header
// among them.

import { keptRead } from "@/lib/api/kept-read";

/** Who reads a rail answer: a map page (or its line filter), or a strip. */
export type RailReadFor = "map" | "strip";

/** The seconds a strip's rail answer is kept. */
export const RAIL_STRIP_REVALIDATE = 60;

/** The fetch's options for a rail read under `headers`, given up after `waitMs`. */
export function railFetchCache(use: RailReadFor, headers: HeadersInit, waitMs: number): RequestInit {
  const signal = AbortSignal.timeout(waitMs);
  if (use === "map") return { cache: "no-store", headers, signal };
  const kept = keptRead(RAIL_STRIP_REVALIDATE, { signal });
  return { ...kept, headers: { ...Object.fromEntries(new Headers(headers)), ...kept.headers } };
}
