// What happens next to a position past its liquidation line (rails-ops
// ui-jobs 908, after MakerDAO's 894): who can act, how much of the debt they
// repay, what the position gives up over the repayment, and whether anything
// can pause it. This file picks the sentence and formats its figures; the
// words are each family's (content/<family>/event-prose.yaml `position_words`,
// or the family's words file), keyed by what it returns here. Pure, no
// imports, so scripts/test/liquidation-next.test.mjs runs it.
//
// A family states its terms once and says the key it gets back:
//
//   const next = liquidationNext({ who: "anyone", repay: "any", bonus: { kind: "figure", value: lif - 1 }, pause: { state: "none" } });
//   positionNodes(sayKey(next.key, ["next_anyone_any_figure"]), { … });
//
// `sayKey` names the ids in a literal list, which is how scripts/check-event-prose.mjs
// sees which strings the explanation reads.
//
// Room for the next families (ui-jobs 908 phase B). Aave V3.0 repays up to a
// close factor (50%, all of it under a health factor of 0.95): `repay:
// "close_factor"` with `closeFactor` 0.5 or 1. Aave V3.3 adds the rule that a
// position under $2,000 of debt or collateral goes whole: a further repay
// rule beside "to_target". A reserve's liquidation grace period, once read,
// is `pause: { state: "on", count }`.

/** Past the liquidation line: a health factor under 1. At exactly 1 the
 *  position is at the line, and the Aave, Morpho and Compound checks still
 *  pass it. */
export const pastLiquidationLine = (hf: number | null | undefined): boolean =>
  hf != null && Number.isFinite(hf) && hf < 1;

/** Who can liquidate: any address, any address but the borrower's, or only
 *  the liquidators the protocol has approved. */
export type LiquidationWho = "anyone" | "not_borrower" | "approved";

/** How much of the debt one liquidation repays.
 *  - any: any part, up to all of it (Morpho Blue, Euler V2);
 *  - close_factor: up to a share of one borrowed market's debt (Compound V2);
 *  - half_or_all: half or all of it (Dolomite);
 *  - to_target: enough to bring the health factor back to a target, or all
 *    of it where a dust remainder would be left (Aave V4);
 *  - all: the whole position at once (Compound V3 absorb, Liquity V1);
 *  - to_threshold: until the position is back at its threshold (Fluid);
 *  - deprecated: the whole of a deprecated market's borrow, whatever the
 *    health (Compound V2);
 *  - close_factor_and_deprecated: both, where the position borrows from
 *    deprecated markets and live ones (Compound V2). */
export type LiquidationRepay =
  | "any"
  | "close_factor"
  | "half_or_all"
  | "to_target"
  | "all"
  | "to_threshold"
  | "deprecated"
  | "close_factor_and_deprecated";

/** What the position gives up over the repayment, as a fraction (0.05 = 5%):
 *  one figure, a range across its collateral, a ceiling, or a floor (the
 *  protocol can add to it in a way Rails does not read). */
export type LiquidationBonus =
  | { kind: "figure"; value: number }
  | { kind: "range"; min: number; max: number }
  | { kind: "up_to"; max: number }
  | { kind: "at_least"; min: number };

/** Whether liquidation can be paused, and whether it is:
 *  - none: nothing can pause it;
 *  - off / on: Rails reads it, and `count` of the position's markets are paused;
 *  - unread: an address can pause it and Rails does not read whether it has. */
export type LiquidationPause =
  | { state: "none" }
  | { state: "off" }
  | { state: "on"; count: number }
  | { state: "unread" };

export interface LiquidationTerms {
  who: LiquidationWho;
  repay: LiquidationRepay;
  /** The close factor, a fraction: `repay: "close_factor"` only. */
  closeFactor?: number;
  /** Null where the family's words state the reward (Liquity's fixed one). */
  bonus: LiquidationBonus | null;
  /** Null where the page says nothing about pausing (no source states one). */
  pause: LiquidationPause | null;
}

export type LiquidationPauseKey = "pause_none" | "pause_off" | "pause_on_one" | "pause_on_some" | "pause_unread";

export interface LiquidationNext {
  /** `next_<who>_<repay>`, then `_<bonus kind>` when there is a bonus: the
   *  id of the family's sentence. A range whose ends print the same reads as
   *  a figure. */
  key: string;
  /** The id of the pause sentence, or null for none. */
  pauseKey: LiquidationPauseKey | null;
  /** The figures, printed: `bonus` for a figure, a ceiling or a floor;
   *  `bonus_min` and `bonus_max` for a range; `close_factor`. Empty where the
   *  terms carry none. */
  vars: { bonus: string; bonus_min: string; bonus_max: string; close_factor: string };
}

/** A fraction as a percentage to two places, trailing zeros dropped: "5%",
 *  "4.38%", "7.5%". */
export function liquidationPct(f: number): string {
  const s = (Math.round(f * 1e4) / 100).toFixed(2).replace(/\.?0+$/, "");
  return `${s}%`;
}

export function liquidationNext(t: LiquidationTerms): LiquidationNext {
  const vars = { bonus: "", bonus_min: "", bonus_max: "", close_factor: "" };
  let bonusKind: LiquidationBonus["kind"] | null = null;
  const b = t.bonus;
  if (b) {
    if (b.kind === "range") {
      const lo = liquidationPct(Math.min(b.min, b.max));
      const hi = liquidationPct(Math.max(b.min, b.max));
      if (lo === hi) {
        bonusKind = "figure";
        vars.bonus = lo;
      } else {
        bonusKind = "range";
        vars.bonus_min = lo;
        vars.bonus_max = hi;
      }
    } else {
      bonusKind = b.kind;
      vars.bonus = liquidationPct(b.kind === "figure" ? b.value : b.kind === "up_to" ? b.max : b.min);
    }
  }
  if ((t.repay === "close_factor" || t.repay === "close_factor_and_deprecated") && t.closeFactor != null)
    vars.close_factor = liquidationPct(t.closeFactor);
  const key = `next_${t.who}_${t.repay}${bonusKind ? `_${bonusKind}` : ""}`;
  const p = t.pause;
  const pauseKey: LiquidationPauseKey | null =
    p == null
      ? null
      : p.state === "on"
        ? p.count === 1
          ? "pause_on_one"
          : "pause_on_some"
        : p.state === "none"
          ? "pause_none"
          : p.state === "off"
            ? "pause_off"
            : "pause_unread";
  return { key, pauseKey, vars };
}

/** The key, as one of the ids the caller lists. A key outside the list is a
 *  family's terms out of step with its words: it throws, so a test meets it
 *  before a reader does. */
export function sayKey<K extends string>(key: string, ids: readonly K[]): K {
  const hit = ids.find((id) => id === key);
  if (hit == null) throw new Error(`liquidation-next: ${key} is not among ${ids.join(", ")}`);
  return hit;
}
