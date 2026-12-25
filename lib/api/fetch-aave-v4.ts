// ============================================================================
// FETCH AAVE V4
// ============================================================================
//
// Thin typed clients over /api/aave-v4/timeline and /api/aave-v4/positions.
// From the browser both go via the Next route handlers, which attach the bearer
// token and forward to the rails-server-onboarding Express endpoints. A server
// component passes `baseUrl` + `headers`: the box's own origin with bearer auth
// (`boxHop`, the cheaper path where the proxy only forwards), or this
// deployment's origin with the signed reader headers (`ssrHop`). The paths are
// the same either way, which is what lets one client serve both.
//
// Wire-format contracts:
//   /timeline → BaseActivityEvent[] with AaveV4Context attached. Match the
//     rails-server-onboarding api/src/routes/aaveV4.ts TimelineResponse type.
//     `recent` asks for a WINDOW of the newest N events; without it the box
//     answers the whole history, which its rate limiter counts in the
//     60-a-minute whole-history bucket (rails-ops decisions/0019). A position
//     page passes the window; the CSV export is what asks whole, once.
//   /positions → flat list of (spoke, reserve) rows; one entry per non-zero
//     supply/debt pair from mv_aave_v4_positions.

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { aaveV4WithoutOthersLists } from "@/lib/aave-v4/other-owner";
import { settleFetchMark } from "@/lib/perf/settle-marks";

export type AaveV4ServedStatus = "open" | "closed" | "liquidated";

export interface FetchAaveV4TimelineResult {
  wallet: string;
  /** What this answer CARRIES: the whole history, or the newest window of it. */
  events: BaseActivityEvent[];
  /** What the wallet HAS across every spoke, counted before the window. */
  totalEvents: number;
  /** What each spoke has, keyed by the display name the events carry ("Main",
   *  "Kelp"). Absent on a whole-history answer, where the drawn events are
   *  already the count. A spoke page reads its own entry to number its rows
   *  over the whole history and to say what sits below the cut. */
  eventsBySpoke?: Record<string, number>;
  /** Where `recent` drew the line: `events` holds every event from this block
   *  onward. Null when no window was asked for, and when the wallet holds
   *  fewer events than the window — then the events ARE the history. */
  cutoffBlock?: number | null;
  /** The address's events this answer does not carry: those of its own
   *  positions and those it sent for other owners, by spoke as well. Absent
   *  when it carries them all, and from an api that does not say. Null where
   *  it reached its cap and could not count the rest: `totalEvents` and
   *  `eventsBySpoke` are then floors, and no history is whole. */
  leftOut?: { own: number; others: number; bySpoke: Record<string, { own: number; others: number }> } | null;
  /** The index's status of the wallet's position on each spoke, keyed as
   *  `eventsBySpoke`, the listing's word. Absent from an api before the field. */
  statusBySpoke?: Record<string, AaveV4ServedStatus>;
  /** Under `swaps=1`: the wallet's paired position swaps and how many were
   *  merged into one event each. Absent when the server could not read the
   *  pairs, and the legs are then two events as before. */
  swaps?: { paired: number; merged: number };
}

export interface AaveV4Position {
  spoke: string;
  spokeName: string;
  reserveId: string;
  reserveSymbol: string;
  reserveAddress: string;
  reserveDecimals: number;
  /** Human-readable supply balance. */
  supply: string;
  /** Human-readable debt balance. */
  debt: string;
  lastActivityAt: number;
  lastBlockNumber: number;
  lastTxHash: string | null;
}

export interface FetchAaveV4PositionsResult {
  wallet: string;
  positions: AaveV4Position[];
}

export interface FetchAaveV4Params {
  wallet: string;
  /** SSR override — server components calling the Next API route directly
   *  need an absolute origin since `fetch` in node has no implicit base. */
  baseUrl?: string;
  /** The headers a server render's hop carries, naming the reader to whatever
   *  answers (lib/shared/listing-ssr.ts `ssrHop` / `boxHop`). */
  headers?: HeadersInit;
  /** The deployment's api root ("/api/aave-v4", "/api/aave-v4-base"). */
  apiRoot?: string;
}

export interface FetchAaveV4TimelineParams extends FetchAaveV4Params {
  /** Ask for a WINDOW of the most recent N events instead of the whole
   *  history. The response says where the window opened and what the wallet
   *  holds, per spoke, so the page can number its rows over the whole life.
   *  Omitted keeps the whole-history fetch — which is what the CSV export
   *  wants and what the box's whole-history budget is counting. */
  recent?: number;
}

export async function fetchAaveV4Timeline({
  wallet,
  baseUrl = "",
  headers,
  recent,
  apiRoot = "/api/aave-v4",
}: FetchAaveV4TimelineParams): Promise<FetchAaveV4TimelineResult> {
  // `own=1`: the window keeps every event of the address's own positions and
  // falls on those it sent for other owners.
  const recentQs = recent ? `&recent=${encodeURIComponent(String(recent))}&own=1` : "";
  // `swaps=1`: each position swap is one event (lib/aave-v4/swaps.ts).
  const url = `${baseUrl}${apiRoot}/timeline?wallet=${encodeURIComponent(wallet)}${recentQs}&swaps=1`;
  const done = settleFetchMark("aave-v4-timeline");
  const res = await fetch(url, { cache: "no-store", headers });
  if (!res.ok) {
    done(false);
    throw new Error(`fetchAaveV4Timeline failed: ${res.status} ${res.statusText}`);
  }
  let json = (await res.json()) as FetchAaveV4TimelineResult;
  done(true);
  if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_AAVE_V4_SWAPS_FIXTURE === "1") {
    const { applyDevSwapsFixture } = await import("@/lib/aave-v4/dev-swaps-fixture");
    json = applyDevSwapsFixture(wallet, json);
  }
  // DEV ONLY: the CoW surplus figures of ten fixture swaps (lib/cow/dev-surplus-fixture.ts).
  if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_COW_SURPLUS_FIXTURES === "1") {
    const { applyDevCowToV4 } = await import("@/lib/cow/dev-surplus-fixture");
    json = applyDevCowToV4(json);
  }
  return { ...json, events: aaveV4WithoutOthersLists(json.events ?? [], wallet) };
}

export async function fetchAaveV4Positions({
  wallet,
  baseUrl = "",
  headers,
  apiRoot = "/api/aave-v4",
}: FetchAaveV4Params): Promise<FetchAaveV4PositionsResult> {
  const url = `${baseUrl}${apiRoot}/positions?wallet=${encodeURIComponent(wallet)}`;
  const res = await fetch(url, { cache: "no-store", headers });
  if (!res.ok) {
    throw new Error(`fetchAaveV4Positions failed: ${res.status} ${res.statusText}`);
  }
  return (await res.json()) as FetchAaveV4PositionsResult;
}
