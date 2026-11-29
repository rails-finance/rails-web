// What a liquidation of an Aave V3 family position past its line repays and
// pays, and what can stop it (rails-ops ui-jobs 908, phase B): Aave V3 on
// Ethereum, Base, Arbitrum and Optimism, SparkLend and Seamless. Pure, no
// imports, so scripts/test/liquidation-next-aave.test.mjs runs it; the
// sentences are each family's (position_words, or Optimism's words file),
// keyed by what `aaveV3NextSay` returns.
//
// The close rule follows the Pool's revision (rails-ops reference/official-docs/
// aave-v3.md, "Pool revisions"):
//   - "v3_3", revision 7 and up (Core, Prime, EtherFi and Base at 11, Arbitrum
//     and Optimism at 12): half of the debt, or all of it at a health factor
//     of 0.95 or below, or where the collateral or the debt in a reserve is
//     under $2,000 (aave-v3-origin LiquidationLogic.sol,
//     MIN_BASE_MAX_CLOSE_FACTOR_THRESHOLD); a reserve can sit in a
//     liquidation grace period, which Rails does not read;
//   - "v3_0", SparkLend (sparklend-v1-core) and Seamless (revision 2): half,
//     or all at 0.95 or below, with no dollar threshold and no grace period.
// The bonus is the collateral reserve's (configuration bits 32-47), or the
// wallet's e-mode category's where the category counts that collateral. A
// paused or inactive reserve (bits 60 and 56) stops any liquidation that uses
// it. A stored answer carries none of these, and the pane says so.

export type AaveV3CloseRule = "v3_0" | "v3_3";

/** At or below this health factor one liquidation can repay all of the debt. */
const AAVE_V3_CLOSE_ALL_HF = 0.95;

/** One reserve the position holds, as the pane needs it. */
export interface AaveV3HeldReserve {
  symbol: string;
  /** Supplied and on as collateral. */
  collateral: boolean;
  /** Owed. */
  debt: boolean;
  /** 10000 plus the bonus in bps; 0 on a reserve that is no collateral;
   *  undefined where the answer does not carry it. */
  liquidationBonusBps?: number;
  /** The wallet's e-mode category counts this reserve as collateral. */
  inEmode?: boolean;
  active?: boolean;
  paused?: boolean;
}

export interface AaveV3LiquidationTerms {
  /** The health factor is at or below 0.95: all of the debt can go at once. */
  repayAll: boolean;
  /** Bonus fractions (0.05 = 5%) across the collateral, lowest and highest;
   *  null where any collateral reserve's bonus is unread. */
  bonus: { min: number; max: number } | null;
  /** Every held reserve carries its paused and active flags. */
  switchesRead: boolean;
  paused: string[];
  /** Inactive and not paused. */
  inactive: string[];
}

/** The terms for a position holding `held` at health factor `hf`, the
 *  wallet's e-mode category paying `emodeBonusBps` (null or absent for
 *  none). */
export function aaveV3LiquidationTerms(
  held: AaveV3HeldReserve[],
  emodeBonusBps: number | null | undefined,
  hf: number,
): AaveV3LiquidationTerms {
  const mine = held.filter((r) => r.collateral || r.debt);
  const coll = mine.filter((r) => r.collateral);
  const bps = coll.map((r) =>
    r.inEmode && emodeBonusBps != null && emodeBonusBps > 10_000 ? emodeBonusBps : r.liquidationBonusBps,
  );
  // A reserve at 0 is no collateral to the Pool: it is not taken.
  const paying = bps.filter((b): b is number => b != null && b > 10_000);
  const bonus =
    bps.some((b) => b == null) || paying.length === 0
      ? null
      : { min: Math.min(...paying) / 10_000 - 1, max: Math.max(...paying) / 10_000 - 1 };
  const switchesRead =
    mine.length > 0 && mine.every((r) => typeof r.paused === "boolean" && typeof r.active === "boolean");
  return {
    repayAll: hf <= AAVE_V3_CLOSE_ALL_HF,
    bonus,
    switchesRead,
    paused: switchesRead ? mine.filter((r) => r.paused).map((r) => r.symbol) : [],
    inactive: switchesRead ? mine.filter((r) => !r.paused && r.active === false).map((r) => r.symbol) : [],
  };
}

/** The sentence ids that close a pane past the line, in the order they are
 *  said: who repays how much at what bonus, the $2,000 rule (v3_3 above
 *  0.95), then what can stop it; and the stopped reserves' symbols (for
 *  `paused_syms`). The `next` id is built as lib/shared/liquidation-next.ts builds it
 *  (`next_<who>_<repay>_<bonus kind>`); the caller checks it with sayKey. */
export function aaveV3NextSay(
  t: AaveV3LiquidationTerms,
  rule: AaveV3CloseRule,
  nextKey: string,
): { ids: string[]; stopped: string[] } {
  const ids: string[] = [nextKey];
  if (rule === "v3_3" && !t.repayAll) ids.push("close_small");
  const grace = rule === "v3_3";
  const stopped = [...t.paused, ...t.inactive];
  if (!t.switchesRead) ids.push(grace ? "pause_unread_grace" : "pause_unread");
  else if (stopped.length === 0) ids.push(grace ? "pause_off_grace" : "pause_off");
  else {
    const n = stopped.length === 1 ? "one" : "some";
    ids.push(t.inactive.length === 0 ? `pause_on_${n}` : t.paused.length === 0 ? `inactive_${n}` : "stopped_some");
    if (grace) ids.push("grace_unread");
  }
  return { ids, stopped };
}
