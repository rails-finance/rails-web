// What a liquidation of an Aave V4 position past its line repays and pays
// (rails-ops ui-jobs 908), from the spoke's liquidation configuration and the
// position's reserves as the Base hub page's /reserves serves them.
//
// The bonus, as aave-v4 src/spoke/libraries/LiquidationLogic.sol
// `calculateLiquidationBonus` computes it: the collateral reserve's maximum
// at a health factor at or under the spoke's healthFactorForMaxBonus; above
// it, falling linearly to a minimum of (maximum − 100%) × liquidationBonusFactor
// + 100% at a health factor of 1. A liquidation reverts where the collateral
// or the debt reserve is paused (`_validateLiquidationCall`), and where the
// spoke is halted or inactive at the hub.
//
// /reserves serves each reserve's current dynamic configuration. A position
// keeps the Max Liquidation Bonus snapshotted into its own dynamic config
// key, which can be an older one and can be higher or lower, so the pane
// states the figure as the reserve's current terms, never as the position's
// ceiling; reading the position's own (getLiquidationBonus(reserveId, user,
// hf)) is ui-jobs 914. Pure, no imports, so
// scripts/test/liquidation-next.test.mjs runs it.

/** The bonus multiplier (1.05 = 5% over the debt repaid) at `hf`.
 *  `maxBonus` is a multiplier, `bonusFactor` a fraction. */
export function aaveV4LiquidationBonus(
  hf: number,
  maxBonus: number,
  hfForMaxBonus: number,
  bonusFactor: number,
): number {
  if (hf <= hfForMaxBonus || hfForMaxBonus >= 1) return maxBonus;
  const min = (maxBonus - 1) * bonusFactor + 1;
  const w = (1 - hf) / (1 - hfForMaxBonus);
  return min + (maxBonus - min) * Math.max(0, Math.min(1, w));
}

export interface AaveV4LiquidationTerms {
  targetHealthFactor: number;
  healthFactorForMaxBonus: number;
  /** Bonus fractions (0.05 = 5%) at the position's health factor, lowest
   *  and highest across its collateral reserves. */
  bonusNow: { min: number; max: number };
  /** The highest bonus fraction those reserves reach. */
  bonusMax: number;
  /** The health factor is above healthFactorForMaxBonus: the bonus still
   *  grows as it falls. */
  rising: boolean;
  /** The position's reserves that are paused, collateral and debt. */
  paused: string[];
  /** The spoke is halted, or inactive, at the hub for one of the position's
   *  reserves; null when neither. */
  spokeStop: "halted" | "inactive" | null;
}

type Spoke = {
  name: string;
  spoke: string;
  targetHealthFactor: number;
  healthFactorForMaxBonus: number;
  liquidationBonusFactorBps: number;
};
type Reserve = {
  spoke: string;
  reserveId: number;
  symbol: string | null;
  paused: boolean;
  maxLiquidationBonusBps?: number | null;
  spokeActive?: boolean | null;
  spokeHalted?: boolean | null;
};
type Held = { reserveId: number; symbol: string; collateral: boolean; debt: boolean };

/** The terms for a position on spoke `spokeName` holding `held` (by
 *  reserve id), at health factor `hf`. Null where the answer lacks the
 *  spoke, the position holds no collateral, or a collateral reserve has no
 *  maximum bonus. */
export function aaveV4LiquidationTerms(
  read: { spokes: Spoke[]; reserves: Reserve[] },
  spokeName: string,
  held: Held[],
  hf: number,
): AaveV4LiquidationTerms | null {
  const s = read.spokes.find((x) => x.name === spokeName);
  if (!s || !(s.targetHealthFactor > 0)) return null;
  const mine = new Map(read.reserves.filter((r) => r.spoke === s.spoke).map((r) => [r.reserveId, r]));
  const coll = held.filter((h) => h.collateral).map((h) => mine.get(h.reserveId));
  if (coll.length === 0 || coll.some((r) => r?.maxLiquidationBonusBps == null)) return null;
  const factor = s.liquidationBonusFactorBps / 10_000;
  const now = coll.map(
    (r) => aaveV4LiquidationBonus(hf, r!.maxLiquidationBonusBps! / 10_000, s.healthFactorForMaxBonus, factor) - 1,
  );
  const touched = held.map((h) => ({ h, r: mine.get(h.reserveId) })).filter((x) => x.r != null);
  return {
    targetHealthFactor: s.targetHealthFactor,
    healthFactorForMaxBonus: s.healthFactorForMaxBonus,
    bonusNow: { min: Math.min(...now), max: Math.max(...now) },
    bonusMax: Math.max(...coll.map((r) => r!.maxLiquidationBonusBps! / 10_000 - 1)),
    rising: hf > s.healthFactorForMaxBonus,
    paused: touched.filter((x) => x.r!.paused).map((x) => x.h.symbol),
    spokeStop: touched.some((x) => x.r!.spokeHalted === true)
      ? "halted"
      : touched.some((x) => x.r!.spokeActive === false)
        ? "inactive"
        : null,
  };
}

/** What the Risk group holds past the line, given `room`, the bullets it has
 *  left under the four-a-group limit (prose-limits Z1): the next step first,
 *  then, for a pause that stops liquidation, the pause over the bonus, and
 *  otherwise the bonus over the unpaused line. */
export function aaveV4PastLinePlan(room: number, stopped: boolean): { next: boolean; bonus: boolean; pause: boolean } {
  const next = room >= 1;
  const left = next ? room - 1 : 0;
  return stopped ? { next, pause: left >= 1, bonus: left >= 2 } : { next, bonus: left >= 1, pause: left >= 2 };
}
