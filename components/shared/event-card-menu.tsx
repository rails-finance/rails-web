"use client";

// The event card's ⋮ (rails-ops TO-DO-ui-jobs 281, 308, 535), at the T1 row's
// right end (ui-jobs 295), the same on every family. On a timeline: View in
// timeline where the row's event lives on another position's page, View on
// chart where the page ties its timeline to a chart, Open event page, Copy
// transaction hash, and inside a group Group {n} events; a closed group's row
// holds View on chart and Show {n} grouped events. Hiding a type of event is
// the Type filter's alone (ui-jobs 1184). On the event page it stands at the
// card's top right: View in timeline (`timelineHref`), Copy transaction hash,
// then the page's rows (`pageRows`: copy link, the explorer, the Markdown and
// Copy for LLM; `components/shared/event-page-aside.tsx`, which reuses
// `useMenuCopied` and `eventMarkdownHref` from here). The explorer link is
// the event page's.

import { createContext, useContext, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Check, ChevronDown, ChevronUp, Copy } from "lucide-react";
import { LifetimeFlowsIcon } from "@/components/shared/lifetime-flows-icon";
import { ToolsMenu, ToolsMenuItem } from "@/components/shared/tools-menu";
import { EVENT_PAGE_WORDS as W } from "@/lib/shared/event-page-words";
import { timelineHrefOf } from "@/components/shared/event-number-pill";

/** The menu's words. */
const WORDS = {
  menu: "Event menu",
  heading: "Event",
  on_chart: "View on chart",
  on_chart_hint: (day: string) => `Moves the chart to ${day}`,
  view_page: "Open event page",
  view_page_hint: "Open this event's page",
};

/** The clipboard write for a text that arrives later (a fetch): a
 *  `ClipboardItem` holding the promise, created inside the click so Safari
 *  keeps the gesture; where the browser has no `ClipboardItem` or refuses it,
 *  the text is written once it lands. */
function writeLater(value: Promise<string>): Promise<void> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
    const blob = value.then((t) => new Blob([t], { type: "text/plain" }));
    return navigator.clipboard
      .write([new ClipboardItem({ "text/plain": blob })])
      .catch(() => value.then((t) => navigator.clipboard.writeText(t)));
  }
  return value.then((t) => navigator.clipboard.writeText(t));
}

/** A copy row's moment of confirmation, keyed by row. */
export function useMenuCopied(): [string | null, (key: string, value: string | Promise<string>) => void] {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (key: string, value: string | Promise<string>) => {
    (typeof value === "string" ? navigator.clipboard.writeText(value) : writeLater(value)).then(
      () => {
        setCopied(key);
        setTimeout(() => setCopied(null), 1500);
      },
      (err) => console.error("Failed to copy:", err),
    );
  };
  return [copied, copy];
}

/** The event's raw Markdown path: the event page's path with `.md`. */
export function eventMarkdownHref(shareHref: string): string {
  return `${shareHref.split("?")[0]}.md`;
}

/** An open group around a member row: its collapse, for the member's ⋮
 *  ("Group 48 events"). The same handler as the group's pill. */
export const GroupHideContext = createContext<{ title: string; subtitle: string; hide: () => void } | null>(null);

type EventCardMenuProps = {
  /** The event's day on the page's chart, and the move there. */
  chart?: { day: string; view: () => void };
  /** A closed group's row: its one item, "Show 48 grouped events", the only
   *  way to open the group (ui-jobs 250, third revision). */
  groupShow?: { title: string; subtitle: string; show: () => void };
  /** The event page's path (`useEventShareHref`); null outside a timeline,
   *  where the page row is left out. */
  shareHref: string | null;
  /** The event's transaction, for Copy transaction hash. */
  txHash?: string | null;
  /** The event page's View in timeline, its top row. */
  timelineHref?: string;
  /** The event page's rows, under Copy transaction hash. */
  pageRows?: (close: () => void) => ReactNode;
};

export function EventCardMenu(props: EventCardMenuProps) {
  return (
    <ToolsMenu variant="event" label={WORDS.menu} heading={WORDS.heading}>
      {(close, closeToTrigger) => <EventCardMenuRows {...props} close={close} closeToTrigger={closeToTrigger} />}
    </ToolsMenu>
  );
}

/** The ⋮'s rows, drawn while the menu is open; `close` shuts the menu and
 *  `closeToTrigger` shuts it with focus back on the ⋮. */
export function EventCardMenuRows({
  chart,
  shareHref,
  groupShow,
  txHash,
  timelineHref,
  pageRows,
  close,
  closeToTrigger,
}: EventCardMenuProps & { close: () => void; closeToTrigger: () => void }) {
  const pathname = usePathname();
  const group = useContext(GroupHideContext);
  const pagePath = shareHref?.split("?")[0] ?? null;
  const onEventPage = pagePath != null && pathname === pagePath;
  // A row whose event lives on another position's page (the Liquity V2
  // redeemer page's): View in timeline lands on it in that position's timeline.
  const elsewhere = pagePath != null && !onEventPage && pagePath.replace(/\/event\/[^/]+$/, "") !== pathname;
  const timeline = timelineHref ?? (elsewhere && shareHref ? timelineHrefOf(shareHref) : undefined);
  const [copied, copy] = useMenuCopied();
  const chartRow = chart && (
    <ToolsMenuItem
      item="view-chart"
      icon={<LifetimeFlowsIcon size={16} />}
      title={WORDS.on_chart}
      subtitle={WORDS.on_chart_hint(chart.day)}
      onClick={() => {
        close();
        chart.view();
      }}
    />
  );

  return groupShow ? (
    <>
      {chartRow}
      <ToolsMenuItem
        item="show-group"
        expanded={false}
        icon={<ChevronDown size={16} />}
        title={groupShow.title}
        subtitle={groupShow.subtitle}
        onClick={() => {
          close();
          groupShow.show();
        }}
      />
    </>
  ) : (
    <>
      {timeline && (
        <ToolsMenuItem
          item="view-timeline"
          icon={<ArrowUpRight size={16} />}
          title={W.in_timeline}
          subtitle={W.in_timeline_hint}
          href={timeline}
          internal
          onClick={close}
        />
      )}
      {chartRow}
      {shareHref && !onEventPage && (
        <ToolsMenuItem
          item="view-page"
          icon={<ArrowUpRight size={16} />}
          title={WORDS.view_page}
          subtitle={WORDS.view_page_hint}
          href={shareHref}
          internal
          onClick={close}
        />
      )}
      {txHash && (
        <ToolsMenuItem
          item="copy-hash"
          icon={copied === "hash" ? <Check size={16} /> : <Copy size={16} />}
          title={W.copy_hash}
          subtitle={copied === "hash" ? W.copied : W.copy_hash_hint}
          copied={copied === "hash"}
          onClick={() => copy("hash", txHash)}
        />
      )}
      {group && (
        <ToolsMenuItem
          item="hide-group"
          expanded
          icon={<ChevronUp size={16} />}
          title={group.title}
          subtitle={group.subtitle}
          onClick={() => {
            close();
            group.hide();
          }}
        />
      )}
      {pageRows?.(close)}
    </>
  );
}
