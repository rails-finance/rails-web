// The amounts an event moved, as a position page's exports list them
// (lib/shared/position-exports.ts). Each family maps its rows to these.

import type { AssetFlow } from "@/lib/shared/types/event-shape";
import { formatUnitsExact } from "@/lib/utils/format";

export interface MovedAmount {
  symbol: string;
  /** Every digit, ungrouped and unsigned; null where the page did not read it. */
  exact: string | null;
  /** `exact` is null because the event's log does not state it. */
  unrecorded?: true;
  /** Into or out of the wallet, where the event says which. */
  sign?: "+" | "-";
  /** What the amount is, where the action's name does not say ("sent to its Trove"). */
  as?: string;
}

/** An amount from its raw integer; null where it or its decimals were not read. */
export const movedAmount = (
  symbol: string,
  raw: string | null | undefined,
  decimals: number | null | undefined,
  more: Pick<MovedAmount, "sign" | "as"> = {},
): MovedAmount => ({
  symbol,
  exact: raw == null || raw === "" || decimals == null ? null : formatUnitsExact(raw.replace(/^[+-]/, ""), decimals),
  ...more,
});

const isZero = (raw: string | null | undefined) => raw != null && /^[+-]?0+$/.test(raw);

/** An amount an event states only where it moved one: none for a zero. */
export const movedPart = (
  symbol: string,
  raw: string | null | undefined,
  decimals: number | null | undefined,
  as?: string,
): MovedAmount[] => (isZero(raw) ? [] : [movedAmount(symbol, raw, decimals, as ? { as } : {})]);

/** An amount signed as its raw integer is; none for a zero. */
export const movedSigned = (
  symbol: string,
  raw: string | null | undefined,
  decimals: number | null | undefined,
): MovedAmount[] =>
  isZero(raw) ? [] : [movedAmount(symbol, raw, decimals, raw == null ? {} : { sign: raw.startsWith("-") ? "-" : "+" })];

/** An event's token flows. `signed` false where a flow out can leave the
 *  position and not the wallet. */
export const movedByFlows = (flows: readonly AssetFlow[] | undefined, signed = true): MovedAmount[] =>
  (flows ?? []).map((f) =>
    movedAmount(
      f.tokenSymbol,
      f.amount,
      f.decimalsUnread ? null : f.tokenDecimals,
      signed ? { sign: f.direction === "in" ? "+" : "-" } : {},
    ),
  );
