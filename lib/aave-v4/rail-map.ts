// How one address used Aave V4 on Ethereum or Base, as a rail map (ui-jobs
// 963, 982): Aave V3's model (lib/aave-v3/rail-map.ts) on Aave V4's
// deployment (lib/aave-v4/rail-map-family.ts, a setting per chain), whose
// markets are the answer's. The rail answer (GET /api/aave-v4/rail/<address>,
// GET /api/aave-v4-base/rail/<address>) is in Aave V3's contract with a zone
// per spoke, reserves by reserveId, footpaths naming the position manager
// and `served_thru_block.events_note`; Base's carries `coverage` too.
//
// RESERVE NAMES. The answer names a reserve by its id alone. Its symbol,
// decimals and underlying token come from the reads Aave V4's position page
// makes (`aaveV4RailTokens`): the positions list (spoke key, reserveId,
// symbol, decimals, token), the timeline's window (spoke name, reserveId and
// symbol; the decimals of a flow in that symbol), and the hubs' credit lines
// (a spoke's symbol, decimals and token). A reserve none of them names is
// "Reserve <id>" with no amounts.
//
// Pure, and imports nothing through `@/`, so scripts/test loads it directly.

import type { RailModel } from "../shared/rail-map/types";
import {
  aaveRailAnswer,
  aaveRailAnswerReserves,
  buildAaveRailModel,
  type AaveRailAnswer,
  type AaveRailContext,
} from "../aave-v3/rail-map";
import { aaveReserveIdOf } from "../aave-v3/rail-map-family";
import {
  AAVE_V4_ETHEREUM_RAIL,
  aaveV4RailDeployment,
  aaveV4RailMarkets,
  type AaveV4RailSetting,
} from "./rail-map-family";
import { SPOKE_NAME_TO_KEY } from "./spoke-meta";

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});
const lc = (s: unknown) => (typeof s === "string" ? s.toLowerCase() : "");

/** The answer's spokes, in the map's order. */
export const aaveV4AnswerMarkets = (json: unknown, setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL): string[] =>
  aaveV4RailMarkets(Array.isArray(obj(json).markets) ? (obj(json).markets as unknown[]) : [], setting);

/** The adapter: Aave V4's rail answer as the map reads it, on its spokes. */
export const aaveV4RailAnswer = (json: unknown, setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL): AaveRailAnswer =>
  aaveRailAnswer(json, aaveV4RailDeployment(aaveV4AnswerMarkets(json, setting), setting));

/** How complete Base's lending lane is, as /api/aave-v4-base/coverage shapes
 *  `coverage` (rails-server base_lending_coverage). */
export interface AaveV4RailCoverage {
  deployBlock: number;
  historyComplete: boolean;
  backfillNextBlock: number | null;
  backfillTo: number | null;
  sourceCheckpoint: number | null;
  accountsTotal: number;
  accountsRead: number;
  refreshedAt: string;
}

/** The answer's `coverage`, inside served_thru_block (Base's route puts it
 *  there) or beside it: undefined
 *  where the answer carries none, null where it says it could not tell. */
export function aaveV4RailCoverage(json: unknown): AaveV4RailCoverage | null | undefined {
  const top = obj(json);
  const served = obj(top.served_thru_block);
  const c = "coverage" in top ? top.coverage : "coverage" in served ? served.coverage : undefined;
  if (c === undefined) return undefined;
  const o = obj(c);
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  if (num(o.deployBlock) == null || typeof o.historyComplete !== "boolean") return null;
  return {
    deployBlock: num(o.deployBlock)!,
    historyComplete: o.historyComplete,
    backfillNextBlock: num(o.backfillNextBlock),
    backfillTo: num(o.backfillTo),
    sourceCheckpoint: num(o.sourceCheckpoint),
    accountsTotal: num(o.accountsTotal) ?? 0,
    accountsRead: num(o.accountsRead) ?? 0,
    refreshedAt: typeof o.refreshedAt === "string" ? o.refreshedAt : "",
  };
}

/** A token as the map reads it: its symbol, decimals and address. */
export type AaveV4RailToken = { symbol: string; decimals: number; address?: string };

/** What names the reserves: the reads Aave V4's position page makes, each
 *  in its wire shape, only the fields read here. */
export interface AaveV4NameSources {
  /** GET <api root>/positions `positions`; on Base, the spoke's reserves
   *  (GET /api/aave-v4-base/reserves) after them, in the same shape. */
  positions?: readonly {
    spoke: string;
    reserveId: string | number;
    reserveSymbol: string;
    reserveAddress?: string;
    reserveDecimals?: number;
  }[];
  /** GET /api/aave-v4/timeline `events`. */
  events?: readonly unknown[];
  /** GET /api/aave-v4/hubs `lines`. */
  lines?: readonly { spoke: string; symbol: string; underlying?: string; decimals?: number }[];
}

/** Every reserve the answer names, with its symbol where a source names it,
 *  and its token where one gives its decimals. */
export function aaveV4RailTokens(
  a: AaveRailAnswer,
  markets: readonly string[],
  src: AaveV4NameSources,
  setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL,
): { tokens: Record<string, AaveV4RailToken>; symbols: Record<string, string> } {
  const dep = aaveV4RailDeployment(markets, setting);
  const named = new Map<string, { symbol: string; decimals?: number; address?: string }>();
  const set = (k: string, symbol: string | undefined, decimals?: number, address?: string) => {
    if (!symbol) return;
    const was = named.get(k);
    named.set(k, {
      symbol: was?.symbol ?? symbol,
      decimals: was?.decimals ?? (typeof decimals === "number" ? decimals : undefined),
      address: was?.address ?? (/^0x[0-9a-f]{40}$/.test(lc(address)) ? lc(address) : undefined),
    });
  };
  for (const p of src.positions ?? [])
    set(`${p.spoke}/${Number(p.reserveId)}`, p.reserveSymbol, p.reserveDecimals, p.reserveAddress);
  for (const e of src.events ?? []) {
    const data = obj(obj(obj(e).context).data);
    const spoke = SPOKE_NAME_TO_KEY[String(data.spokeName ?? "")];
    if (!spoke) continue;
    const flows = Array.isArray(obj(e).flows) ? (obj(e).flows as unknown[]).map(obj) : [];
    const flowOf = (symbol: unknown) => flows.find((f) => f.tokenSymbol === symbol);
    for (const [id, symbol] of [
      [data.reserveId, data.reserveSymbol],
      [data.collateralReserveId, data.collateralSymbol],
    ]) {
      if (typeof id !== "number" || typeof symbol !== "string") continue;
      const f = flowOf(symbol);
      set(`${spoke}/${id}`, symbol, f?.tokenDecimals as number | undefined, f?.token as string | undefined);
    }
  }
  const tokens: Record<string, AaveV4RailToken> = {};
  const symbols: Record<string, string> = {};
  for (const r of aaveRailAnswerReserves(a, (x) => x, dep)) {
    const n = named.get(r.address);
    // A hubs line is keyed by the spoke's key and the token's symbol.
    const line = n ? (src.lines ?? []).find((l) => l.spoke === r.market && l.symbol === n.symbol) : undefined;
    symbols[r.address] = n?.symbol ?? `Reserve ${aaveReserveIdOf(r.address)}`;
    const decimals = n?.decimals ?? line?.decimals;
    const address = n?.address ?? (line?.underlying ? lc(line.underlying) : undefined);
    if (n && typeof decimals === "number")
      tokens[r.address] = { symbol: n.symbol, decimals, ...(address ? { address } : {}) };
  }
  return { tokens, symbols };
}

/** The address's Aave V4 rail map; with `tx`, that one transaction's. */
export const buildAaveV4RailModel = (
  a: AaveRailAnswer,
  markets: readonly string[],
  ctx: Omit<AaveRailContext, "deployment">,
  opts: { tx?: string | null } = {},
  setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL,
): RailModel => buildAaveRailModel(a, { ...ctx, deployment: aaveV4RailDeployment(markets, setting) }, opts);
