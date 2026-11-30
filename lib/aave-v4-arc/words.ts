// The words of Aave V4's Arc pages (rails-ops ui-jobs 577): the front door, a
// wallet's spokes and a spoke account's card. The card's labels follow the
// Ethereum spoke card's (components/protocol/aave-v4/aave-v4-spoke-card.tsx).

import type { ArcInterest, ArcPositionFigures, ArcWalletSpoke } from "./position";
import { liquidationNext, pastLiquidationLine, sayKey } from "../shared/liquidation-next";

export const LABEL = "Aave V4";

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
  line: "A wallet's Aave V4 accounts on Arc's three spokes, each with what it supplies and borrows in dollars at the spoke's oracle, its health factor and its interest over the last 30 days.",
  heading: "Aave V4 accounts",
  none: "This address supplies and borrows nothing on Aave V4's spokes on Arc.",
  unanswered: "The read of this wallet's accounts did not answer. Try again in a minute.",
  row: (s: ArcWalletSpoke) => `${s.name} spoke`,
  rowSub: (s: ArcWalletSpoke) =>
    [
      s.supplied.length ? `supplies ${s.supplied.map((x) => x.symbol).join(", ")}` : null,
      s.borrowed.length ? `borrows ${s.borrowed.map((x) => x.symbol).join(", ")}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
  links: { markets: "Spokes", hubs: "Hubs" },
};

export const POSITION_PAGE = {
  title: (spoke: string) => `${spoke} spoke · Aave V4`,
  sub: "Core hub · Arc",
  unanswered: "The read of this account did not answer. Try again in a minute.",
  empty: (spoke: string) => `This address supplies and borrows nothing on the ${spoke} spoke.`,
};

export const CARD_WORDS = {
  heading: "Position summary",
  supplied: "Supplied",
  suppliedTip: "What the account has supplied to the spoke, in dollars at the spoke's oracle.",
  debt: "Debt",
  debtTip: "What the account owes the spoke, drawn and premium, with interest, in dollars at the spoke's oracle.",
  health: "Health factor",
  healthTip:
    "Collateral counted at each asset's collateral factor, divided by debt, both at the spoke's oracle. Below 1 the account can be liquidated.",
  noDebt: "no debt",
  borrowLimit: "Maximum borrowing power",
  borrowLimitTip:
    "Collateral counted at each asset's collateral factor: the debt at which the health factor reaches 1.",
  supplyRow: (sym: string) => `${sym} supplied`,
  debtRow: (sym: string) => `${sym} borrowed`,
  collateralFlag: "collateral",
  notCollateral: "not collateral",
  borrowRateTip: (premium: number) =>
    `The borrow APY is the hub's borrow rate compounded over a year. This account pays a premium of ${pctText(premium)} of its drawn debt on top, set by its collateral's risk.`,
  interestTip:
    "Interest over 30 days: what the hub's rates added to this balance since the UTC midnight 30 days back, from the balances at the two dates.",
  reserves: "Reserves",
  columns: {
    asset: "Asset",
    amount: "Amount",
    factor: "Collateral factor",
    rate: "Borrow APY",
    interest: "Interest, 30 days",
  },
  withheld: {
    opened: "opened inside the window",
    changed: "changed inside the window",
    unread: "not read",
  } as Record<Exclude<ArcInterest["state"], "ok">, string>,
  unpriced: "no dollar price",
  foot: "Dollar values use each spoke's oracle at the same block.",
};

/** Past the line (ui-jobs 908, after Aave V4's): anyone but the borrower
 *  repays toward the spoke's target (aave-v4 LiquidationLogic.sol), the bonus
 *  a ceiling at the position's config key, and the reserves' paused flags
 *  as the read carries them. */
const PAST_LINE = {
  next_not_borrower_to_target: "Anyone but the borrower can repay debt to bring the health factor to {target}.",
  next_not_borrower_to_target_unnamed:
    "Anyone but the borrower can repay debt to bring the health factor back to the spoke's target.",
  bonus_up_to: "The position gives up collateral worth the repayment plus up to {bonus}.",
  bonus_range:
    "The position gives up collateral worth the repayment plus a bonus of up to {bonus_min} to {bonus_max}, by asset.",
  pause_off: "None of this position's reserves is paused; Rails does not read whether the spoke is.",
  pause_on_one: "The {paused_syms} reserve is paused, which stops any liquidation that uses it.",
  pause_on_some: "The {paused_syms} reserves are paused, which stops any liquidation that uses them.",
  pause_unread: "Rails does not read whether this position's reserves or spoke are paused.",
} as const;
type PastLineId = keyof typeof PAST_LINE;
const PAST_LINE_IDS = Object.keys(PAST_LINE) as PastLineId[];
const fill = (id: string, vars: Record<string, string>) =>
  PAST_LINE[sayKey(id, PAST_LINE_IDS)].replace(/\{([a-z_]+)\}/g, (_, k: string) => vars[k] ?? "");
const joinSyms = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** The sentences past the line, in order: who repays, the bonus, the pause. */
export function pastLineWords(p: ArcPositionFigures): string[] {
  const held = p.reserves.filter((x) => (x.isCollateral && x.supplied > 0) || x.debt > 0);
  const coll = held.filter((x) => x.isCollateral && x.supplied > 0);
  const bonuses = coll.map((x) => x.maxLiquidationBonus);
  const paused = held.filter((x) => x.paused).map((x) => x.symbol);
  const terms0 = { who: "not_borrower", repay: "to_target", bonus: null } as const;
  const next = liquidationNext({
    ...terms0,
    pause: held.some((x) => !x.pausedRead)
      ? { state: "unread" }
      : paused.length > 0
        ? { state: "on", count: paused.length }
        : { state: "off" },
  });
  const out = [
    p.targetHealthFactor != null
      ? fill(next.key, { target: p.targetHealthFactor.toFixed(2) })
      : fill(`${next.key}_unnamed`, {}),
  ];
  if (coll.length > 0 && bonuses.every((b) => b != null && b > 0)) {
    const b = liquidationNext({
      ...terms0,
      bonus: { kind: "range", min: Math.min(...(bonuses as number[])), max: Math.max(...(bonuses as number[])) },
      pause: null,
    });
    out.push(fill(b.vars.bonus ? "bonus_up_to" : "bonus_range", b.vars));
  }
  if (next.pauseKey) out.push(fill(next.pauseKey, { paused_syms: joinSyms(paused) }));
  return out;
}

/** The (i) explanation's groups for one account. */
export function cardExplainer(p: ArcPositionFigures): { title: string; bullets: string[] }[] {
  const groups: { title: string; bullets: string[] }[] = [
    {
      title: "What this account holds",
      bullets: [
        p.supplied.length
          ? `It supplies ${p.supplied.map((x) => `${amount(x.supplied, x.symbol)}${x.isCollateral ? " as collateral" : ""}`).join(", ")} on the ${p.spoke} spoke.`
          : `It supplies nothing on the ${p.spoke} spoke.`,
        p.borrowed.length
          ? `It borrows ${p.borrowed.map((x) => amount(x.debt, x.symbol)).join(", ")} from the Core hub through the spoke.`
          : "It borrows nothing.",
      ],
    },
  ];
  if (p.healthFactor != null)
    groups.push({
      title: "How close it is to liquidation",
      bullets: [
        `Its health factor is ${hfText(p.healthFactor)}: collateral at its collateral factors is ${hfText(p.healthFactor)} times its debt.`,
        ...(pastLiquidationLine(p.healthFactor)
          ? pastLineWords(p)
          : ["If the health factor falls below 1, anyone can repay part of the debt and take collateral at a bonus."]),
      ],
    });
  groups.push({
    title: "Interest over 30 days",
    bullets: [
      "Each balance is held as shares of the hub, which grow as interest accrues. Where the shares are the same at both dates, the interest is the balance now less the balance 30 days back.",
      "Where the account supplied, withdrew, borrowed or repaid inside the 30 days, the figure is withheld.",
    ],
  });
  return groups;
}
