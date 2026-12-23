// The words of Fluid's Base pages (rails-ops ui-jobs 574). The card's labels
// and tips are the Ethereum card's (components/protocol/fluid/fluid-position-card.tsx);
// the interest lines and the read-on-visit words are new.

import type { FluidBasePosition } from "@/lib/fluid-base/position";
import type { FluidBasePositionsRead } from "@/lib/fluid-base/types";
import { positionName } from "@/lib/shared/position-name";
import { liquidationNext, sayKey } from "@/lib/shared/liquidation-next";
import { numberText } from "@/lib/utils/format";

export const LABEL = "Fluid";

const num = (x: number) =>
  numberText(x, {
    maximumFractionDigits: x >= 1000 ? 0 : x >= 1 ? 4 : 8,
    maximumSignificantDigits: x < 1 ? 4 : undefined,
  });

export const FRONT_DOOR = {
  line: "A wallet's Fluid vault positions on Base, each with its collateral, debt, ratio to the vault's limits and interest over the last 30 days.",
  heading: "Fluid positions",
  none: "This address holds no Fluid vault position with collateral or debt in it.",
  truncated: "This wallet holds more than 200 positions; Rails read the newest 200.",
  /** The wallet page's line under its Fluid section, which can hold Ethereum's too. */
  truncatedOnWallet: "This wallet holds more than 200 Fluid positions on Base; Rails read the newest 200.",
  unanswered: "The read of this wallet's positions did not answer. Try again in a minute.",
  row: (p: FluidBasePositionsRead["positions"][number]) =>
    `#${p.id} · ${p.supplyLeg.kind === "shares" ? `${p.supplyLeg.token.symbol}·${p.supplyLeg.token1?.symbol} shares` : p.supplyLeg.token.symbol} / ${p.borrowLeg.kind === "shares" ? `${p.borrowLeg.token.symbol}·${p.borrowLeg.token1?.symbol} shares` : p.borrowLeg.token.symbol}`,
  rowSub: (p: FluidBasePositionsRead["positions"][number]) =>
    `Vault ${p.vaultId}${p.isLiquidated ? " · liquidated" : ""}`,
  empty: (n: number) => `${n.toLocaleString("en-US")} more ${n === 1 ? "position holds" : "positions hold"} nothing.`,
};

export const POSITION_PAGE = {
  /** The position's name (ui-jobs 703): "wstETH / USDC · Position #12". */
  title: (p: FluidBasePosition) =>
    positionName({ market: `${p.colUnit} / ${p.debtUnit}`, noun: "Position", id: p.id }).text,
  sub: (p: FluidBasePosition, vaultId: number) => `Vault ${vaultId} · Base`,
  unanswered: "The read of this position did not answer. Try again in a minute.",
};

export const CARD_WORDS = {
  heading: "Position summary",
  ratio: "Debt to collateral ratio",
  ratioTip:
    "Debt divided by collateral at the vault oracle's liquidate price, the figure Fluid's liquidation engine compares with the vault's risk lines.",
  borrowRate: "Borrow rate",
  borrowRateTip: "The vault's current borrow rate, annual. It floats with how heavily the vault is used.",
  room: "Room to borrow",
  roomTip:
    "How much more debt the position can take before it reaches the vault's collateral factor, where Fluid stops lending.",
  threshold: "Liquidation threshold",
  thresholdTip: "The ratio above which Fluid can liquidate the position.",
  interestCol: "Interest earned, 30 days",
  interestDebt: "Interest owed, 30 days",
  interestTip:
    "What the vault's rates added to this side over the last 30 days, from the vault's exchange prices at the two dates.",
  interestOpened: "Opened inside the 30 days, so Rails does not state its interest yet.",
  interestChanged: "Its collateral or debt changed inside the 30 days, so Rails does not state its interest yet.",
  /** The panel cell where no interest is stated; the (i) says why. */
  interestOpenedShort: "Opened inside the 30 days",
  interestChangedShort: "Changed inside the 30 days",
};

const pctOf = (f: number) => `${(f * 100).toFixed(1).replace(/\.0$/, "")}%`;

/** Read from Fluid's contracts: a vault's `liquidate` pays its debt back
 *  through the Liquidity contract's `operate`, which reverts while Liquidity is
 *  paused (`changeStatus`) or, for a vault of user class 0, while its paybacks
 *  are (`pauseUserBorrow`). A vault whose debt is pool shares pays back to the
 *  DEX, which pays into the same `operate`. Instadapp/fluid-contracts-public,
 *  liquidity, protocols/vault (vaultT1 to vaultT4) and protocols/dex. */
export const FLUID_PAUSE_WORDS =
  "Fluid can pause repayments, which stops liquidation, and Rails does not read whether it has.";

/** A position past its liquidation threshold: who can act and at what penalty.
 *  Fluid's vault `liquidate` is open to any address and takes only what brings
 *  the position back to its threshold, all of it above the max limit (`full`).
 *  Null at or under the threshold. */
export function fluidPastLine(p: {
  ratio: number | null;
  liquidationThreshold: number;
  liquidationMaxLimit: number;
  liquidationPenalty: number;
}): { penalty: string; threshold: string; max: string; full: boolean } | null {
  if (p.ratio == null || !(p.liquidationThreshold > 0) || !(p.ratio > p.liquidationThreshold)) return null;
  const next = liquidationNext({
    who: "anyone",
    repay: "to_threshold",
    bonus: { kind: "figure", value: p.liquidationPenalty },
    pause: { state: "unread" },
  });
  sayKey(next.key, ["next_anyone_to_threshold_figure"]);
  return {
    penalty: next.vars.bonus,
    threshold: pctOf(p.liquidationThreshold),
    max: pctOf(p.liquidationMaxLimit),
    full: p.liquidationMaxLimit > 0 && p.ratio > p.liquidationMaxLimit,
  };
}

/** It on Base's card, one bullet each; Ethereum's page draws its notice
 *  (components/protocol/fluid/fluid-position-notice.tsx). */
export function fluidPastLineWords(p: Parameters<typeof fluidPastLine>[0]): [string, string] | null {
  const past = fluidPastLine(p);
  return (
    past && [
      `Anyone can liquidate the position now at a ${past.penalty} penalty, back to the threshold or in full above ${past.max}.`,
      FLUID_PAUSE_WORDS,
    ]
  );
}

/** One amount in its unit. */
export const amount = (x: number, unit: string) => `${num(x)} ${unit}`;

/** The card's (i): what the position is, in plain words. */
export function cardExplainer(p: FluidBasePosition): { title: string; bullets: string[] }[] {
  const out: { title: string; bullets: string[] }[] = [
    {
      title: "The position",
      bullets: [
        `This position holds ${amount(p.supply, p.colUnit)} as collateral${p.hasDebt ? ` and owes ${amount(p.borrow, p.debtUnit)}` : " and owes nothing"}, in one Fluid vault.`,
        "A Fluid position is an NFT, so it can move between wallets; its owner can add or take out collateral and borrow or repay.",
      ],
    },
  ];
  if (p.hasDebt && p.ratio != null)
    out.push({
      title: "Its limits",
      bullets: [
        `Its debt is ${(p.ratio * 100).toFixed(1)}% of its collateral's value at the vault's oracle price. Fluid lends up to ${(p.collateralFactor * 100).toFixed(0)}% and can liquidate above ${(p.liquidationThreshold * 100).toFixed(0)}%.`,
        "The vault's oracle prices the collateral in the debt token, so the ratio moves with the price between the two tokens.",
        ...(fluidPastLineWords(p) ?? []),
      ],
    });
  out.push({
    title: "Interest",
    bullets: [
      p.interest.state === "ok"
        ? `Over the last 30 days the collateral earned ${amount(p.interest.supply, p.colUnit)} and the debt grew by ${amount(p.interest.borrow, p.debtUnit)}.`
        : p.interest.state === "opened"
          ? CARD_WORDS.interestOpened
          : CARD_WORDS.interestChanged,
    ],
  });
  return out;
}
