"use client";

// The PWN loan page's overview on the shared first view
// (components/shared/first-view/), built from the loan card's parts
// (pwn-position-card.tsx), so its figures come across with their receipts. The
// collateral leads beside what the loan costs. PWN has no price oracle, so no
// glance compares the two.

import type { ReactNode } from "react";
import { FirstViewWithReceipts } from "@/components/shared/first-view/card-extras";
import { NOT_READ, firstViewFromCard } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { PositionCardHead } from "@/components/shared/position-card";
import type { PositionPanelRow } from "@/components/shared/position-card-panel";
import { daysText } from "@/components/protocol/pwn/pwn-loan-clock";
import {
  AssetValue,
  CostFigure,
  CreditFigure,
  collateralNote,
  costRows,
  pwnCardSlots,
  type PwnPositionView,
} from "@/components/protocol/pwn/pwn-position-card";
import { formatDate } from "@/lib/date";
import { isAccruing, loanCost, loanDeadlineAt, pwnLoanState, type PwnLoanState } from "@/lib/pwn/economics";
import { positionCollateralProv, positionCreditProv } from "@/lib/pwn/event-provenance";
import { PWN_FIRST_VIEW as W } from "@/lib/pwn/first-view-words";
import { shortTokenId } from "@/lib/pwn/asset-catalog";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatCompact } from "@/lib/shared/format-compact";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { POSITION_NOUN, positionNounOne } from "@/lib/shared/protocols";
import type { PwnAsset } from "@/lib/sources/api/pwn-positions";

// check:prov reads this.
const PROV_EXEMPT = "drawn through FirstViewWithReceipts, which holds the receipts scope its figures draw in";

/** An asset in words: "FRENS #5984", "1.4K USDT". */
function said(a: PwnAsset | null): string {
  if (!a) return NOT_READ;
  if (a.category !== "ERC20" && a.tokenId != null) return `${a.symbol} #${shortTokenId(a.tokenId)}`;
  return a.decimalsUnread ? a.symbol : `${formatCompact(a.amount)} ${a.symbol}`;
}

/** An amount the headlines state with its receipt, said in the summary. */
const plain = (words: string): ReactNode => <span data-prov-exempt="">{words}</span>;

/** The collateral and what the loan costs, named for where the loan stands. */
function headsOf(v: PwnPositionView, state: PwnLoanState): PositionCardHead[] {
  const cost = loanCost(v);
  const coll = state === "repaid" ? "returned" : state === "defaulted" ? "claimed" : "held";
  const debt = state === "repaid" ? "repaid" : state === "running" && !isAccruing(v) ? "owed" : "atDeadline";
  const contents = collateralNote(v);
  return [
    {
      id: "collateral",
      label: W.collateral[coll],
      labelTip: W.collateralTip[coll],
      tier: "amount",
      value: v.collateral ? (
        <AssetValue asset={v.collateral} prov={positionCollateralProv(v.collateral.symbol, v.version)} />
      ) : null,
      ...(contents ? { below: contents } : {}),
    },
    {
      id: "debt",
      label: W.debt[debt],
      labelTip: W.debtTip[debt],
      tier: "amount",
      ...(cost && v.credit ? { value: <CostFigure v={v} cost={cost} /> } : { value: null, unavailable: NOT_READ }),
    },
  ];
}

function principalRow(v: PwnPositionView): PositionPanelRow[] {
  return v.credit
    ? [
        {
          id: "principal",
          label: W.principal,
          tip: W.principalTip,
          ...(v.credit.decimalsUnread
            ? { value: null, unavailable: NOT_READ }
            : {
                value: (
                  <CreditFigure
                    asset={v.credit}
                    value={v.credit.amount}
                    prov={positionCreditProv(v.credit.symbol, v.version)}
                  />
                ),
              }),
        },
      ]
    : [];
}

/** How long a repaid loan ran, against the time to its deadline. */
function ranRow(v: PwnPositionView, state: PwnLoanState, closedAt: number | null): PositionPanelRow[] {
  const due = loanDeadlineAt(v);
  const term = due != null && v.createdAt != null ? due - v.createdAt : null;
  return state === "repaid" && closedAt != null && term != null && v.createdAt != null
    ? [
        {
          id: "ran",
          label: W.ran,
          tip: W.ranTip,
          value: plain(`${daysText(closedAt - v.createdAt)} of ${daysText(term)} days`),
        },
      ]
    : [];
}

export function PwnFirstView({
  v,
  viewer,
  closedAt,
  collected,
  now,
  priceAssets,
  menu,
}: {
  v: PwnPositionView;
  /** The wallet the page is read from. */
  viewer: string;
  /** When the loan was repaid, or claimed by the lender; null while it is open. */
  closedAt: number | null;
  /** The lender has collected the repayment; null where the page cannot say. */
  collected: boolean | null;
  /** Unix seconds a fixture stands at; the clock otherwise. */
  now?: number;
  priceAssets: LatestPriceAsset[];
  /** The loan's ⋯ menu (`DetailMenu` with `pill`). */
  menu: ReactNode;
}) {
  const card = pwnCardSlots({ v, surface: "detail", viewer });
  if (card.surface !== "detail") return null;
  const state = pwnLoanState(v, now);
  const cost = loanCost(v);
  const due = loanDeadlineAt(v);
  const slots = firstViewFromCard(
    {
      ...card,
      heads: [...headsOf(v, state), ...card.heads.filter((h) => h.id === "due")],
      panel: [principalRow(v), [...(cost ? costRows(v, cost) : []), ...ranRow(v, state, closedAt)]],
    },
    {
      hook: "pwn-first-view",
      noun: POSITION_NOUN.pwn,
      heading: {
        protocol: { icon: "pwn", text: "PWN", label: "PWN", tip: W.protocolTip },
        market: null,
        id: { text: `#${v.loanId}`, label: `${positionNounOne("pwn")} ${v.loanId}`, tip: W.idTip },
        menu,
      },
      glance: null,
      ...(state === "running"
        ? {}
        : {
            outcome: {
              label: W.outcome,
              word: state === "repaid" ? W.status.repaid : W.status.defaulted,
              ...(state === "repaid" ? {} : { tip: W.defaultedTip }),
              date: state === "repaid" ? closedAt && formatDate(closedAt) : due && formatDate(due),
              tone: state === "repaid" ? ("muted" as const) : ("danger" as const),
            },
          }),
      headlines: ["collateral", "debt"],
      figures: ["principal", "interest", "rate", state === "repaid" ? "ran" : "due"],
      // The other party, and the loan read from its side.
      note: card.identity,
      foot: {
        readBlock: null,
        prices: { assets: priceAssets, reason: ORACLE_USD_REASON.pwn, subject: POSITION_NOUN.pwn },
      },
      map: null,
    },
  );
  const first = viewer === v.lender ? W.lent : viewer === v.borrower ? W.borrowed : W.neither;
  const then =
    state === "running"
      ? isAccruing(v)
        ? W.runningAccruing
        : W.runningFixed
      : state === "repaid"
        ? (viewer === v.borrower ? W.repaidBySelf : W.repaid) + (collected === false ? W.repaymentWaits : "")
        : W[state];
  const day = (at: number | null | undefined) => (at != null ? formatDate(at) : NOT_READ);
  const values: Record<string, ReactNode> = {
    principal: plain(said(v.credit)),
    collateral: plain(said(v.collateral)),
    opened: day(v.createdAt),
    due: day(due),
    closed: day(closedAt),
    cost: cost && v.credit ? plain(`${formatCompact(cost.total)} ${v.credit.symbol}`) : NOT_READ,
  };
  const words = first + then;
  return (
    <FirstViewWithReceipts
      slots={{
        ...slots,
        summary: fillNodes(
          words,
          Object.fromEntries(Object.entries(values).filter(([k]) => words.includes(`{${k}}`))),
          "the PWN overview's summary",
        ),
      }}
    />
  );
}
