import "server-only";

// Clients for rails-server's Lido routes (rails-ops ui-jobs 570): a wallet's
// stake in stETH and wstETH with its withdrawal requests, and the protocol's
// totals, at the head and 30 days back. Raw values; lib/lido/stake.ts does the
// math. Cached as the routes cache, a minute. And the wallet's stETH and
// wstETH transfers (lib/lido/history.ts), whose 503 bodies name why none came.
//
// SERVER-ONLY: reads RAILS_API_URL and the bearer token.

import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { keptRead } from "@/lib/api/kept-read";
import { readAtBlock, type UniAnswer } from "@/lib/api/fetch-uniswap";
import { apiSlot, isPastReadDeadline } from "@/lib/wallet/api-hop";
import {
  historyAnswerOfError,
  type LidoHistoryAnswer,
  type LidoHistoryEventAnswer,
  type LidoHistoryEventKey,
  type LidoHistoryEventRead,
  type LidoHistoryRead,
} from "@/lib/lido/history";
import type { LidoProtocolRead, LidoStakeRead } from "@/lib/lido/types";

/** GET /api/at-block/lido/stake */
export function fetchLidoStake(owner: string): Promise<UniAnswer<LidoStakeRead>> {
  const qs = new URLSearchParams({ owner: owner.toLowerCase() });
  return readAtBlock(`/api/at-block/lido/stake?${qs}`, 60, "lido");
}

/** GET /api/at-block/lido/protocol */
export function fetchLidoProtocol(): Promise<UniAnswer<LidoProtocolRead>> {
  return readAtBlock("/api/at-block/lido/protocol", 60, "lido");
}

/** GET /api/lido/history: a 200's rows, or what a 503's `error` says; a 400, a
 *  502 or no answer is `unavailable`. Cached a minute, as the stake read. */
export async function fetchLidoHistory(owner: string): Promise<LidoHistoryAnswer> {
  const base = process.env.RAILS_API_URL;
  if (!base) return { kind: "unavailable" };
  const path = `/api/lido/history?${new URLSearchParams({ owner: owner.toLowerCase(), inputs: "1" })}`;
  try {
    return await apiSlot(async (): Promise<LidoHistoryAnswer> => {
      const res = await fetch(`${base}${path}`, createAuthFetchOptions(keptRead(60)));
      if (res.ok) return { kind: "ok", data: (await res.json()) as LidoHistoryRead };
      const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
      const answer = res.status === 503 ? historyAnswerOfError(body?.error) : historyAnswerOfError(null);
      if (answer.kind === "unavailable") console.error(`lido: ${path} answered ${res.status}`);
      return answer;
    });
  } catch (error) {
    if (isPastReadDeadline(error)) console.error(`lido: ${path} is past the read's deadline`);
    else console.error(`lido: ${path} did not answer`, error);
    return { kind: "unavailable" };
  }
}

/** GET /api/lido/history/event: one row by its key, older than the list's newest too. A 404 or a 400 is
 *  `missing`; the 503s read as the list's. Cached a minute. */
export async function fetchLidoHistoryEvent(owner: string, key: LidoHistoryEventKey): Promise<LidoHistoryEventAnswer> {
  const base = process.env.RAILS_API_URL;
  if (!base) return { kind: "unavailable" };
  const qs = new URLSearchParams({
    owner: owner.toLowerCase(),
    token: key.token,
    block: String(key.block),
    tx: String(key.txIndex),
    log: String(key.logIndex),
    inputs: "1",
  });
  const path = `/api/lido/history/event?${qs}`;
  try {
    return await apiSlot(async (): Promise<LidoHistoryEventAnswer> => {
      const res = await fetch(`${base}${path}`, createAuthFetchOptions(keptRead(60)));
      if (res.ok) return { kind: "ok", data: (await res.json()) as LidoHistoryEventRead };
      // A 404 names no such transfer; a 400 is a key the server refuses, which names none either.
      if (res.status === 404 || res.status === 400) return { kind: "missing" };
      const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
      const answer = res.status === 503 ? historyAnswerOfError(body?.error) : historyAnswerOfError(null);
      if (answer.kind === "unavailable") console.error(`lido: ${path} answered ${res.status}`);
      return answer;
    });
  } catch (error) {
    if (isPastReadDeadline(error)) console.error(`lido: ${path} is past the read's deadline`);
    else console.error(`lido: ${path} did not answer`, error);
    return { kind: "unavailable" };
  }
}
