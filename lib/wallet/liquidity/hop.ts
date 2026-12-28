import "server-only";

// The one way the wallet page's Liquidity section (W9) reaches rails-server: each of its eleven
// owner routes goes through `liquidityHop`, each with a wait, in a slot of the cap every
// wallet-page request to the api host shares (lib/wallet/api-hop.ts `apiHop`, ui-jobs 814).
// The routes read the chain, and rails-server holds an owner's answer five minutes, a read still
// running included (its heldLookups), so a reset connection is tried once more: the second request
// joins the first one's read.
//
// SERVER-ONLY: reads RAILS_API_URL and the bearer token.

import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { keptRead } from "@/lib/api/kept-read";
import { isReadCeiling } from "@/lib/shared/read-ceiling";
import { apiHop } from "@/lib/wallet/api-hop";

/** An answer; the daily read ceiling's 503; a Balancer index refusal (503 `index_unavailable`
 *  or `index_behind`); or no answer (any other status, a reset, the wait run out). */
export type HopAnswer<T> =
  | { kind: "ok"; data: T }
  | { kind: "ceiling" }
  | { kind: "refused"; code: string }
  | { kind: "failed"; error: string };

const REFUSALS = new Set(["index_unavailable", "index_behind"]);

/** `waitMs`: the request's wait, cut to what is left before `deadline` (epoch ms) when its slot
 *  is granted. `noStore`: the answer is not kept (Base's Uniswap, `asksV4`). */
export async function liquidityHop<T>(
  path: string,
  opts: { readerIp?: string; waitMs: number; deadline: number; noStore?: boolean },
): Promise<HopAnswer<T>> {
  const base = process.env.RAILS_API_URL?.replace(/\/$/, "");
  if (!base) return { kind: "failed", error: "the api's address is not set" };
  try {
    return await apiHop(async (): Promise<HopAnswer<T>> => {
      const wait = Math.min(opts.waitMs, opts.deadline - Date.now());
      if (wait < 500) return { kind: "failed", error: "no time left in the read's budget" };
      // The web's copy is under a minute old; the server's hold, five minutes, comes on top.
      const signal = AbortSignal.timeout(wait);
      const keep: RequestInit = opts.noStore ? { cache: "no-store", signal } : keptRead(60, { signal });
      const res = await fetch(`${base}${path}`, createAuthFetchOptions(keep, opts.readerIp));
      if (res.ok) return { kind: "ok", data: (await res.json()) as T };
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (res.status === 503 && body?.error && REFUSALS.has(body.error)) return { kind: "refused", code: body.error };
      if (isReadCeiling(res.status, body)) return { kind: "ceiling" };
      return { kind: "failed", error: `answered ${res.status}` };
    });
  } catch (err) {
    return { kind: "failed", error: err instanceof Error ? err.message : String(err) };
  }
}
