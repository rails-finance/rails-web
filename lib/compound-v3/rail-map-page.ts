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
import type { RailModel } from "@/lib/shared/rail-map/types";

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
