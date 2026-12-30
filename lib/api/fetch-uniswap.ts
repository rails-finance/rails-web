import "server-only";

// Clients for rails-server's Uniswap and PancakeSwap routes (rails-ops ui-jobs
// 556, 568, 573, 575): one position at the head and 30 days back, a pair's
// hookless pools at four reads, and a wallet's positions. Raw values;
// lib/uniswap/position.ts and pairs.ts do the math; lib/uniswap/at-block-paths.ts
// builds the paths. Cached as the routes cache: a minute for a position or a
// wallet, five for a pair. Base's wallet read, which asks for V4 (ui-jobs 1011),
// is not cached: an answer with `v4Unread` is sent no-store, and a minute's hold
// would keep "not read" on the page after V4 can be read.
//
// SERVER-ONLY: reads RAILS_API_URL and the bearer token.

import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { keptRead, READ_WAIT_MS } from "@/lib/api/kept-read";
import { isReadCeiling } from "@/lib/shared/read-ceiling";
import { apiSlot, isPastReadDeadline } from "@/lib/wallet/api-hop";
import type { UniChainId, UniProtocol } from "@/lib/uniswap/deployments";
import { asksV4, pairPath, positionPath, positionsPath } from "@/lib/uniswap/at-block-paths";
import { devV4FixtureOn } from "@/lib/uniswap/dev-v4-fixture-gate";
import type { UniPairRead, UniPositionRead, UniPositionsRead, UniswapVersion } from "@/lib/uniswap/types";

/** An answer, a 404 from the route, the daily read ceiling's 503 (lib/shared/read-ceiling.ts), or no answer,
 *  with the route's error code where it gave one. */
export type UniAnswer<T> =
  | { kind: "ok"; data: T }
  | { kind: "not-found" }
  | { kind: "ceiling" }
  | { kind: "error"; code?: string };

/** One at-block route's answer; `who` names the protocol in the log. Aerodrome's client reads through it.
 *  `revalidate`: the seconds past which no answer is served (kept-read.ts), or "no-store" to keep none. */
export async function readAtBlock<T>(
  path: string,
  revalidate: number | "no-store",
  who = "uniswap",
): Promise<UniAnswer<T>> {
  const base = process.env.RAILS_API_URL;
  if (!base) return { kind: "error" };
  try {
    // Inside a wallet read, one slot of the api host's cap (lib/wallet/api-hop.ts).
    return await apiSlot(async (): Promise<UniAnswer<T>> => {
      const res = await fetch(
        `${base}${path}`,
        createAuthFetchOptions(
          revalidate === "no-store"
            ? { cache: "no-store", signal: AbortSignal.timeout(READ_WAIT_MS) }
            : keptRead(revalidate),
        ),
      );
      if (res.status === 404) return { kind: "not-found" };
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
        if (isReadCeiling(res.status, body)) return { kind: "ceiling" };
        console.error(`${who}: ${path} answered ${res.status}`);
        return { kind: "error", ...(typeof body?.error === "string" ? { code: body.error } : {}) };
      }
      return { kind: "ok", data: (await res.json()) as T };
    });
  } catch (error) {
    if (isPastReadDeadline(error)) console.error(`${who}: ${path} is past the read's deadline`);
    else console.error(`${who}: ${path} did not answer`, error);
    return { kind: "error" };
  }
}

/** GET /api/at-block/uniswap/position */
export async function fetchUniswapPosition(
  version: UniswapVersion,
  id: string,
  protocol: UniProtocol = "uniswap",
  chainId: UniChainId = 1,
): Promise<UniAnswer<UniPositionRead>> {
  const answer = await readAtBlock<UniPositionRead>(positionPath(version, id, protocol, chainId), 60, protocol);
  // DEV ONLY: V4 token amounts from a fixture until the server's flag is on (lib/uniswap/dev-v4-amounts-fixture.ts).
  // The literal NODE_ENV test lets a production build drop the import; devV4FixtureOn is the rule the tests pin.
  if (
    answer.kind === "ok" &&
    process.env.NODE_ENV !== "production" &&
    devV4FixtureOn({
      NODE_ENV: process.env.NODE_ENV,
      NEXT_PUBLIC_UNISWAP_V4_AMOUNTS_FIXTURE: process.env.NEXT_PUBLIC_UNISWAP_V4_AMOUNTS_FIXTURE,
    })
  ) {
    const { applyDevV4AmountsFixture } = await import("@/lib/uniswap/dev-v4-amounts-fixture");
    return { kind: "ok", data: applyDevV4AmountsFixture(answer.data) };
  }
  return answer;
}

/** GET /api/at-block/<protocol>/pair; `a` and `b` are addresses, "native" for the chain's gas coin,
 *  or "eth" on Ethereum. `version`: the explorer's, so a V4 pair page asks for V4 where the chain
 *  waits for the ask. */
export function fetchUniswapPair(
  a: string,
  b: string,
  protocol: UniProtocol = "uniswap",
  chainId: UniChainId = 1,
  version?: UniswapVersion,
): Promise<UniAnswer<UniPairRead>> {
  return readAtBlock(pairPath(a, b, protocol, chainId, version), 300, protocol);
}

/** GET /api/at-block/<protocol>/positions */
export function fetchUniswapPositions(
  owner: string,
  protocol: UniProtocol = "uniswap",
  chainId: UniChainId = 1,
): Promise<UniAnswer<UniPositionsRead>> {
  return readAtBlock(positionsPath(owner, protocol, chainId), asksV4(protocol, chainId) ? "no-store" : 60, protocol);
}
