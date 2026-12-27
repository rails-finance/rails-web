// The kinds of position the wallet page lists in the protocol's own table
// (components/shared/positions-table.tsx): the listing's parts over a wallet
// row, with what the wallet read adds. That is the collateral's dollars, a
// branch shut down, a position at risk and one the wallet passed on. A kind
// with no entry here draws its cards.

import { heldText, type PositionsTableParts, type PositionsTableStatus } from "@/components/shared/positions-table";
import { LIQUITY_V2_POSITIONS_TABLE } from "@/components/protocol/liquity/positions-table";
import { atRisk, stateOf } from "@/components/wallet/wallet-position-card";
import { depositNowFromChain } from "@/lib/liquity-v2/sp-math";
import type { LiquityV2DepositRow } from "@/lib/sources/api/liquity-v2-sp";
import { fmtMaxLtv, LTV_LABEL } from "@/lib/liquity/ltv";
import { formatDate } from "@/lib/date";
import { isOff } from "@/lib/shared/feature-off";
import { NO_LATER_EVENT, NO_REDEMPTIONS, POSITION_STATUS, transactionCount } from "@/lib/shared/positions-table-words";
import { scaled } from "@/lib/wallet/summary-row";
import type { WalletCard, WalletPosition } from "@/lib/wallet/types";

export interface WalletTable {
  kind: WalletCard["kind"];
  heading: string;
  /** The rows stand in the risk sort. */
  ranked: boolean;
  parts: PositionsTableParts<WalletPosition>;
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The row's status on the wallet page: what the wallet read knows of the
 *  position over what its row says. */
function walletStatus(p: WalletPosition, row: PositionsTableStatus): PositionsTableStatus {
  if (p.status === "moved") {
    const { movedTo, closedAt } = p.history ?? {};
    return {
      word: "Passed on",
      tone: "muted",
      ended: true,
      tip: movedTo && closedAt ? `Sent to ${short(movedTo)} on ${formatDate(closedAt)}.` : undefined,
    };
  }
  if (p.notRead) return POSITION_STATUS.unread;
  const shut = stateOf(p) != null;
  if (atRisk(p)) return { word: shut ? "Shut down, at risk" : "At risk", tone: "danger", ended: false };
  if (shut) return { word: "Shut down", tone: "caution", ended: false };
  return row;
}

/** A listing's parts over the wallet's rows. What a passed-on position holds,
 *  and how often it was used, are its later holder's too, so they stay out. */
function overWallet<T>(
  parts: PositionsTableParts<T>,
  rowOf: (p: WalletPosition) => T,
  tags: (p: WalletPosition) => string[],
): PositionsTableParts<WalletPosition> {
  const moved = (p: WalletPosition) => p.status === "moved";
  const over =
    <R>(f: (row: T) => R) =>
    (p: WalletPosition) =>
      f(rowOf(p));
  const worded = <R>(v: R | ((row: T) => R)) => (typeof v === "function" ? over(v as (row: T) => R) : v);
  const side = (s: PositionsTableParts<T>["sides"][number]): PositionsTableParts<WalletPosition>["sides"][number] => ({
    ...s,
    held: over(s.held),
    value: isOff(s.value)
      ? s.value
      : { of: over(s.value.of), title: worded(s.value.title), missing: worded(s.value.missing) },
    peak: isOff(s.peak) ? s.peak : { ...s.peak, held: (p) => (moved(p) || isOff(s.peak) ? [] : s.peak.held(rowOf(p))) },
  });
  const { measure, transactions, redemptions, pastLiquidations, lastActivity, changedSince } = parts;
  return {
    caption: parts.caption,
    owner: over(parts.owner),
    tags,
    sides: [side(parts.sides[0]), side(parts.sides[1])],
    alone: parts.alone && over(parts.alone),
    measure: isOff(measure) ? measure : { ...measure, of: (p) => (moved(p) ? null : measure.of(rowOf(p))) },
    transactions: isOff(transactions)
      ? transactions
      : { ...transactions, of: (p) => (moved(p) ? null : transactions.of(rowOf(p))) },
    redemptions: isOff(redemptions) ? redemptions : (p) => (moved(p) ? null : redemptions(rowOf(p))),
    status: (p) => walletStatus(p, parts.status(rowOf(p))),
    pastLiquidations: isOff(pastLiquidations) ? pastLiquidations : over(pastLiquidations),
    lastActivity: isOff(lastActivity)
      ? lastActivity
      : (p) => (moved(p) ? (p.history?.closedAt ?? null) : lastActivity(rowOf(p))),
    changedSince: isOff(changedSince) ? changedSince : { ...changedSince, block: over(changedSince.block) },
  };
}

const cardOf =
  <K extends WalletCard["kind"]>(kind: K) =>
  (p: WalletPosition) => {
    if (p.card.kind !== kind) throw new Error(`a ${p.card.kind} row in the ${kind} table`);
    return p.card as Extract<WalletCard, { kind: K }>;
  };

const troveOf = cardOf("liquity-v2");
const troves = overWallet(
  LIQUITY_V2_POSITIONS_TABLE,
  (p) => troveOf(p).row,
  (p) => {
    const tags = LIQUITY_V2_POSITIONS_TABLE.tags;
    // The status says a Trove was passed on.
    return isOff(tags) ? [] : tags(troveOf(p).row).filter((t) => typeof t === "string");
  },
);
const [troveCollateral, troveDebt] = troves.sides;

const depositOf = cardOf("liquity-v2-deposit");
const deposit = (p: WalletPosition) => depositOf(p).row as LiquityV2DepositRow<string>;
const bold = (raw: string | bigint, note?: string) => ({
  symbol: "BOLD",
  address: null,
  amount: scaled(String(raw), 18),
  note,
});
const collateral = (p: WalletPosition, raw: string | bigint) => ({
  symbol: deposit(p).collateral_type,
  address: null,
  amount: scaled(String(raw), 18),
});
const headOf = (p: WalletPosition) => {
  const { head } = depositOf(p);
  return head ? { ...depositNowFromChain(head), block: head.blockNumber } : null;
};
const some = <A extends { amount: number }>(a: A): A[] => (a.amount > 0 ? [a] : []);
const partUsd = (p: WalletPosition, own: boolean) => p.usdParts?.find((x) => (x.label === "deposit") === own)?.usd;

export const WALLET_TABLES: readonly WalletTable[] = [
  {
    kind: "liquity-v2",
    heading: "Troves",
    ranked: true,
    parts: {
      ...troves,
      sides: [
        {
          ...troveCollateral,
          value: {
            of: (p) => (stateOf(p)?.record?.withdrawal ? null : p.collateralUsd),
            title: "At the branch's price in Liquity V2's price feed, read for this page.",
            missing: "The branch's pool holds 0 since its shutdown.",
          },
        },
        troveDebt,
      ],
      risk: {
        label: LTV_LABEL,
        // Each branch has its limit, so the sort is by how near a Trove is to its
        // branch's and two branches' ratios may stand out of order.
        of: (p) => {
          const max = fmtMaxLtv(troveOf(p).row.collateralType);
          return p.riskFigure
            ? { text: p.riskFigure.value, title: max ? `Can be liquidated above ${max}.` : undefined }
            : null;
        },
      },
      // Interest stops when a branch is shut down.
      measure: isOff(troves.measure)
        ? troves.measure
        : { ...troves.measure, of: ((of) => (p) => (stateOf(p) ? null : of(p)))(troves.measure.of) },
    },
  },
  {
    kind: "liquity-v2-deposit",
    heading: "Stability Pool deposits",
    ranked: false,
    parts: {
      caption: "Liquity V2 Stability Pool deposits",
      owner: (p) => deposit(p).depositor,
      tags: (p) => [deposit(p).collateral_type],
      sides: [
        {
          label: "Deposit",
          word: "deposited",
          empty: "No deposit",
          held: (p) => {
            const now = headOf(p);
            return some(
              now
                ? bold(now.now, `At block ${now.block.toLocaleString("en-US")}.`)
                : bold(deposit(p).deposit_raw, "As of its last deposit, withdrawal or claim."),
            );
          },
          value: {
            of: (p) => partUsd(p, true),
            title: "At $1 each, the face Liquity V2 redeems BOLD at.",
            missing: "The deposit did not load.",
          },
          peak: {
            label: "Deposited",
            title: "Everything put into this deposit while it was open.",
            held: (p) => some(bold(deposit(p).deposited_raw)),
          },
        },
        {
          label: "Pending collateral",
          word: "pending",
          empty: "None pending",
          held: (p) => {
            const now = headOf(p);
            return now ? some(collateral(p, now.pendingColl)) : [{ ...collateral(p, "0"), amount: null }];
          },
          value: {
            of: (p) => partUsd(p, false),
            title: "At the branch's price in Liquity V2's price feed, read for this page.",
            missing: "No price was read for this branch.",
          },
          peak: {
            label: "Collateral paid in",
            title: "Collateral from liquidations this deposit was paid while it was open.",
            held: (p) => some(collateral(p, deposit(p).coll_gain_raw)),
          },
        },
      ],
      measure: {
        label: "BOLD yield",
        of: (p) => {
          const [paid] = some(bold(deposit(p).yield_gain_raw));
          return paid
            ? { text: heldText(paid), title: "Yield paid at this deposit's deposits, withdrawals and claims." }
            : null;
        },
      },
      transactions: transactionCount((p) => Number(deposit(p).tx_count)),
      redemptions: NO_REDEMPTIONS,
      status: (p) => walletStatus(p, POSITION_STATUS[deposit(p).status]),
      pastLiquidations: { none: "A deposit absorbs liquidations and is never liquidated.", standard: "S23" },
      lastActivity: (p) => Number(deposit(p).last_timestamp),
      changedSince: NO_LATER_EVENT,
    },
  },
];
