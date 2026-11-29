// What a liquidation of an Aave V3 family position past its line repays and
// pays, and what can stop it (rails-ops ui-jobs 908, phase B): Aave V3 on
// Ethereum, Base, Arbitrum and Optimism, SparkLend and Seamless. Pure, and
// imports only the chooser, so scripts/test/liquidation-next-aave.test.mjs
// runs it; the sentences are each family's (position_words, or Optimism's
// words file), keyed by what `aaveV3PastLine` returns.
//
// The close rule follows the Pool's revision (rails-ops reference/official-docs/
// aave-v3.md, "Pool revisions"):
//   - "v3_3", revision 7 and up (Core, Prime, EtherFi and Base at 11, Arbitrum
//     and Optimism at 12): half of the debt, or all of it at a health factor
//     of 0.95 or below; where the position's debt or collateral in a reserve
//     is under $2,000 the half cap is lifted for that reserve, and a call can
//     still take no more collateral than it holds (aave-v3-origin v3.7.0
//     LiquidationLogic.sol, MIN_BASE_MAX_CLOSE_FACTOR_THRESHOLD); from v3.4.0 (revision 8) the
//     borrower cannot liquidate itself (ValidationLogic, SelfLiquidation);
//     a reserve can sit in a liquidation grace period, which Rails does not
//     read;
//   - "v3_0", SparkLend (sparklend-v1-core) and Seamless (revision 2): half of
//     one debt asset in a call, or all of it at 0.95 or below, anyone acting, with no
//     dollar threshold and no grace period.
// The bonus is the collateral reserve's (configuration bits 32-47), or the
// wallet's e-mode category's where the category counts that collateral. A
// paused or inactive reserve (bits 60 and 56) stops any liquidation that uses
// it. A stored answer carries none of these, and the pane says so.

import { liquidationNext } from "../shared/liquidation-next";

export type AaveV3CloseRule = "v3_0" | "v3_3";

/** What a deployment's Pool code says about who can liquidate, how much one
 *  call repays, and whether a reserve can sit in a grace period. */
export interface AaveV3LiquidationRules {
  close: AaveV3CloseRule;
  who: "anyone" | "not_borrower";
  grace: boolean;
}

/** The rules of an aave-v3-origin Pool at `revision` (rails-ops
 *  reference/official-docs/aave-v3.md, "Pool revisions"): the grace period
 *  from v3.1.0 (4), the $2,000 close rule from v3.3.0 (7), the borrower kept
 *  from liquidating itself from v3.4.0 (8). */
export function aaveV3OriginRules(revision: number): AaveV3LiquidationRules {
  return {
    close: revision >= 7 ? "v3_3" : "v3_0",
    who: revision >= 8 ? "not_borrower" : "anyone",
    grace: revision >= 4,
  };
}

/** SparkLend: its revision 4 is sparklend's own numbering. sparklend-v1-core
 *  (v1.0.0 to v1.1.0-rc.1, POOL_REVISION 5) has the V3.0 close factor, no
 *  liquidation grace period (Pool.sol) and no self-liquidation check
 *  (ValidationLogic.sol validateLiquidationCall). */
export const SPARKLEND_RULES: AaveV3LiquidationRules = { close: "v3_0", who: "anyone", grace: false };

/** Core, Prime and EtherFi run revision 11. */
export const AAVE_V3_ETHEREUM_RULES = aaveV3OriginRules(11);
/** Seamless runs revision 2 of its V3.0 fork (rails-ops reference/official-docs/seamless.md). */
export const SEAMLESS_RULES = aaveV3OriginRules(2);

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
  /** The position's collateral and debt in this reserve, in dollars at the
   *  Pool's oracle; null or absent where unpriced. */
  collateralUsd?: number | null;
  debtUsd?: number | null;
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
  /** Reserves the position holds under $2,000 in, priced: owed, and as
   *  collateral. */
  smallDebt: string[];
  smallCollateral: string[];
  /** Every held reserve is priced, so the $2,000 check could be made. */
  smallKnown: boolean;
  /** How many debt assets the position owes. */
  debtCount: number;
}

/** The $2,000 line of the V3.3 close rule. */
const CLOSE_ALL_USD = 2_000;

/** The terms for a position holding `held` at health factor `hf`, the
 *  wallet's e-mode category paying `emodeBonusBps` (null or absent for
 *  none, or unread). */
export function aaveV3LiquidationTerms(
  held: AaveV3HeldReserve[],
  emodeBonusBps: number | null | undefined,
  hf: number,
): AaveV3LiquidationTerms {
  const mine = held.filter((r) => r.collateral || r.debt);
  const coll = mine.filter((r) => r.collateral);
  // A collateral the category counts takes the category's bonus; where that
  // is unread, the bonus is unread, never the reserve's.
  const bps = coll.map((r) => (r.inEmode ? (emodeBonusBps ?? undefined) : r.liquidationBonusBps));
  // A reserve at 0 is no collateral to the Pool: it is not taken.
  const paying = bps.filter((b): b is number => b != null && b > 10_000);
  const bonus =
    bps.some((b) => b == null) || paying.length === 0
      ? null
      : { min: Math.min(...paying) / 10_000 - 1, max: Math.max(...paying) / 10_000 - 1 };
  const switchesRead =
    mine.length > 0 && mine.every((r) => typeof r.paused === "boolean" && typeof r.active === "boolean");
  const debts = mine.filter((r) => r.debt);
  return {
    repayAll: hf <= AAVE_V3_CLOSE_ALL_HF,
    bonus,
    switchesRead,
    paused: switchesRead ? mine.filter((r) => r.paused).map((r) => r.symbol) : [],
    inactive: switchesRead ? mine.filter((r) => !r.paused && r.active === false).map((r) => r.symbol) : [],
    smallDebt: debts.filter((r) => r.debtUsd != null && r.debtUsd < CLOSE_ALL_USD).map((r) => r.symbol),
    smallCollateral: coll
      .filter((r) => r.collateralUsd != null && r.collateralUsd < CLOSE_ALL_USD)
      .map((r) => r.symbol),
    smallKnown: debts.every((r) => r.debtUsd != null) && coll.every((r) => r.collateralUsd != null),
    debtCount: debts.length,
  };
}

/** One sentence past the line: its id and which symbols it names. */
export interface AaveV3PastLineSay {
  id: string;
  /** The printed bonus figures, from the chooser. */
  vars: { bonus: string; bonus_min: string; bonus_max: string };
  /** The stopped reserves (`paused_syms`) or the small ones (`small_syms`). */
  syms: string[];
}

/** The sentences that close a pane past the line, at most `cap` of them, in
 *  the order they are said: who repays how much, what the position gives up,
 *  the $2,000 rule (v3_3 above 0.95, where a reserve is under it), then what
 *  can stop it. Where `cap` is short they are kept in this order of need:
 *  who repays, the pause, the $2,000 rule, the bonus, the grace period. On
 *  v3_3 above 0.95, where the $2,000 check cannot be made (a reserve
 *  unpriced) or its sentence does not fit, the who sentence says "part or
 *  all" rather than claim the half cap. */
export function aaveV3PastLine(
  t: AaveV3LiquidationTerms,
  rules: AaveV3LiquidationRules,
  cap: number,
): AaveV3PastLineSay[] {
  const v33 = rules.close === "v3_3";
  const next = liquidationNext({
    who: rules.who,
    repay: t.repayAll ? "all" : "close_factor",
    closeFactor: t.repayAll ? 1 : 0.5,
    bonus: t.bonus ? { kind: "range", ...t.bonus } : null,
    pause: !t.switchesRead
      ? { state: "unread" }
      : t.paused.length + t.inactive.length > 0
        ? { state: "on", count: t.paused.length + t.inactive.length }
        : { state: "off" },
  });
  const vars = { bonus: next.vars.bonus, bonus_min: next.vars.bonus_min, bonus_max: next.vars.bonus_max };
  const say = (id: string, syms: string[] = []): AaveV3PastLineSay => ({ id, vars, syms });
  const who = say(next.key.replace(/_(figure|range)$/, ""));
  const lines: { rank: number; s: AaveV3PastLineSay }[] = [{ rank: 0, s: who }];
  lines.push({ rank: 3, s: say(!t.bonus ? "bonus_unread" : next.vars.bonus ? "bonus_figure" : "bonus_range") });
  let small: AaveV3PastLineSay | null = null;
  if (v33 && !t.repayAll) {
    const n = (xs: string[]) => (xs.length === 1 ? "one" : "some");
    if (t.smallDebt.length > 0) small = say(`small_debt_${n(t.smallDebt)}`, t.smallDebt);
    else if (t.smallCollateral.length > 0) small = say(`small_coll_${n(t.smallCollateral)}`, t.smallCollateral);
    if (small) lines.push({ rank: 2, s: small });
  }
  const stopped = [...t.paused, ...t.inactive];
  const g = rules.grace ? "_grace" : "";
  const pauseId =
    next.pauseKey === "pause_unread"
      ? `pause_unread${g}`
      : next.pauseKey === "pause_off"
        ? `pause_off${g}`
        : t.inactive.length === 0
          ? next.pauseKey!
          : t.paused.length === 0
            ? next.pauseKey!.replace("pause_on", "inactive")
            : "stopped_some";
  lines.push({ rank: 1, s: say(pauseId, stopped) });
  if (rules.grace && stopped.length > 0) lines.push({ rank: 4, s: say("grace_unread") });
  const kept = new Set(
    [...lines]
      .sort((a, b) => a.rank - b.rank)
      .slice(0, Math.max(0, cap))
      .map((l) => l.s),
  );
  // Who, and how much: all of one asset where several are owed; part or all
  // where the half cap may not hold and the pane cannot say why.
  if (t.repayAll) {
    if (rules.who === "not_borrower" && t.debtCount > 1) who.id = `${who.id}_one`;
  } else if (v33 && (!t.smallKnown || (small != null && !kept.has(small))))
    who.id = who.id.replace("_close_factor", "_part");
  return lines.map((l) => l.s).filter((s) => kept.has(s));
}
