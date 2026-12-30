"use client";

// The line under a Trove's interest rate where a delegate sets it: who, and
// the management fee they charge on the debt, which the rate's tip calls yearly. A press on the name gives the
// address; a fee the page has not read is "—", a press giving the reason.

import { V2_EVENT_NOTES } from "@/lib/liquity-v2/event-notes";
import { UserGlyph } from "@/components/shared/rate-pill";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { RevealTip } from "@/components/shared/reveal-tip";
import { INK } from "@/lib/shared/ui-grammar";
import { formatExact } from "@/lib/utils/format";
import type { DelegateFee } from "@/lib/liquity-fork/delegate-fee";

const FEE_UNREAD = "The events on this page do not state the delegate's management fee, so it is not shown.";

// Taller than its words, so a thumb can press it; the margin gives it back.
const PRESS = "focus-ring rounded-sm py-1.5 -my-1.5";

/** The fee as the batch's latest BatchUpdated log states it: an event the page
 *  holds, or the listing's index of that log. */
const feeProv = (fee: DelegateFee): Provenance => ({
  kind: "chain",
  words: V2_EVENT_NOTES.delegateFee,
  summary:
    "Management fee. The share of the debt the delegate charges each year, on top of the interest. It is the batch's fee, the same for every Trove in it.",
  ...(fee.at
    ? { via: "the batch's most recent BatchUpdated log: _annualManagementFee" }
    : {
        pclass: "indexed" as const,
        via: "Rails's index of the batch's most recent BatchUpdated log, as the Trove's listing gives it",
      }),
  ...(fee.at ? { source: { block: fee.at.block, txHash: fee.at.txHash } } : {}),
});

export function RateDelegate({
  name,
  address,
  fee,
}: {
  /** The delegate's name where it is known, else the address is shortened. */
  name: string | null;
  address: string | null;
  /** Null where the page has not read it; undefined says nothing of a fee (a
   *  shut-down branch charges none). */
  fee: DelegateFee | null | undefined;
}) {
  const shown = name ?? (address ? `${address.slice(0, 6)}…${address.slice(-4)}` : "Delegate");
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1" data-rate-delegate="">
      <span className="text-pink-500/90" aria-hidden="true">
        <UserGlyph />
      </span>
      {address ? (
        <RevealTip tip={`Delegate ${address}`} label={`${shown}, delegate ${address}`} focusable wrap className={PRESS}>
          <span className="[overflow-wrap:anywhere]">{shown}</span>
        </RevealTip>
      ) : (
        shown
      )}
      {fee !== undefined && (
        <span className="whitespace-nowrap">
          ·{" "}
          {fee ? (
            <span className={INK.body}>
              <Prov info={feeProv(fee)} value={formatExact(fee.pct)}>
                {formatExact(fee.pct)}%
              </Prov>
            </span>
          ) : (
            <RevealTip tip={FEE_UNREAD} label={`Management fee. ${FEE_UNREAD}`} focusable wrap className={PRESS}>
              —
            </RevealTip>
          )}{" "}
          {/* A phone's cell has room for the one word; the tip names the fee. */}
          <span className="max-sm:hidden">management </span>fee
        </span>
      )}
    </span>
  );
}
