"use client";

// The event's number, every family's (rails-ops TO-DO-ui-jobs 291, 250). A
// header places `EventNumberPill` at the end of its right slot. In a timeline
// card the number stands in the row's stamp column, at its right end
// (`PlainNumber`, no link), and the header draws none; Display's choice puts
// the transaction hash (`TxHashCell`) or the date there instead. On the
// event page the slot draws the pill, a link to the card in the timeline
// (`?at=`). `data-event-number` carries the number (a range's first) for the
// verifiers.

import { ListLink } from "@/components/shared/list-link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { useEventShareHref } from "@/components/shared/event-share-context";
import { shortAddr } from "@/lib/shared/format-event";
import { EVENT_PAGE_WORDS as W } from "@/lib/shared/event-page-words";
import { Icon } from "@/components/icons/icon";

/** What `EventCard` hands its header (rails-ops TO-DO-ui-jobs 295): the
 *  chevron, which a header places after its action word with
 *  `<EventHeadChevron />`. Null outside a card, and on the event page. */
export const EventHeadContext = createContext<{
  chevron: ReactNode;
  /** Set where the card draws the number in a column of its row, left of the
   *  spine (ui-jobs 250, the timeline's desktop row): the header's pill hands
   *  its number there and draws none in the header. */
  numberColumn?: (n: { number: number; last?: number } | null) => void;
  /** Set where the row states its moment (a timeline row): the header
   *  draws no time. */
  columns?: boolean;
} | null>(null);

/** True inside a header whose row states its moment: the header's time
 *  slot stays empty (`EventTime`, a group's range). */
export function useRowColumns(): boolean {
  return !!useContext(EventHeadContext)?.columns;
}

/** The card's chevron, after the header's action word; `className` sets
 *  its wrapper's spacing. Nothing where the card draws no chevron. */
export function EventHeadChevron({ className }: { className?: string }) {
  const chevron = useEventHeadChevron();
  if (!chevron) return null;
  return <span className={`inline-flex items-center ${className ?? ""}`}>{chevron}</span>;
}

/** The card's chevron node, or null where the card draws none. */
export function useEventHeadChevron(): ReactNode {
  return useContext(EventHeadContext)?.chevron ?? null;
}

/** The pill's shape, shared with the boundary card's row-range pill. */
export const EVENT_NUMBER_PILL = "inline-flex items-center rounded-full bg-sunken px-1.5 py-0.5 text-[9px] text-rb-500";

const LINKED =
  "cursor-pointer transition-colors underline-offset-2 hover:bg-selected hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rb-400";

/** An event page's path (`<position>/event/<id>[?subject]`) as the timeline's
 *  `?at=` landing on that event, keeping the subject query. */
export function timelineHrefOf(shareHref: string): string {
  const [path, query] = shareHref.split("?");
  const m = path.match(/^(.*)\/event\/([^/]+)$/);
  if (!m) return shareHref;
  return `${m[1]}?at=${m[2]}${query ? `&${query}` : ""}`;
}

function decoded(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export function EventNumberPill(props: { number: number; last?: number }) {
  const head = useContext(EventHeadContext);
  const toColumn = head?.numberColumn;
  const { number, last } = props;
  useLayoutEffect(() => {
    if (!toColumn) return;
    toColumn({ number, last });
    return () => toColumn(null);
  }, [toColumn, number, last]);
  // In a timeline card the number stands in the row's column, at both
  // widths; the header draws it only outside one (the event page).
  return toColumn ? null : <NumberPill {...props} />;
}

/** The row's transaction hash, abbreviated ("0x53e0…fac5"): a press copies
 *  the whole hash, ready for any explorer, the mark turns to a tick and
 *  "Copied" is announced. It
 *  carries no receipt: the spine carries none but the rate pill
 *  (rails-ops standards/detail-page-anatomy.md). */
export function TxHashCell({ txHash }: { txHash: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          navigator.clipboard.writeText(txHash).then(
            () => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            },
            (err) => console.error("Failed to copy:", err),
          );
        }}
        onKeyDown={(e) => e.stopPropagation()}
        aria-label={`${W.copy_hash} ${txHash}`}
        title={copied ? W.copied : W.copy_hash}
        className="focus-ring pointer-events-auto relative inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-sm font-mono text-row text-rb-500 transition-colors after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] hover:text-foreground"
        data-event-tx-hash={txHash}
        data-prov-exempt=""
      >
        {shortAddr(txHash)}
        <Icon name={copied ? "check" : "copy"} size={12} />
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? W.copied : ""}
      </span>
    </>
  );
}

/** The row's number: muted, no fill, no link (ui-jobs 250 point 3,
 *  revised); the event page is "Open event page" in the row's ⋮ menu. */
export function PlainNumber({ number, last }: { number: number; last?: number }) {
  const range = last != null && last !== number;
  return (
    <span
      className="num-pill"
      aria-label={range ? `Events ${number} to ${last}` : `Event ${number}`}
      data-event-number={number}
      data-prov-exempt=""
    >
      {range ? `${number}–${last}` : String(number)}
    </span>
  );
}

export function NumberPill({
  number,
  last,
  className,
}: {
  number: number;
  /** A row drawing several events ends its range here: "7–8". */
  last?: number;
  className?: string;
}) {
  const shareHref = useEventShareHref();
  const pathname = usePathname();
  const range = last != null && last !== number;
  const text = range ? `${number}–${last}` : String(number);
  const which = range ? `events ${number} to ${last}` : `event ${number}`;

  if (!shareHref) {
    return (
      <span
        className={`${EVENT_NUMBER_PILL}${className ? ` ${className}` : ""}`}
        aria-label={range ? `Events ${number} to ${last}` : `Event ${number}`}
        data-event-number={number}
        data-prov-exempt=""
      >
        {text}
      </span>
    );
  }
  const onPage = pathname != null && decoded(pathname) === decoded(shareHref.split("?")[0]);
  const action = onPage ? "View in timeline" : "View event page";
  return (
    <ListLink
      href={onPage ? timelineHrefOf(shareHref) : shareHref}
      className={`${EVENT_NUMBER_PILL} ${LINKED}${className ? ` ${className}` : ""}`}
      aria-label={`${action}, ${which}`}
      title={action}
      data-event-number={number}
      data-event-number-link={onPage ? "timeline" : "page"}
      data-prov-exempt=""
      // The header toggles the card on click and on Enter; the pill's click
      // and key go to the link.
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {text}
    </ListLink>
  );
}
