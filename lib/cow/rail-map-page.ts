// The CoW Protocol map page's state from its read (ui-jobs 988), on the
// server: the model over the token groups the answer names, and beside it the
// lines under the map (the block the answer stands at, where Rails' record of
// ETH sells starts, and what it does not count, with its reasons).
// scripts/test builds the model the page builds.

import { buildCowRailModel, cowGapLine, cowNotCountedLines, cowRailGroups } from "@/lib/cow/rail-map";
import type { CowRailMapGroup } from "@/lib/cow/rail-map-layout";
import type { CowRailAnswer } from "@/lib/cow/rail";
import type { RailModel } from "@/lib/shared/rail-map/types";

export type CowMapState =
  | {
      kind: "ok";
      model: RailModel;
      groups: CowRailMapGroup[];
      ethflowRead: boolean;
      /** The Sieve checkpoint the trades are read through. */
      block: number;
      /** Where the ETH sells start, with why, where the answer says it starts late. */
      ethflowFrom: { block: number | null; reason: string } | null;
      notCounted: { id: string; reason: string }[];
      /** The line over the map where the wallet is past the rail's gate (`cowGapLine`); null otherwise. */
      gapLine: string | null;
    }
  | { kind: "unread" };

/** The wallet's CoW page, filtered to tokens. */
export const cowWalletTokensHref = (address: string, tokens: readonly string[]): string =>
  `/ethereum/cow/${address}?token=${tokens.join(",")}`;

export function cowMapState(address: string, a: CowRailAnswer | null): CowMapState {
  if (a == null) return { kind: "unread" };
  const ef = a.history_from.ethflow;
  return {
    kind: "ok",
    model: buildCowRailModel(a, { timelineHref: (tokens) => cowWalletTokensHref(address, tokens) }),
    groups: cowRailGroups(a),
    ethflowRead: a.ethflow_trades === "read",
    block: a.served_thru_block.trades,
    ethflowFrom: ef.reason ? { block: ef.block, reason: ef.reason } : null,
    notCounted: cowNotCountedLines(a),
    gapLine: a.status === "too_heavy" ? cowGapLine(a) : null,
  };
}
