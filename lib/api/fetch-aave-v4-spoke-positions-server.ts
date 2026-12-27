// Server-side spoke-positions fetch for SSR. Calls the rails-server-onboarding
// box directly with bearer auth — the same thing the /api/aave-v4/spoke-positions
// route handler does — but without the extra self-HTTP hop, so a Server Component
// can await the first page of data and put it in the initial HTML (no
// hydrate-then-fetch waterfall). Keep the URL shape in sync with
// app/api/aave-v4/spoke-positions/route.ts. An ENS search arrives already
// resolved to `wallet` (lib/aave-v4/list-fetch.ts `aaveV4SearchParams`).
//
// SERVER-ONLY. Reads `RAILS_API_URL` + `API_BEARER_TOKEN` (both non-NEXT_PUBLIC
// server env vars); imported only from the /aave-v4 Server Component page, never
// a client component — the bearer token must not reach the browser bundle.

import { leaveOutContracts } from "@/lib/shared/listed-contracts";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { readerIpFromHeaders } from "@/lib/api/reader-ip-server";
import {
  buildAaveV4SpokePositionsQuery,
  type AaveV4SpokePositionsResponse,
  type FetchAaveV4SpokePositionsParams,
} from "@/lib/api/fetch-aave-v4-spoke-positions";

// Bound the SSR wait. The listing asks for stored prices, so the read is short;
// without a ceiling a slow answer from the index would hang the
// Server Component until the platform kills it with a function-timeout 503, which
// Next then turns into a hard-navigation reload. On abort the fetch throws, the
// /aave-v4 page catches it and hands the client an empty initial set (it fetches
// under the route's loading skeleton) — a fast degraded SSR beats a 503 + reload.
// Sits under the route's pinned maxDuration (30 s, app/(app)/ethereum/aave-v4/(views)/page.tsx);
// a normal render completes via SSR.
const SSR_FETCH_TIMEOUT_MS = 8000;

export async function fetchAaveV4SpokePositionsServer(
  params: FetchAaveV4SpokePositionsParams,
): Promise<AaveV4SpokePositionsResponse> {
  const RAILS_API_URL = process.env.RAILS_API_URL;
  if (!RAILS_API_URL) {
    throw new Error("RAILS_API_URL environment variable is not set");
  }

  const readerIp = await readerIpFromHeaders();
  const apiRoot = params.apiRoot ?? "/api/aave-v4";
  const qs = new URLSearchParams(buildAaveV4SpokePositionsQuery(params));
  if (apiRoot === "/api/aave-v4") leaveOutContracts(qs);
  const url = `${RAILS_API_URL}${apiRoot}/spoke-positions?${qs.toString()}`;
  const res = await fetch(
    url,
    createAuthFetchOptions({ cache: "no-store", signal: AbortSignal.timeout(SSR_FETCH_TIMEOUT_MS) }, readerIp),
  );
  if (!res.ok) {
    throw new Error(`fetchAaveV4SpokePositionsServer failed: ${res.status} ${res.statusText}`);
  }
  return (await res.json()) as AaveV4SpokePositionsResponse;
}
