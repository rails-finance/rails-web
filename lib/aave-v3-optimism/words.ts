// The words of Aave V3's Optimism pages (rails-ops ui-jobs 578): the front door
// and the account card. The card's labels follow Aave V3's position card
// (components/protocol/aave-v3/aave-v3-position-card.tsx) and Aave V4 on Arc's.

import type { OpInterest, OpPositionFigures } from "./position";
import { pastLiquidationLine, sayKey } from "../shared/liquidation-next";
import { aaveV3LiquidationTerms, aaveV3OriginRules, aaveV3PastLine } from "../aave-v3/liquidation-terms";

/** Aave V3 Optimism's Pool runs revision 12 (rails-ops reference/official-docs/aave-v3.md, "Pool revisions"). */
const AAVE_V3_OPTIMISM_RULES = aaveV3OriginRules(12);

export const LABEL = "Aave V3";

const num = (x: number) =>
  x.toLocaleString("en-US", {
    maximumFractionDigits: x >= 1000 ? 0 : x >= 1 ? 4 : 8,
    maximumSignificantDigits: x < 1 ? 4 : undefined,
  });

/** One amount in its unit. */
export const amount = (x: number, unit: string) => `${num(x)} ${unit}`;
export const usd = (x: number) =>
  x !== 0 && Math.abs(x) < 0.01
    ? `${x < 0 ? "−" : ""}<$0.01`
    : x.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: Math.abs(x) >= 1000 ? 0 : 2,
      });
export const pctText = (x: number, digits = 2) => `${(x * 100).toFixed(digits)}%`;
export const hfText = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export const FRONT_DOOR = {
  links: { markets: "Markets" },
};

export const POSITION_PAGE = {
  title: "Aave V3 position",
  sub: "Pool · Optimism",
  unanswered: "The read of this position did not answer. Try again in a minute.",
  empty: "This address supplies and borrows nothing on Aave V3 on Optimism.",
};

export const CARD_WORDS = {
  heading: "Position summary",
  supplied: "Supplied",
  suppliedTip: "What the position has supplied to the Pool, in dollars at Aave's oracle.",
  debt: "Debt",
  debtTip: "What the position owes the Pool, with interest, in dollars at Aave's oracle.",
  health: "Health factor",
  healthTip:
    "Collateral counted at each asset's liquidation threshold, divided by debt, both at Aave's oracle. Below 1 the position can be liquidated.",
  noDebt: "no debt",
  room: "Room to borrow",
  roomTip:
    "How much more the position can borrow in dollars before its collateral's loan-to-value is used up; in E-Mode, the category's loan-to-value.",
  /** A row's label is the symbol, linked to its reserve page, then its side. */
  supplySide: "supplied",
  debtSide: "borrowed",
  reserveHref: (asset: string) => `/optimism/aave-v3/markets/${asset.toLowerCase()}`,
  collateralFlag: "collateral",
  notCollateral: "not collateral",
  reserves: "Reserves",
  columns: { asset: "Asset", amount: "Amount", threshold: "Threshold", rate: "Rate", interest: "Interest, 30 days" },
  thresholdTip:
    "The asset's liquidation threshold, the share of its value the health factor counts; in E-Mode, the category's threshold.",
  rateTip: "The reserve's current supply or borrow rate for a year, as an APR.",
  interestTip:
    "The interest the row earned or paid over the last 30 days, shown where nothing was supplied, withdrawn, borrowed or repaid on it in that time.",
  withheld: {
    opened: "opened inside the window",
    changed: "changed inside the window",
    unread: "not read",
  } as Record<Exclude<OpInterest["state"], "ok">, string>,
  unpriced: "no dollar price",
  emode: (label: string) => `E-Mode: ${label}`,
  foot: "Dollar values use Aave's oracle at the same block.",
};

/** Where the collateral and the debt are one asset, a price move shifts both
 *  sides together and interest is what moves the health factor: one sentence,
 *  else none. */
function priceTogether(p: OpPositionFigures): string[] {
  const collateral = p.supplied.filter((x) => x.isCollateral);
  if (!collateral.length || !p.borrowed.length) return [];
  const both = [...collateral, ...p.borrowed];
  if (new Set(both.map((x) => x.asset.toLowerCase())).size !== 1) return [];
  // One asset on both sides: each side grows at its own rate, so the health factor falls where the
  // borrow rate is above the supply rate, whatever the two amounts.
  const which = `Its collateral and debt are both ${collateral[0].symbol}`;
  return [
    p.borrowed[0].borrowApr > collateral[0].supplyApr
      ? `${which}, so a price move shifts both sides and interest owed outgrowing interest earned lowers the health factor.`
      : `${which}, so a price move shifts both sides and interest is what moves the health factor.`,
  ];
}

/** Past the line (ui-jobs 908): the Pool runs revision 12, so the V3.3 close
 *  rule and the grace period hold (lib/aave-v3/liquidation-terms.ts; rails-ops
 *  reference/official-docs/aave-v3.md, "Pool revisions"). */
const PAST_LINE = {
  next_not_borrower_close_factor: "Anyone but the borrower can now repay up to half of the debt.",
  next_not_borrower_all: "Anyone but the borrower can now repay all of the debt.",
  next_not_borrower_all_one: "Anyone but the borrower can now repay all of one debt asset in a call.",
  next_not_borrower_part: "Anyone but the borrower can now repay part or all of one debt asset in a call.",
  bonus_figure: "The position gives up collateral worth the repayment plus {bonus}.",
  bonus_range: "The position gives up collateral worth the repayment plus {bonus_min} to {bonus_max}.",
  bonus_unread: "The position gives up collateral worth the repayment plus a bonus.",
  small_debt_one: "This position owes under $2,000 of {syms}, so one call can repay all of it.",
  small_debt_some: "This position owes under $2,000 each of {syms}, so one call can repay any one in full.",
  small_coll_one: "This position holds under $2,000 of {syms} as collateral, so one call can take all of it.",
  small_coll_some:
    "This position holds under $2,000 each of {syms} as collateral, so one call can take any one in full.",
  pause_off_grace:
    "None of this position's reserves is paused; Rails does not read whether a grace period delays liquidation.",
  pause_on_one: "The {syms} reserve is paused, which stops any liquidation that uses it.",
  pause_on_some: "The {syms} reserves are paused, which stops any liquidation that uses them.",
  inactive_one: "The {syms} reserve is inactive, which stops any liquidation that uses it.",
  inactive_some: "The {syms} reserves are inactive, which stops any liquidation that uses them.",
  stopped_some: "The {syms} reserves are paused or inactive, which stops any liquidation that uses them.",
  grace_unread: "Rails does not read whether a grace period delays liquidation.",
} as const;
type PastLineId = keyof typeof PAST_LINE;
const PAST_LINE_IDS = Object.keys(PAST_LINE) as PastLineId[];

const joinSyms = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** The sentences past the line, at most `cap`, in order; the configuration
 *  word is read for every reserve, so the pause is never unread here. */
export function pastLineWords(p: OpPositionFigures, hf: number, cap = 4): string[] {
  const emode = p.emode;
  const t = aaveV3LiquidationTerms(
    p.reserves.map((x) => ({
      symbol: x.symbol,
      collateral: x.isCollateral && x.supplied > 0,
      debt: x.debt > 0,
      liquidationBonusBps: x.liquidationBonusBps,
      inEmode: emode != null && x.inEmode,
      active: x.active,
      paused: x.paused,
      collateralUsd: x.suppliedUsd,
      debtUsd: x.debtUsd,
    })),
    emode?.liquidationBonusBps,
    hf,
  );
  return aaveV3PastLine(t, AAVE_V3_OPTIMISM_RULES, cap).map((say) => {
    const vars: Record<string, string> = { ...say.vars, syms: joinSyms(say.syms) };
    return PAST_LINE[sayKey(say.id, PAST_LINE_IDS)].replace(/\{([a-z_]+)\}/g, (_, k: string) => vars[k] ?? "");
  });
}

/** The (i) explanation's groups for one account. */
export function cardExplainer(p: OpPositionFigures): { title: string; bullets: string[] }[] {
  const groups: { title: string; bullets: string[] }[] = [
    {
      title: "What this position holds",
      bullets: [
        p.supplied.length
          ? `It supplies ${p.supplied.map((x) => `${amount(x.supplied, x.symbol)}${x.isCollateral ? " as collateral" : ""}`).join(", ")}.`
          : "It supplies nothing.",
        p.borrowed.length
          ? `It borrows ${p.borrowed.map((x) => amount(x.debt, x.symbol)).join(", ")}.`
          : "It borrows nothing.",
        ...(p.emode
          ? [
              `It is in the ${p.emode.label} E-Mode category, which gives the assets it counts higher thresholds and limits borrowing to the assets it allows.`,
            ]
          : []),
      ],
    },
  ];
  if (p.healthFactor != null) {
    const hfLine = `Its health factor is ${hfText(p.healthFactor)}: collateral at its liquidation thresholds is ${hfText(p.healthFactor)} times its debt.`;
    // Past the line the liquidation's terms are said: four a group, eight
    // in the pane with the interest group's two (prose-limits Z1), and the
    // health factor line steps aside where they fill it.
    const cap = Math.min(4, 8 - groups[0].bullets.length - 2);
    const past = pastLiquidationLine(p.healthFactor) ? pastLineWords(p, p.healthFactor, cap) : null;
    groups.push({
      title: "How close it is to liquidation",
      bullets: past
        ? past.length < cap
          ? [hfLine, ...past]
          : past
        : [
            hfLine,
            "If the health factor falls below 1, anyone can repay part of the debt and take collateral at a bonus.",
            ...priceTogether(p),
          ],
    });
  }
  groups.push({
    title: "Interest over 30 days",
    bullets: [
      "The figure is the interest each row earned or paid over the last 30 days: its amount now less its amount 30 days back.",
      "It is shown only where nothing was added to or taken from the row in that time; a supply, withdrawal, borrow or repay inside the 30 days hides it.",
    ],
  });
  return groups;
}
