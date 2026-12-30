"use client";

// What a cross-margin account's overview (Compound V2, Moonwell, Dolomite,
// Aave V4) tells from its last life (lib/shared/ctoken-life.ts,
// lib/dolomite/life.ts, lib/aave-v4/life.ts), on the pooled lending account's
// slots: the closed figures, the status, the summary and the note. One dust
// line runs through all four: a closed account whose last life never emptied
// by it tells its status and note from the index alone.

import type { ReactNode } from "react";
import {
  LAST_OPENING,
  endedOn,
  lastLifePeaks,
  lifePending,
  lifeUnread,
  roomForAllTime,
  wholeHistoryPeaks,
} from "@/components/shared/first-view/card-extras";
import { FirstViewSummary } from "@/components/shared/first-view/first-view";
import type { FirstViewFigure, FirstViewSlots } from "@/components/shared/first-view/slots";
import { Prov, type Provenance } from "@/components/shared/provenance";
import type { ReadWait } from "@/lib/shared/read-wait";
import { StandingWait } from "@/components/shared/lifetime-flows-panel";
import { formatDate } from "@/lib/date";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import type { CTokenLife, CTokenTotal, LifeProv } from "@/lib/shared/ctoken-life";
import { sumRows } from "@/lib/shared/sum-receipt";
import { leftOutWords } from "@/lib/shared/flows-sum";
import type { FlowsRead } from "@/lib/shared/flows-read";
import { formatCompactUsd } from "@/lib/shared/format-compact";
import { formatUsdValue } from "@/lib/utils/format";

/** The words a cToken-family overview's last life takes. */
export type CTokenLifeWords = Record<
  | "openForTip"
  | "unread"
  | "unpriced"
  | "paid"
  | "paidTip"
  | "earned"
  | "earnedTip"
  | "seized"
  | "seizedTip"
  | "suppliedTerm",
  string
> & { ended: { closedUnread?: string; liquidatedUnread?: string } };

/** The last life the status and the note are told by, and the status. */
export interface CTokenLifeRead {
  /** The life as the page has it: null until the flows are read. */
  life: CTokenLife | null;
  /** The life the status and note lean on: null on a closed account whose
   *  last life no event emptied, where the index's word stands. */
  told: CTokenLife | null;
  liquidated: boolean;
  /** The flows are still being read. */
  reading: boolean;
  /** The page is not shown until that read ends. */
  waited: boolean;
  /** The read ended without the history (failed, or withheld). */
  unread: boolean;
}

export function ctokenLifeRead(
  status: "open" | "closed" | "liquidated" | "unread",
  life: CTokenLife | null,
  read: FlowsRead,
  waited = true,
): CTokenLifeRead {
  const ended = status === "closed" || status === "liquidated";
  const told = ended && life?.to == null ? null : life;
  return {
    life,
    told,
    // The status is the last life's: a liquidation before it is the note's.
    liquidated: status === "liquidated" && (told == null || told.liquidations > 0),
    reading: read === "reading",
    waited,
    unread: life == null && (read === "failed" || read === "withheld"),
  };
}

/** The sides with an asset the oracle gives no price, an entered supply or a
 *  debt: the read's totals leave it out. */
export function ctokenUnpriced(
  markets: readonly {
    entered: boolean;
    supplyUnderlying: number | null;
    borrowUnderlying: number | null;
    priceUsd: number | null;
    priceUnread?: true;
  }[],
): { held: boolean; owed: boolean } {
  const unpriced = markets.filter((m) => m.priceUsd == null && !m.priceUnread);
  return {
    held: unpriced.some((m) => m.entered && (m.supplyUnderlying ?? 0) > 0),
    owed: unpriced.some((m) => (m.borrowUnderlying ?? 0) > 0),
  };
}

/** The day a closed account closed, and how long its last life had been open. */
export const ctokenClosedOn =
  (r: CTokenLifeRead, W: CTokenLifeWords) =>
  (day: ReactNode): ReactNode =>
    r.reading && !r.life ? day : endedOn(day, r.life, W.openForTip, r.life?.reopened && LAST_OPENING);

/** A closed account's figures from its last life: the
 *  interest it paid and earned, and what liquidations seized. A bar while
 *  the flows are read; "—" with why where the history is not read or an
 *  event behind a figure has no price. `prov`: the family's receipts. */
export function ctokenClosedFigures(
  r: CTokenLifeRead,
  borrowedEver: boolean,
  W: CTokenLifeWords,
  prov: LifeProv,
): FirstViewFigure[] {
  const { life } = r;
  const figure = (
    label: string,
    tip: string,
    usd: CTokenTotal,
    info: Provenance,
    key: "paid" | "earned" | "seized",
  ): FirstViewFigure => {
    const words = leftOutWords(life?.leftOut?.[key] ?? []);
    const left = words ? ` ${words}.` : "";
    if (usd === "unpriced") return { label, value: "—", tip: W.unpriced };
    const span = life?.spans?.[key];
    const receipt = span ? { ...info, inputs: sumRows(span) } : info;
    const value = (
      <Prov info={left ? { ...receipt, summary: `${info.summary}${left}` } : receipt} value={formatUsdValue(usd)}>
        {formatCompactUsd(usd)}
      </Prov>
    );
    if (!words) return { label, tip, value };
    return {
      label,
      tip: `${tip}${left}`,
      value: (
        <>
          {value}
          <span className="block text-xs font-normal text-rb-500">{words}</span>
        </>
      ),
      said: value,
    };
  };
  if (!life) {
    const cell = r.reading ? { value: null, pending: true } : { value: "—", tip: W.unread };
    return [...(borrowedEver ? [{ label: W.paid, ...cell }] : []), { label: W.earned, ...cell }];
  }
  return [
    ...(life.borrowed ? [figure(W.paid, W.paidTip, life.paid, prov.paid, "paid")] : []),
    figure(W.earned, W.earnedTip, life.earned, prov.earned, "earned"),
    ...(life.liquidations > 0 ? [figure(W.seized, W.seizedTip, life.seized, prov.seized, "seized")] : []),
  ];
}

/** The words of an account whose peaks are since it was last opened: the
 *  sentence before says how long that was (`ctokenClosedOn`). */
export function sinceOpened<W extends { ended: { closedUnread: string; liquidatedUnread: string } }>(W: W) {
  const { closedUnread, liquidatedUnread } = W.ended;
  const since = "In that time it supplied at most {supplied}";
  return {
    ...W,
    ended: {
      ...W.ended,
      closed: `${closedUnread} ${since} and owed at most {debt}.`,
      closedNoDebt: `${closedUnread} ${since}.`,
      liquidated: `${liquidatedUnread} ${since} and owed at most {debt}.`,
    },
  };
}

/** The overview's slots told by the last life: the open summary names the
 *  supplies; a closed account that emptied and filled again says its peaks
 *  are the whole history's (bars while that is not known yet, "—" where the
 *  read ended without the history); one the index
 *  calls liquidated whose last life had none reads closed; `note` under the
 *  summary. `name` labels the summary for `fillNodes`.
 *  `lastPeaks`: the peaks are the last life's, and `slots.summary` says so. */
export function ctokenOverviewSlots(
  slots: FirstViewSlots | null,
  r: CTokenLifeRead,
  status: "open" | "closed" | "liquidated" | "unread",
  W: CTokenLifeWords,
  note: string | null,
  name: string,
  lastPeaks = false,
): FirstViewSlots | null {
  if (!slots) return null;
  const { told, liquidated } = r;
  // A read of the life can change the note, on an open account too.
  const waits = r.reading && r.life == null;
  const notes: { note?: ReactNode } = note
    ? {
        note: (
          <p
            className={`text-sm ${waits && r.waited ? "text-rb-500" : "text-ink-body"}`}
            {...(waits && r.waited ? { "data-first-view-pending": "life" } : {})}
          >
            {note}
          </p>
        ),
      }
    : {};
  if (!slots.outcome) {
    // The card heads its supplies "Supplied"; the summary says what they are.
    const named = {
      ...slots,
      headlines: slots.headlines.map((h) => (h.hook === "collateral" ? { ...h, label: W.suppliedTerm } : h)),
    };
    return { ...slots, summary: <FirstViewSummary slots={named} />, ...notes };
  }
  const outcome =
    status === "liquidated" && !liquidated && told?.to != null
      ? { ...slots.outcome, word: "Closed", tone: "muted" as const, date: formatDate(told.to) }
      : slots.outcome;
  // The peaks are the whole history's (the index's), save with `lastPeaks`.
  const again = told?.reopened === true;
  const bare = liquidated ? W.ended.liquidatedUnread : W.ended.closedUnread;
  const closedOn = ctokenClosedOn(r, W);
  const ended: FirstViewSlots = {
    ...slots,
    outcome,
    ...(waits ? lifePending(slots, r.waited ? "life" : "") : {}),
    ...(r.unread && bare
      ? lifeUnread(slots, fillNodes(bare, { ended: closedOn(outcome.date ?? "—") }, name), W.unread)
      : {}),
    ...(again && lastPeaks ? { headlines: lastLifePeaks(slots.headlines) } : {}),
    ...(again && !lastPeaks && bare
      ? {
          headlines: wholeHistoryPeaks(slots.headlines),
          summary: fillNodes(bare, { ended: closedOn(outcome.date ?? "—") }, name),
        }
      : {}),
    ...notes,
  };
  return { ...ended, summaryRoom: true, headlines: roomForAllTime(slots.headlines, ended.headlines) };
}

/** A closed overview with the way to ask again for the life it was shown
 *  without; the slots as they are without one. */
export function withAgain(
  slots: FirstViewSlots | null,
  again: (() => void) | undefined,
  wait?: ReadWait,
): FirstViewSlots | null {
  if (!slots?.outcome || !again) return slots;
  return {
    ...slots,
    note: (
      <div className="space-y-3 text-sm">
        {slots.note}
        <StandingWait read="failed" ask={again} wait={wait} />
      </div>
    ),
  };
}
