// A GET of the api whose answer every reader shares: the same for everyone,
// and kept for `revalidate` seconds by its path alone.
//
// The kept layer is `unstable_cache`, and the call inside is `no-store` and
// carries the reader's IP, as fetch-asset-prices-now.ts reads. Next's fetch
// cache keys on the request's headers, X-Rails-Reader-IP among them, so there
// each reader would fill an entry of their own. The api budgets a call by that
// header (rails-server api/src/middleware/rate-limiter.ts), so a miss counts
// against the reader who caused it; without the header it would count against
// the Vercel address it left from, which other readers' calls share.
//
// A failed read is thrown and not kept. Inside another `unstable_cache` the
// kept answer is not looked up (Next reads through a nested cache, as it does
// a nested fetch), and the fresh one is kept for the next reader.
//
// SERVER-ONLY. Reads `RAILS_API_URL` + `API_BEARER_TOKEN`.

import { unstable_cache } from "next/cache";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";

/** An answer that is not a 2xx. */
export class ApiReadError extends Error {
  readonly status: number;
  constructor(status: number, path: string, statusText: string) {
    super(`${path.split("?")[0]} failed: ${status} ${statusText}`);
    this.status = status;
  }
}

export async function sharedApiRead<T>(
  path: string,
  { revalidate, timeoutMs, readerIp }: { revalidate: number; timeoutMs: number; readerIp?: string | null },
): Promise<T> {
  const base = process.env.RAILS_API_URL;
  if (!base) throw new Error("RAILS_API_URL environment variable is not set");
  const read = unstable_cache(
    async () => {
      const res = await fetch(
        `${base}${path}`,
        createAuthFetchOptions({ cache: "no-store", signal: AbortSignal.timeout(timeoutMs) }, readerIp ?? undefined),
      );
      if (!res.ok) {
        void res.body?.cancel().catch(() => undefined);
        throw new ApiReadError(res.status, path, res.statusText);
      }
      return (await res.json()) as T;
    },
    ["shared-api-read", "1", path],
    { revalidate },
  );
  return read();
}
