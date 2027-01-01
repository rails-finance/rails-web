"use client";

import {
  Fragment,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { GroupHideContext } from "@/components/shared/event-card-menu";
import { useRowColumns } from "@/components/shared/event-number-pill";
import { useEventPane } from "@/components/shared/event-pane";
import { GROUP_LIST_EVENT, registerGroupList } from "@/components/shared/group-list";
import { SpineEndDisc, useEndDiscOf } from "@/components/shared/spine-end-disc";
import { NearRows, type NearRow, type NearRowsHandle } from "@/components/shared/near-rows";
import { useTimelineDisplay } from "@/components/shared/timeline-display-context";
import { TIMELINE_PAGE_ROWS } from "@/lib/shared/timeline-opening-balance";

// A group on the timeline (rails-ops decision 0039; standards/
// detail-page-anatomy.md, "A group is a row"): a closed group is a row on the
// spine, its legs summed as nodes, and under its node the group's pill, "48 ⌄",
// the count and the visible way to open it; its ⋮ offers the same ("Show 48
// grouped events"). Open (the decision's amendment of 22 Dec 2026), the
// group's row stays as the head and the pill keeps its seat under it, "48 ⌃",
// so one press opens and the next closes without the pointer moving; the
// members draw under it, a second pill at their foot, and each member's ⋮
// offers "Group 48 events"; each closes it. The tone sits on the nodes, the T1 word
// and the dotted segment; the pill has none.

/** Members an open group draws at first, and adds each time the end of what
 *  it drew nears the viewport: a page of rows (rails-ops decision 0039, rule
 *  5: a large group opens as all its rows, windowed). */
export const GROUP_MEMBER_BATCH = TIMELINE_PAGE_ROWS;

/** The event a landing is bringing into view: an open group holding it draws
 *  its members down to it. Provided by the timeline; the id is the member
 *  row's React key (`renderEventRow` keys each row by its event's id). */
export const MemberRevealContext = createContext<string | null>(null);

const never = () => () => {};

/** An open group's members as one list: arrays and unkeyed fragments
 *  flattened, each member keeping its key. */
export function flatMembers(node: ReactNode, out: ReactNode[] = []): ReactNode[] {
  if (Array.isArray(node)) for (const n of node) flatMembers(n, out);
  else if (isValidElement<{ children?: ReactNode }>(node) && node.type === Fragment && node.key == null)
    flatMembers(node.props.children, out);
  else if (node != null && node !== false && node !== true) out.push(node);
  return out;
}

/** How many of `total` members an open group draws: `shown`, raised to the
 *  batch holding the member at `revealAt`. */
export function membersDrawn(total: number, shown: number, revealAt: number): number {
  const reveal = revealAt >= 0 ? Math.ceil((revealAt + 1) / GROUP_MEMBER_BATCH) * GROUP_MEMBER_BATCH : 0;
  return Math.min(total, Math.max(shown, reveal));
}

/** One member of an open group, drawn when it is mounted: a group of thousands
 *  is a list of these, and only the ones near the window are drawn. */
export function MemberRow({ draw, over }: MemberRowProps) {
  return (
    <>
      {over}
      {draw()}
    </>
  );
}
export interface MemberRowProps {
  /** The event's moment. */
  at: number;
  /** Its number in the history, which runs in the chain's order. */
  n: number;
  /** What a stand-in holds of the row, for find in page. */
  words: string;
  /** What stands over the row. */
  over?: ReactNode;
  draw: () => ReactNode;
}
/** A list's oldest and newest members, whichever way it runs. */
export function endMembers(list: readonly ReactNode[]): { first: ReactNode; last: ReactNode } {
  const [top, foot] = [list[0], list[list.length - 1]];
  const upward = (asMember(top)?.n ?? 0) < (asMember(foot)?.n ?? 0);
  return upward ? { first: top, last: foot } : { first: foot, last: top };
}
const asMember = (n: ReactNode): (MemberRowProps & { key: string }) | null =>
  isValidElement<MemberRowProps>(n) && n.type === MemberRow ? { ...n.props, key: String(n.key) } : null;

/** The first drawn member of a group's list in the window: where it stands,
 *  and its place in the list. Null where none is there. */
interface ReaderAt {
  id: string;
  top: number;
  first: number;
}
function readerAt(box: HTMLElement): ReaderAt | null {
  // Its members' places, a stand-in counting for the ones it holds.
  let i = -1;
  for (const el of box.querySelectorAll<HTMLElement>(
    ":scope > [data-event-id], :scope > [data-row-stand], :scope > [data-group-page-side]",
  )) {
    i += Number(el.dataset.rowStandOf ?? 1);
    if (el.dataset.eventId == null) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom <= 0) continue;
    return r.top < window.innerHeight ? { id: el.dataset.eventId, top: r.top, first: i } : null;
  }
  return null;
}

/**
 * An open group's members, drawn a batch at a time: the first
 * `GROUP_MEMBER_BATCH`, then the next as the sentinel below them comes within
 * 600px of the viewport, or on its button. A prefix of the list, so each
 * member keeps its number and its place, and keyboard and reading order stay
 * the document's. In the page, a list longer than a batch draws the members
 * near the window alone (near-rows.tsx). Closing the group unmounts
 * this, so a reopen starts at one batch.
 */
function WindowedMembers({
  id,
  members,
  lead,
  foot,
}: {
  id?: string;
  members: ReactNode;
  lead?: ReactNode;
  /** What stands under the list. `whole`: the list reaches the group's oldest
   *  event, with no member still to show or to read. */
  foot: (whole: boolean) => ReactNode;
}) {
  const list = useMemo(() => flatMembers(members), [members]);
  const [shown, setShown] = useState(GROUP_MEMBER_BATCH);
  const [near, setNear] = useState(0);
  const pane = useEventPane();
  // True on any client render after hydration, unlike useHydrated, which turns true a render late;
  // so a group back in the window is windowed from its first draw.
  const inPage = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  const windowed = inPage && list.length > GROUP_MEMBER_BATCH && pane?.still !== true;
  const revealId = useContext(MemberRevealContext);
  const [landed, setLanded] = useState(revealId);
  if (revealId != null && revealId !== landed) setLanded(revealId);
  const revealAt = landed == null ? -1 : list.findIndex((m) => isValidElement(m) && m.key === landed);
  const drawn = membersDrawn(list.length, shown, revealAt);
  // A landing's reveal stays drawn once the landing is done.
  useEffect(() => {
    if (drawn > shown) setShown(drawn);
  }, [drawn, shown]);
  const hasMore = !windowed && drawn < list.length;
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!hasMore || !el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setShown((s) => s + GROUP_MEMBER_BATCH);
      },
      { rootMargin: "600px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, drawn]);
  const next = Math.min(GROUP_MEMBER_BATCH, list.length - drawn);

  const box = useRef<HTMLDivElement>(null);
  const handle = useRef<NearRowsHandle>(null);
  // Where the list goes from one way of drawing to the other, the reader stays
  // at the member they were at: read before it draws the new way.
  const way = useRef(windowed);
  const reader = useRef<ReaderAt | null>(null);
  if (way.current !== windowed) {
    way.current = windowed;
    reader.current = box.current && readerAt(box.current);
  }
  useLayoutEffect(() => {
    const at = reader.current;
    const el = at && box.current?.querySelector(`:scope > [data-event-id="${CSS.escape(at.id)}"]`);
    if (!at || !el) return;
    const by = el.getBoundingClientRect().top - at.top;
    if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
  }, [windowed]);
  const keyAt = (n: ReactNode) => (isValidElement(n) ? n.key : null);
  const ends = `${list.length} ${keyAt(list[0])} ${keyAt(list[list.length - 1])}`;
  const live = useRef({ list, windowed, drawn });
  live.current = { list, windowed, drawn };
  const tell = useCallback(() => box.current?.dispatchEvent(new CustomEvent(GROUP_LIST_EVENT, { bubbles: true })), []);
  useEffect(() => {
    if (!box.current) return;
    return registerGroupList(box.current, {
      draw: (i) => handle.current?.draw(i),
      isDrawn: (i) => (live.current.windowed ? handle.current?.isDrawn(i) === true : i < live.current.drawn),
      times: () => live.current.list.map((n) => asMember(n)?.at ?? null),
    });
  }, []);
  // What waits for a group that closes goes on.
  useEffect(() => () => void document.dispatchEvent(new CustomEvent(GROUP_LIST_EVENT)), []);
  useLayoutEffect(() => {
    if (windowed && handle.current) handle.current.onDrawn = tell;
    tell();
  }, [windowed, tell, drawn, ends]);
  const row = useCallback(
    (i: number): NearRow => {
      const n = list[i];
      const m = asMember(n);
      const key = m?.key ?? (isValidElement(n) && n.key != null ? String(n.key) : `row ${i}`);
      return {
        key,
        holds: isValidElement<{ "data-holds"?: number }>(n) ? n.props["data-holds"] : undefined,
        // A row that is no event keeps its order.
        at: m?.at ?? -i,
        kind: m ? "event" : "other",
        words: m?.words ?? "",
        over: m?.over ?? null,
        under: null,
        draw: () => (m ? m.draw() : n),
        // The page can hold the event's card out of sight too (group-sheet.tsx).
        find: () =>
          box.current?.querySelector<HTMLElement>(
            `:scope > [data-event-id="${CSS.escape(key)}"], :scope > [data-group-page-side="${CSS.escape(key)}"]`,
          ) ?? null,
      };
    },
    [list],
  );
  return (
    <>
      <div
        ref={box}
        id={id}
        className="flex flex-col gap-2"
        data-group-members={list.length}
        data-group-members-drawn={windowed ? near : drawn}
      >
        {lead}
        {windowed ? (
          <NearRows
            count={list.length}
            row={row}
            on
            upTo={Math.min(GROUP_MEMBER_BATCH, list.length)}
            start={Math.max(0, (reader.current?.first ?? revealAt) - 8)}
            must={revealAt}
            handle={handle}
            onCount={setNear}
            inGroup
          />
        ) : hasMore ? (
          list.slice(0, drawn)
        ) : (
          list
        )}
        {hasMore && (
          <div ref={sentinelRef} data-group-more="" className="flex justify-center pl-5">
            <button
              type="button"
              onClick={() => setShown(drawn + GROUP_MEMBER_BATCH)}
              className="rounded-md border border-teal-600/40 px-3 py-1.5 text-xs font-medium text-teal-600 hover:bg-teal-600/10 dark:border-teal-400/40 dark:text-teal-400 dark:hover:bg-teal-400/10"
            >
              {`Show the next ${next.toLocaleString("en-US")} grouped ${next === 1 ? "event" : "events"}`}
            </button>
          </div>
        )}
      </div>
      {foot(!hasMore && asMember(list[list.length - 1]) != null)}
    </>
  );
}

/** True inside an open group's head: the head states no end numbers (its
 *  members state theirs) and its ⋮ offers no "Show" (`EventCard`). */
export const GroupHeadOpenContext = createContext(false);

/** True on the members of a group that ends the line itself, so none of them
 *  does. */
export const GroupEndsLineContext = createContext(false);

/** Beside a pane with "Group like events" on: a run is this one row, which
 *  nothing opens. Its words are its count and what its events are. */
export const WholeRunContext = createContext<{ words: string } | null>(null);

/** The event numbers a client-grouped folder holds, lowest and highest, for
 *  its node (`renderRunFolders` provides it). */
export const GroupNumbersContext = createContext<[number, number] | null>(null);

/** The distinct transactions a client-grouped folder's events came in, for
 *  its row's transaction column (`renderRunFolders` provides it). */
export const GroupTxContext = createContext<string[] | null>(null);

/** A group head's date range in its time slot, where the row draws no date
 *  column (outside a timeline); a timeline row states it in the column. */
export function GroupHeadRange({ children }: { children: ReactNode }) {
  return useRowColumns() ? null : <>{children}</>;
}

/** "#139–147", or "#139" for one. */
export function groupRangeText(range: [number, number] | null): string | null {
  if (!range) return null;
  const [lo, hi] = range[0] <= range[1] ? range : [range[1], range[0]];
  return lo === hi ? `#${lo}` : `#${lo}–${hi}`;
}

/** The menu rows that open and close a group: the closed row's ⋮ shows it
 *  ("Show 16 grouped events"), every member's ⋮ groups it again ("Group 16
 *  events"), one handler behind both. */
export function groupMenuWords(count: number, range: string | null) {
  const c = count.toLocaleString("en-US");
  const noun = count === 1 ? "event" : "events";
  return {
    show: { title: `Show ${c} grouped ${noun}`, subtitle: range ? `Expand the group, ${range}` : "Expand the group" },
    hide: { title: `Group ${c} ${noun}`, subtitle: range ? `Back to one row, ${range}` : "Back to one row" },
  };
}

/** The pill's look. */
const GROUP_PILL_CLASS =
  "group-pill pointer-events-auto inline-flex h-5 items-center gap-0.5 rounded-full border border-rb-300 pl-2 pr-1 text-[11px] font-semibold leading-none tabular-nums text-rb-600 hover:border-rb-500 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-rb-500 dark:text-rb-300";

/**
 * The group's pill (`data-group-pill`): the count and a chevron in rb ink on
 * the spine's ground, its ring the nodes' halo, on the list's line under the
 * group's node, open or closed, and at the foot of its members when open. A
 * button, named in words with the range ("Show 48 grouped events, #97–144"),
 * so the count and the range are spoken where neither is drawn. No tone: the
 * pink pill on the spine is the delegate's rate, and a "+N" is the boundary's
 * count of events not drawn (timeline-boundary-card.tsx). The first view's
 * small timeline draws the same button (first-view/events.tsx).
 */
export function GroupPill({
  open,
  count,
  range,
  name,
  controls,
  onPress,
}: {
  open: boolean;
  count: number;
  range: [number, number] | null;
  name: string;
  controls?: string;
  onPress: () => void;
}) {
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <button
      type="button"
      onClick={onPress}
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      aria-label={name}
      title={name}
      data-group-pill={open ? "open" : "closed"}
      data-prov-exempt=""
      {...(open ? {} : { "data-group-count": count })}
      {...(range ? { "data-group-lo": range[0], "data-group-hi": range[1] } : {})}
      className={GROUP_PILL_CLASS}
    >
      {count.toLocaleString("en-US")}
      <Chevron size={12} strokeWidth={2.25} aria-hidden />
    </button>
  );
}

/** A closed group's end number in the number column, drawn with the rows'
 *  numbers around it: the highest on the group's row (the card's
 *  `numberSlot`), the lowest on the pill's line (`GroupFrame`). The pill's
 *  name speaks the range, so the figures are hidden from screen readers. */
export function GroupEndNumber({ n, at }: { n: number; at: "hi" | "lo" }) {
  if (useContext(GroupHeadOpenContext)) return null;
  return (
    <span aria-hidden className="num-pill" data-group-num={at} data-prov-exempt="">
      {n}
    </span>
  );
}

/** The frame around a group. Closed it holds the group's row, its pill in
 *  the frame's foot on the line under the node (`.group-pill-seat`) and its
 *  ⋮ offering "Show"; open, the same row as the head with the pill in the
 *  same seat, then the members and a pill at their foot, every member's ⋮
 *  offering "Group 48 events". A group the timeline holds open (`canClose` false)
 *  draws neither pill nor that ⋮ entry. A `group-open` event on the frame
 *  opens it (the timeline's rewind). The closed row's number column states
 *  the range's ends, the highest on the row and the lowest on the pill's
 *  line (`GroupEndNumber`). */
export function GroupFrame({
  open,
  count,
  rows = count,
  show,
  hide,
  closed,
  members,
  membersLead,
  membersId,
  range,
  canClose = true,
  isLast = false,
}: {
  open: boolean;
  /** The list's last row: on a timeline that ends on the protocol's disc the
   *  group draws it under its last pill: closed, or open down to its oldest event. */
  isLast?: boolean;
  /** False where the timeline holds the group open (a permalink into it, a
   *  date filter splitting it, newer than the cut): no control closes it. */
  canClose?: boolean;
  /** How many members the group holds: the pill's count. */
  count: number;
  /** How many rows it opens to, where that differs. */
  rows?: number;
  /** The group's event numbers, lowest and highest (either order). */
  range?: [number, number] | null;
  show: () => void;
  /** The members' ⋮ entry: the group's collapse. */
  hide: { title: string; subtitle: string; hide: () => void };
  closed: ReactNode;
  members: ReactNode;
  /** A line above the members that is not one of them (a served folder's
   *  stale line): drawn whatever the window holds. */
  membersLead?: ReactNode;
  membersId?: string;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const { rowStamp } = useTimelineDisplay();
  const showRef = useRef(show);
  showRef.current = show;
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const onOpen = () => showRef.current();
    frame.addEventListener("group-open", onOpen);
    return () => frame.removeEventListener("group-open", onOpen);
  }, []);
  const whole = useContext(WholeRunContext);
  const discOf = useEndDiscOf();
  // Held open, its members stand as the list's own rows and the last one ends
  // the line.
  const disc = isLast && discOf && (canClose || !open) && <SpineEndDisc of={discOf} className="group-end" />;
  const ends: [number, number] | null = range ? (range[0] <= range[1] ? range : [range[1], range[0]]) : null;
  const words = groupMenuWords(rows, groupRangeText(ends));
  const spoken = (w: { title: string }) => (ends ? `${w.title}, ${groupRangeText(ends)}` : w.title);
  // A press on a pill moves focus to the pill the other state draws, so the
  // keyboard stays on the control.
  const pressed = useRef(false);
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    frameRef.current?.querySelector<HTMLButtonElement>("[data-group-pill]")?.focus();
  }, [open]);
  if (whole)
    return (
      <div ref={frameRef} data-group-frame="whole" className="group-frame relative rounded-xl">
        {closed}
        {disc}
      </div>
    );
  const pill = (state: boolean) => (
    <GroupPill
      open={state}
      count={count}
      range={ends}
      name={spoken(state ? words.hide : words.show)}
      controls={membersId}
      onPress={() => {
        // Focus moves only where the press changed the state; a press that
        // changes nothing leaves no move pending for a later change.
        pressed.current = true;
        if (state) hide.hide();
        else show();
        queueMicrotask(() => {
          if (frameRef.current?.getAttribute("data-group-frame") === (state ? "open" : "closed"))
            pressed.current = false;
        });
      }}
    />
  );
  // The group's row and the pill's seat under it, the same box open and
  // closed, so the pill stands still under the pointer. The range's lowest
  // number stands on the pill's line while closed.
  const head = (state: boolean) => (
    <div className="relative pb-8" {...(state ? { "data-group-pill-row": "top" } : {})}>
      <GroupHeadOpenContext.Provider value={state}>{closed}</GroupHeadOpenContext.Provider>
      <div className="group-pill-seat group-pill-foot">
        {pill(state)}
        {!state && rowStamp === "number" && ends && ends[0] !== ends[1] && (
          <span className="group-num-lo">
            <GroupEndNumber n={ends[0]} at="lo" />
          </span>
        )}
      </div>
    </div>
  );
  return (
    <div
      ref={frameRef}
      data-group-frame={open ? "open" : "closed"}
      className="group-frame relative flex flex-col gap-2 rounded-xl"
    >
      {open ? (
        <GroupHideContext.Provider value={canClose ? hide : null}>
          {canClose && head(true)}
          <GroupEndsLineContext.Provider value={!!disc}>
            <WindowedMembers
              id={membersId}
              members={members}
              lead={membersLead}
              foot={(whole) => (
                <>
                  {canClose && (
                    <div className="group-pill-row relative h-7" data-group-pill-row="foot">
                      <div className="group-pill-seat">{pill(true)}</div>
                    </div>
                  )}
                  {whole && disc}
                </>
              )}
            />
          </GroupEndsLineContext.Provider>
        </GroupHideContext.Provider>
      ) : (
        // The dotted stretch below the group's node runs on through the
        // frame's foot to the next row's node (spine-line.tsx), the pill on
        // it.
        <>
          {head(false)}
          {disc}
        </>
      )}
    </div>
  );
}
