// Server-side reads of rails-server's Pendle routes (api/src/routes/pendle.ts),
// with the bearer token. Imported by the Pendle pages, the markets proxy, and the wallet
// view's page and its heading's panel.

import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { READ_WAIT_MS } from "@/lib/api/kept-read";
import { forReader } from "@/lib/api/kept-hourly";
import { ApiReadError, sharedApiRead } from "@/lib/api/shared-read";
import { positionClosed } from "@/lib/pendle/rules";
import type { PendleMarketPage, PendleRoster, PendleTokenMeta, PendleWalletPositions } from "@/lib/pendle/types";
import { resolveErc20Meta } from "@/lib/sources/chain/erc20-meta";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { PendleHeld } from "@/lib/wallet/elsewhere";

/** A read that did not answer: the backend's status and its `code` where it sent one. */
export interface PendleReadFailure {
  ok: false;
  status: number;
  code: string | null;
}
export type PendleRead<T> = { ok: true; data: T } | PendleReadFailure;

async function read<T>(path: string, readerIp?: string, signal?: AbortSignal): Promise<PendleRead<T>> {
  const base = process.env.RAILS_API_URL;
  if (!base) return { ok: false, status: 500, code: "no_api_url" };
  try {
    const res = await fetch(`${base}/api/pendle${path}`, {
      ...createAuthFetchOptions(signal && { signal }, readerIp),
      cache: "no-store",
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { code?: string } | null;
      return { ok: false, status: res.status, code: body?.code ?? null };
    }
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 502, code: "unreachable" };
  }
}

/** The wallet's positions; `market` adds a market its router events may not name (a PT it was sent). */
export const readPendleWallet = (wallet: string, readerIp?: string, market?: string) =>
  read<PendleWalletPositions>(
    `/wallet/${wallet.toLowerCase()}/positions${market ? `?market=${market.toLowerCase()}` : ""}`,
    readerIp,
  );

/** How many positions the wallet's Pendle page draws as open, for the wallet view
 *  (lib/wallet/elsewhere.ts). An answer cut short with none open counts as failed. */
export async function readPendleHeld(wallet: string, readerIp?: string): Promise<PendleHeld> {
  const got = await read<PendleWalletPositions>(
    `/wallet/${wallet.toLowerCase()}/positions`,
    readerIp,
    AbortSignal.timeout(READ_WAIT_MS),
  );
  if (!got.ok) return { open: 0, failed: true };
  try {
    const open = got.data.positions.filter((p) => !positionClosed(p)).length;
    if (!got.data.truncated) return { open, failed: false };
    return open > 0 ? { open, more: true, failed: false } : { open, failed: true };
  } catch {
    // An answer of another shape is a read that failed.
    return { open: 0, failed: true };
  }
}

/** A market at the finalized block; with `before` (a page's `next`), its router events below that cursor. */
export const readPendleMarket = (market: string, readerIp?: string, before?: string) =>
  read<PendleMarketPage>(`/market/${market.toLowerCase()}${before ? `?before=${before}` : ""}`, readerIp);

/** The roster read's deadline. The backend's rebuild after its ten minutes took about 12 s and a cached answer
 *  2.2 s, on the old box in Nov 2026. */
const ROSTER_TIMEOUT_MS = 30_000;

/** The roster, shared by every reader; kept ten minutes, as the backend keeps it, and
 *  never served older than an hour here. A read past its deadline is
 *  `unreachable`, as a failed connection is, and is not kept. */
export async function readPendleRoster(readerIp?: string): Promise<PendleRead<PendleRoster>> {
  if (!process.env.RAILS_API_URL) return { ok: false, status: 500, code: "no_api_url" };
  try {
    const data = await sharedApiRead<PendleRoster>("/api/pendle/markets", {
      revalidate: 600,
      timeoutMs: ROSTER_TIMEOUT_MS,
      readerIp,
      hourly: true,
    });
    return { ok: true, data };
  } catch (e) {
    if (e instanceof ApiReadError) return { ok: false, status: e.status, code: e.code };
    return { ok: false, status: 502, code: "unreachable" };
  }
}

/** The roster for a page a reader waits on: `unreachable` past 15 s. */
export const pendleRosterForReader = (readerIp?: string): Promise<PendleRead<PendleRoster>> =>
  forReader(readPendleRoster(readerIp), () => ({ ok: false, status: 502, code: "unreachable" }));

/** The symbol and decimals of the outside tokens a market's router events
 *  move, through the shared token-metadata path (token_meta, then the chain);
 *  a token whose decimals did not read is left out. */
export async function outsideTokenMeta(page: PendleMarketPage): Promise<Record<string, PendleTokenMeta>> {
  const known = new Set([page.tokens.yieldToken.address, page.tokens.asset.address]);
  const want = [
    ...new Set(page.recent.flatMap((r) => r.legs.filter((l) => l.leg === "token" && l.token).map((l) => l.token!))),
  ].filter((a) => !known.has(a));
  const out: Record<string, PendleTokenMeta> = {
    [page.tokens.yieldToken.address]: {
      symbol: page.tokens.yieldToken.symbol,
      decimals: page.tokens.yieldToken.decimals,
    },
    [page.tokens.asset.address]: { symbol: page.tokens.asset.symbol, decimals: page.tokens.asset.decimals },
  };
  if (want.length === 0) return out;
  const metas = await resolveErc20Meta(want, MAINNET_CHAIN_ID).catch(() => new Map());
  for (const [a, m] of metas) if (!m.unresolved) out[a] = { symbol: m.named ? m.symbol : null, decimals: m.decimals };
  return out;
}
