// A wallet search on the Liquity V2 family's listings opens the wallet page
// (ui-jobs 738): a listing URL whose `?q=` names a whole address or an ENS
// name redirects to /wallet/<wallet>?protocol=<family>, so an old shared link
// lands there with an HTTP redirect before the listing renders. Anything else
// passes through to the listing.
//
// A chain off the site for now (lib/shared/chains.ts `CHAINS_OFF_SITE`; ui-jobs 994):
// each of its URLs, its explorers at any depth, its /coverage and its /status page,
// is rewritten to app/(app)/off-site/<chain>, which answers 404 with the "isn't covered"
// page. The address stays as typed, and no explorer page under the chain runs.

import { NextResponse, type NextRequest } from "next/server";
import { CHAINS, isChainOffSite } from "@/lib/shared/chains";
import { readListQuery } from "@/lib/shared/list-filter";
import { walletSearchHref } from "@/lib/wallet/wallet-filters";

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

/** The slug of the off-site chain a path belongs to (`/optimism/…`, `/coverage/optimism`,
 *  `/status/optimism`); null for any other path. */
function offSiteChainOf(pathname: string): string | null {
  const m = /^\/(?:(?:coverage|status)\/)?([^/]+)(?:\/|$)/.exec(pathname);
  const chain = m ? Object.values(CHAINS).find((c) => c.slug === m[1]) : undefined;
  return chain && isChainOffSite(chain.id) ? chain.slug : null;
}

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const off = offSiteChainOf(pathname);
  if (off) return NextResponse.rewrite(new URL(`/off-site/${off}`, request.url));
  const href = walletSearchHref(LISTINGS[pathname.replace(/\/$/, "")], readListQuery(searchParams));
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
    "/base/basedollar",
    "/base/basedollar/stability-pool",
    // Optimism, off the site while it is in CHAINS_OFF_SITE (the matcher has to be literal,
    // so a chain added to that set adds its three lines here; scripts/test/chain-launch.test.mjs
    // checks it). The proxy passes these through once the chain leaves the set.
    "/optimism/:path*",
    "/coverage/optimism",
    "/status/optimism",
  ],
};
