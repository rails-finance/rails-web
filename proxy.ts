// Three jobs, in this order.
//
// A paused chain (PAUSED_CHAINS, lib/shared/chains.ts): its explorer routes and
// its /coverage and /status pages are rewritten to the paused page (lib/shared/chain-pause.ts),
// so none of the paused chain's page code runs. The matcher names every non-Ethereum chain's
// routes; the check below decides, so a chain taken out of PAUSED_CHAINS passes through untouched.
//
// A full-screen map held by FULL_MAPS_ON (lib/shared/position-maps.ts) redirects,
// temporarily, to the wallet's page or the protocol's listing
// (lib/shared/position-maps.ts), so none of the map page's code runs.
//
// A wallet search on the Liquity V2 family's listings opens the wallet page
// (ui-jobs 738): a listing URL whose `?q=` names a whole address or an ENS
// name redirects to /wallet/<wallet>?protocol=<family>, so an old shared link
// lands there with an HTTP redirect before the listing renders. Anything else
// passes through to the listing.

import { NextResponse, type NextRequest } from "next/server";
import { readListQuery } from "@/lib/shared/list-filter";
import { walletSearchHref } from "@/lib/wallet/wallet-filters";
import { PAUSED_PREFIX, pausedChainOfPath } from "@/lib/shared/chain-pause";
import { fullMapExit } from "@/lib/shared/position-maps";

/** Each listing's path and the wallet page's protocol for it. */
const LISTINGS: Record<string, string> = {
  "/ethereum/liquity-v2": "liquity-v2",
  "/ethereum/liquity-v2/stability-pool": "liquity-v2",
  "/ethereum/ebisu": "ebisu",
  "/ethereum/ebisu/stability-pool": "ebisu",
  "/ethereum/asymmetry": "asymmetry",
  "/ethereum/asymmetry/stability-pool": "asymmetry",
  "/base/basedollar": "basedollar",
  "/base/basedollar/stability-pool": "basedollar",
};

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const path = pathname.replace(/\/$/, "") || "/";
  if (pausedChainOfPath(path)) return NextResponse.rewrite(new URL(`${PAUSED_PREFIX}${path}`, request.url));
  const exit = fullMapExit(path);
  if (exit) return NextResponse.redirect(new URL(exit, request.url), 307);
  const href = walletSearchHref(LISTINGS[path], readListQuery(searchParams));
  return href ? NextResponse.redirect(new URL(href, request.url)) : NextResponse.next();
}

export const config = {
  matcher: [
    "/ethereum/liquity-v2",
    "/ethereum/liquity-v2/stability-pool",
    "/ethereum/ebisu",
    "/ethereum/ebisu/stability-pool",
    "/ethereum/asymmetry",
    "/ethereum/asymmetry/stability-pool",
    "/ethereum/:protocol/map",
    "/ethereum/:protocol/map/:address",
    "/base",
    "/base/:path*",
    "/arbitrum",
    "/arbitrum/:path*",
    "/sepolia",
    "/sepolia/:path*",
    "/coverage/:chain",
    "/status/:chain",
  ],
};
