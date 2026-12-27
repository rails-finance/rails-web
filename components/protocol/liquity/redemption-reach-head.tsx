"use client";

// The Redemptions tab's three figures (ui-jobs 1233, a trial): the debt in
// front of the Trove, and what the last seven days' redemptions took and how
// high they reached.

import { reachProv } from "./redemption-reach-prov";
import { Figure } from "@/components/shared/first-view/first-view";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import type { TroveQueue } from "@/hooks/useDebtInFront";
import { troveDebtInFrontProv } from "@/lib/liquity/trove-queue-provenance";
import { troveWords } from "@/lib/liquity/event-templates";
import { REACH_WORDS, ratePct, reachOver } from "@/lib/liquity-v2/redemption-reach";
import { formatCompact } from "@/lib/shared/format-compact";
import { shortDate } from "@/lib/shared/format-event";
import type { ProtocolActivity } from "@/lib/shared/flows-pace";
import { formatExact } from "@/lib/utils/format";

const WEEK = 7;

export function RedemptionReachHead({
  activity,
  queue,
  collSymbol,
  ownRate,
}: {
  activity: ProtocolActivity;
  /** Null where the Trove is not in the queue: closed, or its branch shut down. */
  queue: TroveQueue | null;
  collSymbol: string;
  ownRate: number | null;
}) {
  const registry = useReceiptRegistry();
  const reach = activity.reach;
  if (!reach) return null;
  const to = activity.to;
  const week = activity.days.filter((d) => d.day > to - WEEK && d.day <= to);
  const weekWord = `${shortDate((to - WEEK + 1) * 86_400)} to ${shortDate(to * 86_400)}`;
  const redeemed = week.reduce((t, d) => t + d.amount, 0);
  const calls = week.reduce((t, d) => t + d.count, 0);
  const weekProv = {
    ...activity.prov({ day: to, amount: redeemed, count: calls }, weekWord),
    summary: `${activity.unit} redeemed on the ${collSymbol} branch from ${weekWord} (UTC), across every Trove on the branch: the sum of the _actualBoldAmount in the TroveManager's Redemption logs, before the redemption fee.`,
    formula: "Σ _actualBoldAmount ÷ 10¹⁸ over the seven days' Redemption logs",
  };
  const high = reachOver(reach, to, WEEK);
  const { debtInFront, queueDebtTotal } = queue ?? {};
  const last = [...reach.days].filter(([, d]) => d.rate != null).sort((a, b) => b[0] - a[0])[0];
  return (
    <ProvReceiptsScope registry={registry}>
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
                <Prov info={troveDebtInFrontProv(collSymbol)} value={formatExact(debtInFront)} symbol="BOLD">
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
            label: "Redeemed in 7 days",
            tip: REACH_WORDS.redeemedTip,
            value: (
              <Prov info={weekProv} value={String(redeemed)}>
                {redeemed === 0 ? "0" : formatCompact(redeemed)} {activity.unit}
              </Prov>
            ),
            under:
              calls === 0
                ? `none since ${last ? shortDate(last[0] * 86_400) : "it opened"}`
                : `${calls} ${calls === 1 ? activity.noun[0] : activity.noun[1]}`,
          }}
        />
        <Figure
          figure={{
            label: "Highest rate reached",
            tip: `Over the same 7 days. ${REACH_WORDS.reachedTip}`,
            value:
              high.rate == null ? (
                "—"
              ) : (
                <Prov info={reachProv(collSymbol, weekWord)} value={String(high.rate)}>
                  {ratePct(high.rate)}
                </Prov>
              ),
            under:
              high.rate == null
                ? high.partial
                  ? "not read"
                  : high.zombies
                    ? REACH_WORDS.whyNone.zombies
                    : "no redemption in 7 days"
                : ownRate != null
                  ? `this Trove pays ${ratePct(ownRate)}`
                  : undefined,
          }}
        />
      </div>
    </ProvReceiptsScope>
  );
}
