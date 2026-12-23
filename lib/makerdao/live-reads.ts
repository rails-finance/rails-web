// The vault page's live reads as the browser makes them, and when the timeline
// stops waiting for them. Every failure is an answer: the page then draws what
// it has, and "—" where a figure needs the read.

import type { MakerRateLogResponse } from "@/lib/api/fetch-makerdao-rate-log";
import type { MakerVaultState } from "@/lib/sources/chain/makerdao-position";

/** The vault's live state (/api/chain/makerdao/vault), or null where the
 *  request, its status, its body or the read behind it failed. `ilk` names a
 *  direct-Vat urn's collateral type. */
export async function fetchMakerVaultState(vault: string, ilk?: string): Promise<MakerVaultState | null> {
  try {
    const q = ilk ? `?ilk=${encodeURIComponent(ilk)}` : "";
    const res = await fetch(`/api/chain/makerdao/vault/${encodeURIComponent(vault)}${q}`);
    if (!res.ok) return null;
    return ((await res.json()) as { state?: MakerVaultState | null }).state ?? null;
  } catch {
    return null;
  }
}

/** A rate log's read, finished: `log` null where it failed. */
export interface MakerRateLogRead {
  ilk: string;
  log: MakerRateLogResponse | null;
}

/** An open vault's timeline holds its live slot while the chain read or the
 *  ilk's rate log is out. */
export const makerLiveNotePending = (o: {
  open: boolean;
  chainSettled: boolean;
  ilk: string | null;
  rateLog: MakerRateLogRead | null;
}): boolean => o.open && (!o.chainSettled || (o.ilk != null && o.rateLog?.ilk !== o.ilk));
