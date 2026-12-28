// The sentences of a "Claimed collateral" row, each figure with its receipt.
// Its card draws them (coll-surplus-claim-card.tsx) and the Liquity V2 Trove's
// copy words them (lib/liquity/trove-export-events.ts).

import type { ReactNode } from "react";
import { Prov } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import { H } from "@/lib/shared/explainer-prose";
import { formatNum } from "@/lib/shared/format-event";
import { claimOthers } from "@/lib/shared/liquity-coll-surplus-claim";
import { claimAmountProv, claimOthersProv, claimPaidProv } from "@/lib/shared/liquity-coll-surplus-provenance";
import type { BaseActivityEvent, CollSurplusClaimContext } from "@/lib/shared/types/event-shape";
import { exactAbs, formatUnitsExact, numberText } from "@/lib/utils/format";

export type CollSurplusClaimEvent = BaseActivityEvent & {
  context: { protocol: "liquity-coll-surplus-claim"; data: CollSurplusClaimContext };
};

/** Four decimals, as the liquidation header's "claimable" pill states it;
 *  below 0.01 (a BTC branch's surplus), five significant digits. */
export const fig = (n: number) =>
  Math.abs(n) > 0 && Math.abs(n) < 0.01 ? numberText(n, { maximumSignificantDigits: 5 }) : formatNum(n, 4);

/** A raw integer in the token's units as the receipt keys it: every digit, grouped. */
export const exactOf = (raw: string, decimals: number): string => exactAbs(formatUnitsExact(raw, decimals));

/** The claim's sentences, the teaser first. */
export function claimSentences(event: CollSurplusClaimEvent): ReactNode[] {
  const d = event.context.data;
  const at = { txHash: event.txHash, blockNumber: event.blockNumber };
  const amountProv = claimAmountProv(d, at);
  const others = claimOthers(d);
  const v1 = d.family === "liquity-v1";
  const pool = v1 ? `${d.protocolName}'s surplus pool` : `the ${d.symbol} branch's CollSurplusPool`;
  const credit = d.creditKind === "redemption" ? "fully redeemed" : "liquidated";

  const amountEcho = (
    <H>
      <Prov info={amountProv} value={exactOf(d.amountRaw, d.decimals)} echo>
        {fig(d.amount)}
      </Prov>{" "}
      {d.symbol}
    </H>
  );
  // Brief bullets, figure first (explanation-copy-charter §4).
  const lead = (
    <>
      {amountEcho} claimed by the owner from {pool}
    </>
  );
  const rest: ReactNode[] = [
    <>
      Left over when this Trove was {credit}
      {d.creditAt != null ? ` on ${formatDate(d.creditAt)}` : ""}
    </>,
    others && d.paid != null ? (
      <>
        <H>
          <Prov
            info={claimPaidProv(d, at)}
            value={d.paidRaw != null ? exactOf(d.paidRaw, d.decimals) : fig(d.paid)}
            echo
          >
            {fig(d.paid)}
          </Prov>{" "}
          {d.symbol}
        </H>{" "}
        paid in all, the owner&apos;s whole balance in the pool
      </>
    ) : d.paid != null ? (
      <>This Trove&apos;s surplus was the owner&apos;s whole balance in the pool</>
    ) : null,
    others ? (
      <>
        <H>
          <Prov info={claimOthersProv(d, others.value)} value={exactOf(others.raw, d.decimals)} echo>
            {fig(others.value)}
          </Prov>{" "}
          {d.symbol}
        </H>{" "}
        of it left over from the owner&apos;s other Troves
      </>
    ) : null,
  ].filter((n) => n != null);
  return [lead, ...rest];
}
