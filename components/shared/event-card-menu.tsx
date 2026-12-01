"use client";

// The event card's ⋮ (rails-ops TO-DO-ui-jobs 281, 308, 535), at the T1 row's
// right end (ui-jobs 295), the same on every family. On a timeline: View in
// timeline where the row's event lives on another position's page, Open event
// page, Copy transaction hash, inside a group Group {n} events, and Hide the
// row's type of event, the Type filter's untick; a closed group's
// row holds Show {n} grouped events. A row tied to a map (the Polaris pETH
// account's, ui-jobs 887) carries Show on the map after Open event page, and
// a row a page links elsewhere (the Polaris map page's one-transaction map,
// ui-jobs 940) carries that link after it. On
// the event page it stands at the card's top right: View in timeline
// (`timelineHref`), Copy transaction hash, then the page's rows (`pageRows`: copy link, the explorer, the Markdown and Copy
// for LLM; `components/shared/event-page-aside.tsx`, which reuses
// `useMenuCopied` and `eventMarkdownHref` from here). The explorer link is the
// row's hash under Display's Transaction hashes (ui-jobs 294).

import { createContext, useContext, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Check, ChevronDown, ChevronUp, Copy, EyeOff, Map as MapIcon } from "lucide-react";
import { ToolsMenu, ToolsMenuItem } from "@/components/shared/tools-menu";
import { EVENT_PAGE_WORDS as W } from "@/lib/shared/event-page-words";
import { timelineHrefOf } from "@/components/shared/event-number-pill";

/** The menu's words. */
const WORDS = {
  menu: "Event menu",
  heading: "Event",
  view_page: "Open event page",
  view_page_hint: "Open this event's page",
  hide_type_hint: "Tick it in the Type filter to bring them back",
  map: "Show on the map",
  map_hint: "Trace this event's arrows on the map",
  map_on_hint: "Shown on the map. Choose to clear it",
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

/** A timeline row's type, for its ⋮ ("Hide “Redeemed” events"): the same
 *  as unticking the type in the Type filter (the timeline
 *  provides it per row; a group's row takes its members' type). */
export const EventTypeHideContext = createContext<{ title: ReactNode; subtitle: string; hide: () => void } | null>(
  null,
);

/** A timeline row tied to a map (the Polaris pETH account page's, ui-jobs
 *  887): its ⋮'s "Show on the map", checked while the row is the map's
 *  selection. `kind` is the row's kind, said after the title to a screen
 *  reader; `toggle` selects the row, or clears the selection when it is the
 *  row. With no provider the row is left out. */
export const EventRowMapContext = createContext<{ kind: string; checked: boolean; toggle: () => void } | null>(null);

/** A timeline row's link to another page that shows its transaction (the
 *  Polaris pETH account's "Show on the Polaris map", ui-jobs 940): a link
 *  row after Show on the map. With no provider the row is left out. */
export const EventRowLinkContext = createContext<{
  item: string;
  title: string;
  subtitle: string;
  href: string;
} | null>(null);

/** The ⋮'s Show on the map row: a switch row (`menuitemcheckbox`) named
 *  "Show on the map: <kind>", the kind in sr-only text. `close` is
 *  the menu's close to its trigger, so a keyboard reader can reopen the menu
 *  and clear the map. */
export function EventRowMapItem({
  map,
  close,
}: {
  map: { kind: string; checked: boolean; toggle: () => void };
  close: () => void;
}) {
  return (
    <ToolsMenuItem
      item="show-on-map"
      checked={map.checked}
      icon={map.checked ? <Check size={16} /> : <MapIcon size={16} />}
      title={
        <>
          {WORDS.map}
          <span className="sr-only">: {map.kind}</span>
        </>
      }
      subtitle={map.checked ? WORDS.map_on_hint : WORDS.map_hint}
      onClick={() => {
        close();
        map.toggle();
      }}
    />
  );
}

/** The type row's words: the filter's own label for the type, and its mark
 *  where the filter draws one (Liquity V2's delegate-set "Interest rate"). */
export function hideTypeWords(label: string, suffix?: ReactNode): { title: ReactNode; subtitle: string } {
  return {
    title: (
      <>
        Hide “{label}
        {suffix && <span className="ml-1 inline-flex align-middle">{suffix}</span>}” events
      </>
    ),
    subtitle: WORDS.hide_type_hint,
  };
}

type EventCardMenuProps = {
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
  const hideType = useContext(EventTypeHideContext);
  const map = useContext(EventRowMapContext);
  const rowLink = useContext(EventRowLinkContext);
  const pagePath = shareHref?.split("?")[0] ?? null;
  const onEventPage = pagePath != null && pathname === pagePath;
  // A row whose event lives on another position's page (the Liquity V2
  // redeemer page's): View in timeline lands on it in that position's timeline.
  const elsewhere = pagePath != null && !onEventPage && pagePath.replace(/\/event\/[^/]+$/, "") !== pathname;
  const timeline = timelineHref ?? (elsewhere && shareHref ? timelineHrefOf(shareHref) : undefined);
  const [copied, copy] = useMenuCopied();
  const hideTypeRow = (close: () => void) =>
    hideType && (
      <ToolsMenuItem
        item="hide-type"
        icon={<EyeOff size={16} />}
        title={hideType.title}
        subtitle={hideType.subtitle}
        onClick={() => {
          close();
          hideType.hide();
        }}
      />
    );

  return groupShow ? (
    <>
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
      {hideTypeRow(close)}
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
      {map && <EventRowMapItem map={map} close={closeToTrigger} />}
      {rowLink && (
        <ToolsMenuItem
          item={rowLink.item}
          icon={<MapIcon size={16} />}
          title={rowLink.title}
          subtitle={rowLink.subtitle}
          href={rowLink.href}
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
      {hideTypeRow(close)}
      {pageRows?.(close)}
    </>
  );
}
