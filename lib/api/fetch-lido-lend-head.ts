// Client for /api/chain/lido-lend/position: one Lido Lend account's position,
// or the market alone, at the head block (lib/lido-lend/head.ts).

import type { LidoLendHeadResponse } from "@/lib/lido-lend/head";

export async function fetchLidoLendHead(p: { market: string; user?: string }): Promise<LidoLendHeadResponse> {
  const qs = new URLSearchParams({ market: p.market, ...(p.user ? { user: p.user } : {}) });
  const res = await fetch(`/api/chain/lido-lend/position?${qs.toString()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`fetchLidoLendHead failed: ${res.status} ${res.statusText}`);
  return (await res.json()) as LidoLendHeadResponse;
}
