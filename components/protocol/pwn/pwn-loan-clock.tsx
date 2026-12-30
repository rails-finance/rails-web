"use client";

// What the clock says about a PWN loan, where no event says it.
// ----------------------------------------------------------------------------
// A PWN loan defaults when its deadline passes unpaid, and nothing is written
// on chain at that moment: the next event is the lender's claim, which may
// never come. <PwnDeadlinePassedRow> marks the deadline from the terms and the
// clock, in the timeline's head slot: a note, never counted as an event, that
// says it has no event behind it.

import { useMountedNow } from "@/hooks/useMountedNow";
import { NoteRowShell } from "@/components/shared/note-row-shell";
import { SpineTipContext } from "@/components/shared/spine-column";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { formatNumber, numberText } from "@/lib/utils/format";
import { formatDate, formatDuration } from "@/lib/date";
import { bookDueProv, extendedDeadlineProv } from "@/lib/pwn/event-provenance";
import { FigureSlot } from "@/components/shared/skeleton-card";

/** "2024-01-01 16:58 UTC" — a moment to the minute. */
export const utcMinuteText = (unix: number): string =>
  `${new Date(unix * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** A span in days: whole where it is whole to a tenth ("45"), else to one
 *  decimal ("44.8"). */
export function daysText(seconds: number): string {
  const d = seconds / 86400;
  return Math.abs(d - Math.round(d)) < 0.05
    ? Math.round(d).toLocaleString("en-US")
    : numberText(d, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** "1,002 days ago". */
const daysAgoText = (from: number, now: number): string => {
  const d = Math.floor((now - from) / 86400);
  return d < 1 ? `${formatDuration(from, now)} ago` : `${d.toLocaleString("en-US")} ${d === 1 ? "day" : "days"} ago`;
};

/** What the loan owed when the deadline passed ("50.205 USDC"), with its
 *  receipt; else why it is not stated (`costGap`). */
type Owed = { amount: number; symbol: string; prov: Provenance } | "read" | "scale";

/** The end of the row's first sentence. */
export function OwedAtDeadline({ owed }: { owed: Owed }) {
  if (owed === "scale") return ". The amount it owed is not stated, because the token's decimals were not read.";
  if (owed === "read") return ". What it owed was not read.";
  return (
    <>
      , owing{" "}
      <Prov info={owed.prov}>
        {formatNumber(owed.amount)} {owed.symbol}
      </Prov>
      .
    </>
  );
}

export function PwnDeadlinePassedRow({
  deadline,
  extended,
  dueKind,
  createdAt,
  duration,
  loanId,
  version,
  owed,
  collateral,
  now: at,
}: {
  deadline: number;
  /** Unix seconds the page stands at, where that is not now (a fixture). */
  now?: number;
  /** The deadline is an extension's, not the terms'. */
  extended: boolean;
  dueKind: "expiration" | "duration" | null;
  /** What the terms' deadline is worked from (`DueOf`). */
  createdAt: number | null | undefined;
  duration: string | null;
  loanId: string;
  version: string | null;
  owed: Owed;
  /** What stays in escrow, with its receipt: a fungible amount, or a token
   *  named by its id ("PWN Bundle #29"); null when the terms name none. */
  collateral: { amount: number; symbol: string; prov: Provenance } | { name: string; prov: Provenance } | null;
}) {
  const clock = useMountedNow();
  const now = at ?? clock;
  const prov = extended ? extendedDeadlineProv({ loanId, version }) : bookDueProv(dueKind, { createdAt, duration });
  // The head slot hands this row the live tip's pulsing dot; a defaulted loan
  // is not live, so the row declines it.
  return (
    <SpineTipContext.Provider value={null}>
      <NoteRowShell
        icon="live-window"
        label={`Deadline passed unpaid on ${formatDate(deadline)}: the lender can claim the collateral. Read from the clock; no event marks it.`}
        marker={{ attr: "data-pwn-deadline-row", value: String(deadline) }}
        header={
          <span className="min-w-0">
            <span className="block text-sm text-foreground">Deadline passed unpaid</span>
            <span className="mt-1 block text-xs text-rb-500">
              <span title={utcMinuteText(deadline)}>
                <Prov info={prov}>{formatDate(deadline)}</Prov>
              </span>{" "}
              · {now == null ? <FigureSlot ch={14} /> : daysAgoText(deadline, now)} · no event marks it
            </span>
          </span>
        }
      >
        <div className="px-5 pb-3 pt-1 text-xs space-y-2 text-rb-500">
          <p className="leading-relaxed">
            The {extended ? "extended deadline" : "terms set the deadline"} at{" "}
            <span className="text-foreground">{utcMinuteText(deadline)}</span>. No repayment came before it, and the
            loan contract refuses one after it, so the loan defaulted at that minute
            <OwedAtDeadline owed={owed} />
          </p>
          <p className="leading-relaxed">
            Nothing is written on chain when a deadline passes: this row is read from the terms and the clock, and no
            transaction stands behind it.{" "}
            {collateral == null ? (
              "The collateral"
            ) : (
              <Prov info={collateral.prov}>
                {"name" in collateral ? collateral.name : `${formatNumber(collateral.amount)} ${collateral.symbol}`}
              </Prov>
            )}{" "}
            stays in escrow until the lender claims it; the claim is the loan&rsquo;s next event.
          </p>
        </div>
      </NoteRowShell>
    </SpineTipContext.Provider>
  );
}
