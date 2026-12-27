// Lido Lend backend reads: every read the explorer makes, in one file. The
// route names are rails-server's /api/lido-lend family (shaped as /api/morpho's;
// lib/lido-lend/wire.ts); when the server half lands with other names, they
// change here and nowhere else. The roster routes (/market-roster,
// /markets/created) are not read: the deployment record names Lido's one
// market (lib/lido-lend/deployment.ts).
//
// FIXTURES. Outside production, LIDO_LEND_FIXTURES=1 answers every read from
// lib/lido-lend/fixtures.ts and makes no request, so the pages can be built
// before the server serves them; `lidoLendFixtures()` tells a page to say so.
//
// HISTORY LOADING. Until the history is seeded every route answers 503 with
// the code LIDO_LEND_HISTORY_INCOMPLETE; `read` throws LidoLendHistoryLoading for it, and
// the pages show it as a loading state (lib/lido-lend/loading.ts).
//
// SERVER-ONLY: called by the pages' server halves and the listing's proxy
// (app/api/lido-lend/positions), never from the browser bundle.

import { answeredEveryRow, leaveOutContracts } from "@/lib/shared/listed-contracts";
import { explorerIsFixture } from "@/lib/shared/page-is-fixture";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { isIncompleteAnswer, LidoLendHistoryLoading } from "@/lib/lido-lend/loading";
import {
  fixtureMarketControls,
  fixtureMarketState,
  fixturePositions,
  fixtureRail,
  fixtureTimeline,
} from "@/lib/lido-lend/fixtures";
import { MORPHO_RAIL_UNSERVED, morphoRailAnswer, type MorphoRailAnswer } from "@/lib/morpho/rail-map-answer";
import type {
  RawLidoLendMarketControls,
  RawLidoLendMarketState,
  RawLidoLendPositionsResponse,
  RawLidoLendTimelineResponse,
} from "@/lib/lido-lend/wire";
import type { LidoLendPositionRow, LidoLendPositionSide } from "@/lib/shared/types/event-shape";

/** rails-server's route for each read. */
export const LIDO_LEND_API = {
  base: "/api/lido-lend",
  positions: "/positions",
  timeline: (positionId: string) => `/position/${positionId}/timeline`,
  marketState: "/market-state",
  /** No Morpho twin: the controller's state and its changes. */
  marketControls: "/market-controls",
  /** One address's activity as rail-map rows, Morpho's rail answer with
   *  Lido Lend's slots filled (rails-server routes/lidoLendRail.ts). */
  rail: (address: string) => `/rail/${address}`,
} as const;

/** The fixture switch: development only. */
export function lidoLendFixtures(): boolean {
  return explorerIsFixture("lido-lend");
}

export class LidoLendReadError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function read<T>(
  path: string,
  readerIp?: string,
  signal?: AbortSignal,
  onAnswer?: (res: Response) => void,
): Promise<T> {
  const base = process.env.RAILS_API_URL;
  if (!base) throw new Error("RAILS_API_URL environment variable is not set");
  const res = await fetch(`${base}${LIDO_LEND_API.base}${path}`, {
    ...createAuthFetchOptions({ signal }, readerIp),
    cache: "no-store",
  });
  if (await isIncompleteAnswer(res)) throw new LidoLendHistoryLoading();
  if (!res.ok)
    throw new LidoLendReadError(res.status, `lido-lend ${path.split("?")[0]}: ${res.status} ${res.statusText}`);
  onAnswer?.(res);
  return (await res.json()) as T;
}

export interface LidoLendPositionsQuery {
  /** Leave out the contracts that are not wallets (lib/shared/listed-contracts.ts).
   *  The listing asks; the market page's depositors and a look-up do not. */
  leaveOutContracts?: boolean;
  status?: LidoLendPositionRow["status"][];
  user?: string;
  side?: LidoLendPositionSide[];
  market?: string;
  sortBy?: "lastActivity" | "events" | "created";
  sortOrder?: "asc" | "desc";
  limit?: number;
  offset?: number;
}

/** The proxy's search params → a typed query; anything unrecognised is dropped. */
export function parseLidoLendPositionsQuery(sp: URLSearchParams): LidoLendPositionsQuery {
  const status = (sp.get("status") ?? "")
    .split(",")
    .filter((x): x is LidoLendPositionRow["status"] => ["open", "closed", "liquidated", "settled"].includes(x));
  const side = (sp.get("side") ?? "")
    .split(",")
    .filter((x): x is LidoLendPositionSide => x === "borrow" || x === "lend" || x === "vault");
  const user = sp.get("user");
  const market = sp.get("market");
  const sortBy = sp.get("sortBy");
  const limit = Number(sp.get("limit"));
  const offset = Number(sp.get("offset"));
  return {
    status: status.length ? status : undefined,
    side: side.length ? side : undefined,
    user: user && /^0x[0-9a-fA-F]{40}$/.test(user) ? user.toLowerCase() : undefined,
    market: market && /^(0x)?[0-9a-fA-F]{64}$/.test(market) ? market.toLowerCase() : undefined,
    sortBy: sortBy === "events" || sortBy === "created" || sortBy === "lastActivity" ? sortBy : undefined,
    sortOrder: sp.get("sortOrder") === "asc" ? "asc" : "desc",
    limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : undefined,
    offset: Number.isFinite(offset) && offset > 0 ? offset : undefined,
  };
}

export async function readLidoLendPositions(
  q: LidoLendPositionsQuery,
  readerIp?: string,
  signal?: AbortSignal,
): Promise<RawLidoLendPositionsResponse & { everyRow?: boolean }> {
  if (lidoLendFixtures()) return fixturePositions(q);
  const qs = new URLSearchParams();
  if (q.status?.length) qs.set("status", q.status.join(","));
  if (q.user) qs.set("user", q.user);
  if (q.side?.length) qs.set("side", q.side.join(","));
  if (q.market) qs.set("market", q.market.replace(/^0x/, ""));
  if (q.sortBy) qs.set("sortBy", q.sortBy);
  qs.set("sortOrder", q.sortOrder ?? "desc");
  if (q.limit != null) qs.set("limit", String(q.limit));
  if (q.offset != null) qs.set("offset", String(q.offset));
  if (q.leaveOutContracts) leaveOutContracts(qs);
  let everyRow = false;
  const raw = await read<RawLidoLendPositionsResponse>(
    `${LIDO_LEND_API.positions}?${qs.toString()}`,
    readerIp,
    signal,
    (res) => (everyRow = answeredEveryRow(res)),
  );
  return { ...raw, everyRow };
}

/** One position's history; null where the index holds none. */
export async function readLidoLendTimeline(
  positionId: string,
  readerIp?: string,
): Promise<RawLidoLendTimelineResponse | null> {
  if (lidoLendFixtures()) return fixtureTimeline(positionId.slice(positionId.indexOf("-") + 1));
  try {
    return await read<RawLidoLendTimelineResponse>(LIDO_LEND_API.timeline(positionId), readerIp);
  } catch (err) {
    if (err instanceof LidoLendReadError && (err.status === 404 || err.status === 400)) return null;
    throw err;
  }
}

/** Every market's replayed market(id) fields; null while the index has none. */
export async function readLidoLendMarketState(readerIp?: string): Promise<RawLidoLendMarketState | null> {
  if (lidoLendFixtures()) return fixtureMarketState();
  try {
    return await read<RawLidoLendMarketState>(LIDO_LEND_API.marketState, readerIp);
  } catch (err) {
    if (err instanceof LidoLendReadError && err.status === 404) return null;
    throw err;
  }
}

/** The controller's state and changes for one market; null where none is served. */
export async function readLidoLendMarketControls(
  marketId: string,
  readerIp?: string,
): Promise<RawLidoLendMarketControls | null> {
  if (lidoLendFixtures()) return fixtureMarketControls();
  try {
    return await read<RawLidoLendMarketControls>(
      `${LIDO_LEND_API.marketControls}?market=${marketId.replace(/^0x/, "")}`,
      readerIp,
    );
  } catch (err) {
    if (err instanceof LidoLendReadError && err.status === 404) return null;
    throw err;
  }
}

/** The rows the map reads at most. */
const RAIL_LIMIT = 500;

/** One address's rail answer (Morpho's shape, Lido Lend's slots filled, its
 *  vault served): the unserved answer on a 404 (the route not deployed), an
 *  ok answer with no rows for an address with none, null where the read
 *  fails or the history is still loading. The fixtures answer for their
 *  accounts. */
export async function readLidoLendRail(
  address: string,
  tx?: string | null,
  readerIp?: string,
): Promise<MorphoRailAnswer | null> {
  if (lidoLendFixtures()) {
    const json = fixtureRail(address, tx);
    return json ? morphoRailAnswer(json) : { ...MORPHO_RAIL_UNSERVED, status: "ok", rows: [], totalRows: 0 };
  }
  const qs = tx ? `?tx=${tx}` : `?limit=${RAIL_LIMIT}`;
  try {
    return morphoRailAnswer(await read<unknown>(`${LIDO_LEND_API.rail(address)}${qs}`, readerIp));
  } catch (err) {
    if (err instanceof LidoLendReadError && err.status === 404) return MORPHO_RAIL_UNSERVED;
    console.error("lido-lend map read failed:", err);
    return null;
  }
}
