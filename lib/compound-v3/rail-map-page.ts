// The Compound V3 map page's state from its read (ui-jobs 963), on the
// server: the model over the markets the answer names, each market's
// position page, and beside it the answer's block and its sentence on the
// event view, and what it does not count, with its reasons; on Base, the
// block its balances are read through and the lane's coverage; on Arbitrum,
// an address whose history Rails has not read is its own state, naming the
// position pages that read it. scripts/test
// renders the view from it, so a test builds the model the page builds.

import { buildCompoundRailModel, compoundRailGroups } from "@/lib/compound-v3/rail-map";
import type { CompoundRailMarketGroup } from "@/lib/compound-v3/rail-map-layout";
import type { CompoundRailRead } from "@/lib/compound-v3/rail-map-fixture";
import { COMPOUND_V3_ETHEREUM_RAIL, type CompoundV3RailSetting } from "@/lib/compound-v3/rail-map-family";
import type { RailLaneCoverage } from "@/lib/shared/rail-map/coverage";
import { railTxFromParam } from "@/lib/shared/rail-map/tx";
import type { RailModel, RailTx } from "@/lib/shared/rail-map/types";
import type { CompoundRailAnswer } from "@/lib/compound-v3/rail-map";
import {
  compoundOneAnswerOf,
  compoundOneBoxFilter,
  compoundOneMapState,
  type CompoundBoxFilter,
  type CompoundOneMapState,
} from "@/lib/compound-v3/rail-one-map";

/** The page's state: the map's, and the answer's lines under it. */
export type CompoundV3MapState =
  | {
      kind: "ok";
      model: RailModel;
      groups: CompoundRailMarketGroup[];
      /** The newest block the answer's events are served through. */
      block: string | null;
      /** The block its balances are read through, where it says (Base). */
      stateBlock?: string;
      /** The answer's sentence on the event view. */
      eventsNote: string | null;
      /** What the answer does not count: each reason in its words. */
      notCounted: { id: string; reason: string | null }[];
      /** Base's lane coverage, where the answer carries it. */
      coverage?: RailLaneCoverage | null;
    }
  | { kind: "unread" }
  /** Arbitrum: Rails has not read this address's history; the answer's
   *  words, and the wallet's position pages, where opening one reads it. */
  | { kind: "not_stored"; reason: string | null; overviewHref: string };

/** An address's position page in a market, on the deployment's explorer. */
export const compoundV3PositionHref = (
  address: string,
  market: string,
  setting: CompoundV3RailSetting = COMPOUND_V3_ETHEREUM_RAIL,
): string => `${setting.explorerPath}/${market}/${address}`;

export function compoundV3MapState(
  address: string,
  read: CompoundRailRead | null,
  tx?: string | string[] | null,
  setting: CompoundV3RailSetting = COMPOUND_V3_ETHEREUM_RAIL,
): CompoundV3MapState {
  if (read == null) return { kind: "unread" };
  const a = read.answer;
  if (a.status === "not_stored")
    return {
      kind: "not_stored",
      reason: a.notStoredReason ?? null,
      overviewHref: `${setting.explorerPath}/${address}`,
    };
  const groups = compoundRailGroups(a, read.tokens, setting);
  // Ethereum's context and state keep their keys: its golden hashes them.
  const base = setting !== COMPOUND_V3_ETHEREUM_RAIL;
  return {
    kind: "ok",
    model: buildCompoundRailModel(
      a,
      {
        groups,
        tokens: read.tokens,
        positionHref: (m) => compoundV3PositionHref(address, m, setting),
        ...(base ? { setting } : {}),
      },
      { tx: railTxFromParam(tx), owner: address },
    ),
    groups,
    block: a.block,
    ...(a.stateBlock ? { stateBlock: a.stateBlock } : {}),
    eventsNote: a.eventsNote ?? null,
    notCounted: a.notCounted.map((id) => ({ id, reason: a.notCountedReason[id] ?? null })),
    ...(read.coverage === undefined ? {} : { coverage: read.coverage }),
  };
}

/** The one map page's state (ui-jobs 998): the one map's state from the
 *  answer split by who acted, the whole model and the parts for the sheets,
 *  the markets, the answer's lines (as the family map page states them), and
 *  what `?tx=` marks: the routes and the absorb the transaction travelled,
 *  lit, and its band, centred. Arbitrum's address with no stored history is
 *  its own state, as on the family map page. */
export type CompoundOneMapPageState =
  | (Omit<Extract<CompoundV3MapState, { kind: "ok" }>, "kind"> & {
      kind: "ok";
      one: CompoundOneMapState;
      parts: { own: RailModel; absorb: RailModel };
      answer: CompoundRailAnswer;
      mark: { focus: string | null; marked: string[]; tx: RailTx | null; notice: string | null };
    })
  | Exclude<CompoundV3MapState, { kind: "ok" }>;

export function compoundOneState(
  address: string,
  read: CompoundRailRead | null,
  tx?: string | string[] | null,
  setting: CompoundV3RailSetting = COMPOUND_V3_ETHEREUM_RAIL,
): CompoundOneMapPageState {
  const page = compoundV3MapState(address, read, null, setting);
  if (page.kind !== "ok" || !read) return page as Exclude<CompoundV3MapState, { kind: "ok" }>;
  const a = read.answer;
  const ctx = {
    groups: page.groups,
    tokens: read.tokens,
    positionHref: (m: string) => compoundV3PositionHref(address, m, setting),
    ...(setting !== COMPOUND_V3_ETHEREUM_RAIL ? { setting } : {}),
  };
  const opts = { owner: address };
  const whole = page.model;
  const parts = {
    own: buildCompoundRailModel(compoundOneAnswerOf(a, "own"), ctx, opts),
    absorb: buildCompoundRailModel(compoundOneAnswerOf(a, "absorb"), ctx, opts),
  };
  const one = compoundOneMapState(setting, page.groups, a, { whole, ...parts }, address, read.roster ?? null);
  // `?tx=`: the transaction's routes and absorb lit, its band centred.
  const hash = railTxFromParam(tx);
  const picked = hash ? buildCompoundRailModel(a, ctx, { ...opts, tx: hash }) : null;
  const marked: string[] = [];
  let focus: string | null = null;
  if (picked?.tx) {
    const h = picked.tx.hash;
    for (const [id, r] of Object.entries(parts.own.routes))
      if (r.txs.includes(h) && r.market) {
        marked.push(`route:${id}`);
        focus ??= r.market;
      }
    for (const x of one.absorbs)
      if (x.txs.includes(h)) {
        marked.push(`hit:absorb:${x.market}`);
        focus ??= x.market;
      }
    if (whole.routes["withdrawn-to"]?.txs.includes(h)) marked.push("route:withdrawn-to");
  }
  return {
    ...page,
    one,
    parts,
    answer: a,
    mark: { focus, marked, tx: picked?.tx ?? null, notice: picked?.txNotice ?? null },
  };
}

/** A Compound V3 one map line's timeline filter, on the map of `by`. */
export function compoundBoxFilter(
  by: string,
  read: CompoundRailRead | null,
  box: string | null | undefined,
  setting: CompoundV3RailSetting = COMPOUND_V3_ETHEREUM_RAIL,
): CompoundBoxFilter | null {
  const s = compoundOneState(by, read, null, setting);
  if (s.kind !== "ok") return null;
  return compoundOneBoxFilter(s.parts, s.one, s.answer, by, box);
}
