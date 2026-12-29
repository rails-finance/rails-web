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
import { pwnLoanSlots, type PwnPositionView } from "@/components/protocol/pwn/pwn-position-card";
import { useMountedNow } from "@/hooks/useMountedNow";
import { formatDate } from "@/lib/date";
import { costGap, isAccruing, loanCost, loanDeadlineAt, pwnLoanState } from "@/lib/pwn/economics";
import { PWN_FIRST_VIEW as W } from "@/lib/pwn/first-view-words";
import { shortTokenId } from "@/lib/pwn/asset-catalog";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatCompact } from "@/lib/shared/format-compact";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { positionNounOne } from "@/lib/shared/protocols";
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
  const clock = useMountedNow();
  const state = pwnLoanState(v, now);
  const card = pwnLoanSlots({ v, state, viewer, closedAt, now: now ?? clock });
  const cost = loanCost(v);
  const due = loanDeadlineAt(v);
  const slots = firstViewFromCard(card, {
    hook: "pwn-first-view",
    noun: positionNounOne("pwn"),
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
    besides: { collateral: ["bundle"] },
    figures: ["principal", "interest", "rate", ...(state === "repaid" ? [] : ["due"]), "time", "extended-from"],
    // The other party, and the loan read from its side.
    note: card.identity,
    foot: {
      readBlock: null,
      prices: { assets: priceAssets, reason: ORACLE_USD_REASON.pwn, subject: positionNounOne("pwn") },
    },
    map: null,
  });
  const first = viewer === v.lender ? W.lent : viewer === v.borrower ? W.borrowed : W.neither;
  const gap = costGap(v);
  const self = viewer === v.borrower;
  const then =
    state === "running"
      ? gap
        ? (gap === "scale" ? W.runningUnscaled : W.runningUnread) + (due != null ? W.dueOn : "")
        : isAccruing(v)
          ? W.runningAccruing
          : W.runningFixed
      : state === "repaid"
        ? (gap
            ? (gap === "scale" ? W.repaidUnscaled : W.repaidUnread)(self, closedAt != null)
            : self
              ? W.repaidBySelf
              : W.repaid) + (collected === false ? W.repaymentWaits : "")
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
