// The Aave V3 map page's state from its read (ui-jobs 963), on the server:
// the page reads it, and scripts/test renders the view from it, so a test
// builds the model the page builds. `tx` is the page's `?tx=`. SparkLend's
// map page builds its state through `aaveFamilyMapState` on its deployment.

import { aaveShort, buildAaveRailModel, aaveRailAnswerReserves, type AaveRailContext } from "@/lib/aave-v3/rail-map";
import { aaveRailReserves } from "@/lib/aave-v3/rail-map-family";
import type { AaveRailRead } from "@/lib/aave-v3/rail-map-load";
import { AAVE_V3_RAIL, type AaveRailDeployment, type AaveRailReserve } from "@/lib/aave-v3/rail-map-layout";
import { V3_SYMBOL_BY_ADDR } from "@/lib/aave-v3/asset-catalog";
import { railTxFromParam } from "@/lib/shared/rail-map/tx";
import type { RailModel, RailTx } from "@/lib/shared/rail-map/types";
import {
  aaveOneAnswerOf,
  aaveOneBoxFilter,
  aaveOneMapState,
  type AaveBoxFilter,
  type AaveOneMapState,
} from "@/lib/aave-v3/rail-one-map";

export type { AaveBoxFilter };

/** A map page's state: the model and the reserves it draws, or the index
 *  unread. */
export type AaveFamilyMapState = { kind: "ok"; model: RailModel; reserves: AaveRailReserve[] } | { kind: "unread" };

/** What a deployment's page reads beside the answer: its catalog's symbols
 *  and the page of the address's position in a market; `delegates`, each
 *  reserve's third parties by name where they are not the credit delegates
 *  (Aave V4's position managers). */
export interface AaveFamilyPage {
  deployment: AaveRailDeployment;
  symbolByAddr: Readonly<Record<string, string>>;
  positionHref: (address: string, market: string) => string;
  delegates?: (read: AaveRailRead) => Record<string, string[]>;
  /** Each reserve's third parties on its supply, by "<market>:<reserve>",
   *  and whether a collateral switch was theirs (Aave V4). */
  supplyParties?: (read: AaveRailRead) => Record<string, { names: string[]; atMark: boolean }>;
}

const AAVE_V3_PAGE: AaveFamilyPage = {
  deployment: AAVE_V3_RAIL,
  symbolByAddr: V3_SYMBOL_BY_ADDR,
  positionHref: (address, market) => `/ethereum/aave-v3/${address}${market === "core" ? "" : `?market=${market}`}`,
};

/** A token's symbol: the catalog's, the token's metadata's, or its address's head. */
const symbolOf =
  (tokens: AaveRailRead["tokens"], catalog: Readonly<Record<string, string>>) =>
  (address: string): string =>
    catalog[address] ?? tokens[address]?.symbol ?? `${address.slice(0, 6)}…${address.slice(-4)}`;

/** Each reserve's delegates, short, by "<market>:<reserve>". */
const delegatesOf = (read: AaveRailRead): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  for (const f of read.answer.footpaths) (out[`${f.market}:${f.reserve}`] ??= []).push(aaveShort(f.delegate));
  return out;
};

/** The model's context for an address: the map's reserves, from the
 *  markets page's roster and the answer; its tokens; its position links. */
function railContext(address: string, read: AaveRailRead, page: AaveFamilyPage): AaveRailContext {
  const dep = page.deployment;
  const reserves = aaveRailReserves(
    read.roster,
    aaveRailAnswerReserves(read.answer, symbolOf(read.tokens, page.symbolByAddr), dep),
    (page.delegates ?? delegatesOf)(read),
    dep,
  );
  const above = page.supplyParties?.(read) ?? {};
  for (const r of reserves) {
    const p = above[`${r.market}:${r.address}`];
    if (p?.names.length) Object.assign(r, { supplyParties: p.names, partyAtMark: p.atMark });
  }
  return {
    reserves,
    tokens: read.tokens,
    emodeLabels: read.roster?.emode,
    positionHref: (market) => page.positionHref(address, market),
    deployment: dep,
  };
}

/** A deployment's map page state (SparkLend's, lib/spark/rail-map-page.ts). */
export function aaveFamilyMapState(
  address: string,
  read: AaveRailRead | null,
  tx: string | string[] | null | undefined,
  page: AaveFamilyPage,
): AaveFamilyMapState {
  if (read == null) return { kind: "unread" };
  const ctx = railContext(address, read, page);
  return {
    kind: "ok",
    model: buildAaveRailModel(read.answer, ctx, { tx: railTxFromParam(tx) }),
    reserves: [...ctx.reserves],
  };
}

export const aaveMapState = (
  address: string,
  read: AaveRailRead | null,
  tx?: string | string[] | null,
): AaveFamilyMapState => aaveFamilyMapState(address, read, tx, AAVE_V3_PAGE);

/** The one map page's state (ui-jobs 998): the one map's state from the
 *  answer split by who acted, the whole model for the sheets, the reserves
 *  for the page's asset gate, and what `?tx=` marks: the routes and acts
 *  the transaction travelled, lit, and its band, centred. */
export type AaveOneMapPageState =
  | {
      kind: "ok";
      one: AaveOneMapState;
      model: RailModel;
      parts: { own: RailModel; atoken: RailModel; liquidation: RailModel };
      reserves: AaveRailReserve[];
      mark: { focus: string | null; marked: string[]; tx: RailTx | null; notice: string | null };
    }
  | { kind: "unread" };

export function aaveFamilyOneState(
  address: string,
  read: AaveRailRead | null,
  tx: string | string[] | null | undefined,
  page: AaveFamilyPage,
): AaveOneMapPageState {
  if (read == null) return { kind: "unread" };
  const ctx = railContext(address, read, page);
  const a = read.answer;
  const whole = buildAaveRailModel(a, ctx);
  const parts = {
    own: buildAaveRailModel(aaveOneAnswerOf(a, "own"), ctx),
    atoken: buildAaveRailModel(aaveOneAnswerOf(a, "atoken"), ctx),
    liquidation: buildAaveRailModel(aaveOneAnswerOf(a, "liquidation"), ctx),
  };
  const one = aaveOneMapState(
    ctx.deployment ?? AAVE_V3_RAIL,
    ctx.reserves,
    a,
    { whole, ...parts },
    address,
    ctx.positionHref,
  );
  // `?tx=`: the transaction's routes and acts lit, its band centred.
  const hash = railTxFromParam(tx);
  const picked = hash ? buildAaveRailModel(a, ctx, { tx: hash }) : null;
  const marked: string[] = [];
  let focus: string | null = null;
  if (picked?.tx) {
    const h = picked.tx.hash;
    const on = (m: RailModel, id: string) => m.routes[id]?.txs.includes(h) ?? false;
    for (const r of ctx.reserves) {
      for (const [m, id, sel] of [
        [parts.own, `supply:${r.key}`, `route:supply:${r.key}`],
        [parts.own, `borrow:${r.key}`, `route:borrow:${r.key}`],
        [parts.atoken, `supply:${r.key}`, `route:atoken:${r.key}`],
      ] as const)
        if (on(m, id)) {
          marked.push(sel);
          focus ??= r.key;
        }
    }
    for (const l of one.liquidations)
      if (l.txs.includes(h)) {
        marked.push(`hit:liquidation:${l.id}`);
        focus ??= l.seized ?? l.repaid;
      }
    if (on(whole, "transfers")) marked.push("route:transfers");
  }
  return {
    kind: "ok",
    one,
    model: whole,
    parts,
    reserves: [...ctx.reserves],
    mark: { focus, marked, tx: picked?.tx ?? null, notice: picked?.txNotice ?? null },
  };
}

export const aaveOneState = (address: string, read: AaveRailRead | null, tx?: string | string[] | null) =>
  aaveFamilyOneState(address, read, tx, AAVE_V3_PAGE);

/** The transactions of the line `box` names on a one map
 *  (`aaveOneBoxFilter`); null where the map was not read. */
export function aaveFamilyBoxFilter(
  state: AaveOneMapPageState,
  box: string | null | undefined,
  page: AaveFamilyPage,
): AaveBoxFilter | null {
  if (state.kind !== "ok") return null;
  return aaveOneBoxFilter(page.deployment, { whole: state.model, ...state.parts }, state.one, box);
}

/** The one map's timeline links carrying a fixture's name, so the position
 *  page resolves a line from the same fixture (a dev aid). */
export function aaveOneWithFixture(state: AaveOneMapPageState, fixture: string | null): AaveOneMapPageState {
  if (state.kind !== "ok" || !fixture) return state;
  const add = (href: string | null) => (href ? `${href}&fixture=${encodeURIComponent(fixture)}` : href);
  const routes = Object.fromEntries(
    Object.entries(state.one.routes).map(([k, r]) => [k, { ...r, timeline: add(r.timeline) }]),
  );
  const liquidations = state.one.liquidations.map((l) => ({ ...l, timeline: add(l.timeline) }));
  return { ...state, one: { ...state.one, routes, liquidations } };
}

/** An Aave V3 one map line's timeline filter, on the map of `by`. */
export const aaveBoxFilter = (by: string, read: AaveRailRead | null, box: string | null | undefined) =>
  aaveFamilyBoxFilter(aaveOneState(by, read, null), box, AAVE_V3_PAGE);
