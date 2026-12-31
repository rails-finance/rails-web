"use client";

// The Redemptions tab's three figures (ui-jobs 1233): the debt in
// front of the Trove, and what the last 30 days' redemptions took and how
// high they reached.

import { reachProv } from "./redemption-reach-prov";
import { Figure } from "@/components/shared/first-view/first-view";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import type { TroveQueue } from "@/hooks/useDebtInFront";
import { troveDebtInFrontProv } from "@/lib/liquity/trove-queue-provenance";
import { troveWords } from "@/lib/liquity/event-templates";
import { REACH_WORDS, ratePct, reachAt, reachOver } from "@/lib/liquity-v2/redemption-reach";
import { formatCompact } from "@/lib/shared/format-compact";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import type { ProtocolActivity } from "@/lib/shared/flows-pace";
import { formatExact } from "@/lib/utils/format";
import { printCount } from "@/lib/shared/plural";

const WINDOW = 30;

export function RedemptionReachHead({
  activity,
  open,
  queue,
  collSymbol,
  ownRate,
}: {
  activity: ProtocolActivity;
  /** The Trove is open: the figures are today's, else its last day's. */
  open: boolean;
  /** Null where the Trove is not in the queue: closed, or its branch shut down. */
  queue: TroveQueue | null;
  collSymbol: string;
  ownRate: number | null;
}) {
  const registry = useReceiptRegistry();
  const reach = activity.reach;
  if (!reach) return null;
  const to = activity.to;
  const recent = activity.days.filter((d) => d.day > to - WINDOW && d.day <= to);
  const windowWord = `${shortDate((to - WINDOW + 1) * 86_400)} to ${shortDate(to * 86_400)}`;
  const redeemed = recent.reduce((t, d) => t + d.amount, 0);
  const calls = recent.reduce((t, d) => t + d.count, 0);
  const windowProv = {
    ...activity.prov({ day: to, amount: redeemed, count: calls }, windowWord),
    summary: `${activity.unit} redeemed on the ${collSymbol} branch. From ${windowWord} (UTC), across every Trove on the branch, the sum of the _actualBoldAmount in the TroveManager's Redemption logs, before the redemption fee. The count is the number of logs.`,
    formula: undefined,
    rule: "_actualBoldAmount in the 30 days' Redemption logs, added up, ÷ 10¹⁸.",
  };
  const high = reachOver(reach, to, WINDOW);
  const { debtInFront, queueDebtTotal } = queue ?? {};
  const last = activity.days.reduce((t, d) => (d.count > 0 && d.day > t ? d.day : t), -1);
  return (
    <ProvReceiptsScope registry={registry}>
      {/* The date over the pane is the selected event's. */}
      <p className="mb-1.5 text-sm font-semibold text-rb-500" data-reach-head-when="">
        {open ? "Today" : `When it closed, ${shortDate(to * 86_400)} ${shortDateYear(to * 86_400)}`}
      </p>
      <div
        className="grid grid-cols-3 gap-x-4 pb-4 pt-1 max-md:[&>div>div:first-child]:flex max-md:[&>div>div:first-child]:min-h-8 max-md:[&>div>div:first-child]:items-end"
        data-redemption-reach-head=""
      >
        <Figure
          figure={{
            label: troveWords("first_view_debt_in_front"),
            tip: REACH_WORDS.debtInFrontTip,
            value:
              debtInFront == null ? (
                "—"
              ) : (
                <Prov
                  info={troveDebtInFrontProv(collSymbol, queue?.trovesAhead ?? null)}
                  value={formatExact(debtInFront)}
                  symbol="BOLD"
                >
                  {debtInFront === 0 ? "0" : formatCompact(debtInFront)} BOLD
                </Prov>
              ),
            under:
              queue == null
                ? "not in the queue"
                : debtInFront == null
                  ? "not read"
                  : queueDebtTotal
                    ? `${Math.round((debtInFront / queueDebtTotal) * 100)}% of the branch's debt`
                    : undefined,
          }}
        />
        <Figure
          figure={{
            label: "Redeemed in 30 days",
            tip: REACH_WORDS.redeemedTip,
            value: (
              <Prov info={windowProv} value={String(redeemed)}>
                {redeemed >= 1e5 && redeemed < 999_500
                  ? `${Math.round(redeemed / 1e3)}K`
                  : redeemed === 0
                    ? "0"
                    : formatCompact(redeemed)}{" "}
                {activity.unit}
              </Prov>
            ),
            under:
              calls === 0 ? (
                `none since ${last >= 0 ? shortDate(last * 86_400) : "it opened"}`
              ) : (
                <Prov info={windowProv} value={printCount(calls)}>
                  {printCount(calls)} {calls === 1 ? activity.noun[0] : activity.noun[1]}
                </Prov>
              ),
          }}
        />
        <Figure
          figure={{
            label: "Highest rate in 30 days",
            tip: `Over the same 30 days. ${REACH_WORDS.reachedTip}`,
            value:
              high.rate == null ? (
                "—"
              ) : (
                <Prov
                  info={reachProv(collSymbol, windowWord, high.day == null ? undefined : reachAt(reach, high.day).top)}
                  value={String(high.rate)}
                >
                  {ratePct(high.rate)}
                </Prov>
              ),
            under:
              high.rate == null
                ? high.partial
                  ? "not read"
                  : high.zombies
                    ? REACH_WORDS.whyNone.zombies
                    : "no redemption in 30 days"
                : ownRate != null
                  ? `this Trove pays ${ratePct(ownRate)}`
                  : undefined,
          }}
        />
      </div>
    </ProvReceiptsScope>
  );
}
