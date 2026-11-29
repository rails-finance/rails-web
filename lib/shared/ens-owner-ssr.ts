// The server render's answer for an ENS name in a memory listing's seeded URL
// (ui-jobs 906), so its first paint is already narrowed to the name's owner.
// Server-only: it reads the request's host. Bounded like the listing's own SSR
// fetch; a lookup that does not answer leaves the browser to ask.

import { ssrOrigin, SSR_FETCH_TIMEOUT_MS } from "@/lib/shared/listing-ssr";
import { ensNameOf, lookUpEnsOwner, type EnsOwner } from "@/lib/shared/ens-owner-search";

export async function ssrEnsOwner(q: string): Promise<EnsOwner | undefined> {
  if (!ensNameOf(q)) return undefined;
  try {
    const baseUrl = await ssrOrigin();
    if (!baseUrl) return undefined;
    return await lookUpEnsOwner(q, baseUrl, AbortSignal.timeout(SSR_FETCH_TIMEOUT_MS));
  } catch {
    return undefined;
  }
}
