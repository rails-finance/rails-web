"use client";

// Opening a served folder — the read, the session cache, and the one place a
// permalink resolves.
// ----------------------------------------------------------------------------
// A folder row carries its members' aggregate and never its members
// (decision 0019's evening amendment, rule 2), so opening one is a fetch. This
// module is the shared plumbing for it: one provider mounted by
// `ChainTruthTimeline`, one in-memory map for the session, and two entry
// points — of which only one is durable.
//
//   • `open(folder)` — the reader clicked a folder. Asks by the folder's
//     RESPONSE-SCOPED id, which is fine, because the page holding the id is
//     the page that asked for it.
//   • `resolveEventKey(eventKey)` — the permalink path. Asks by the EVENT KEY,
//     a chain coordinate, and the server names which folder of the CURRENT
//     answer holds it and returns the members in the same breath. A share
//     href, an `?at=` value and an `/event/<id>` segment carry this and never
//     a folder id (`lib/shared/timeline-folder.ts`'s header says why).
//
// NOTHING IS PERSISTED. The map lives for the session and is keyed on the
// page's own TIP as well as on the folder id: the index gap-fills backwards,
// so an event at the head or a backfill below it moves the chunk boundaries
// the ids refer to, and a cached member list would then belong to a grouping
// the server would no longer compute. A tip change drops the map whole. There
// is no localStorage — a reload refetches, which is the correct cost for a
// coordinate that can rot.
//
// A COLLAPSE MID-FLIGHT DOES NOT ABORT. The read completes into the map and
// the next open is instant; a slow read that lands into the cache is the point
// of the design, not an accident of it. Folders are computed on demand and
// never materialised, so a first open on a cold position pays for the grouping
// pass and is expected to. One with no answer after `MOST_MS` is given up.
// After `GROUP_WAIT_MS` (as long as a step or a jump waits, group-list.ts) the
// row says why they are not here (`late`), and the read stays out: its answer
// draws the members whenever it lands. The reader's Try again before then takes
// its place, within the asks one read may make (fetch-patiently.ts), and never
// while the server has asked for a wait.

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { GROUP_WAIT_MS } from "@/components/shared/group-list";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { FolderResponseId, ServedFolder } from "@/lib/shared/timeline-folder";
import { mergeMembers } from "@/lib/shared/timeline-place";
import { TRIES, type Asking } from "@/lib/api/fetch-patiently";
import { useOnLeave } from "@/hooks/useOnLeave";
import type { ReadWait } from "@/lib/shared/read-wait";
import { canReplace, failedOf, MOST_MS, waitOf, type OutRead, owes } from "@/lib/shared/waited-read";
import { FolderRefusal, type FolderPageResult, type FolderPages } from "@/lib/api/fetch-timeline-folder";

/** One family's own read. The provider stays family-agnostic; each page passes
 *  this from the same module its `readTimeline` lives in. */
export type FolderMembersReader = (ask: FolderAsk) => Promise<FolderPageResult>;

export interface FolderAsk {
  event?: string;
  folder?: string;
  /** A further page of a group read in pages. */
  cursor?: string;
  newer?: boolean;
  /** Every member, whatever the page's filters: a link's event is read so. */
  whole?: boolean;
  /** Aborted where the read is given up. */
  signal?: AbortSignal;
  asking?: Asking;
}

/** What the page knows about one folder's members. `pending` and `error` are
 *  states a card must draw, not defensive decoration: the read is genuinely
 *  slow on a cold position and the route genuinely refuses a key it cannot
 *  resolve. */
export interface FolderMembersState {
  status: "pending" | "ready" | "error";
  events?: BaseActivityEvent[];
  /** The folder as the ANSWER states it — not necessarily the one the page is
   *  holding. A tip change re-groups the position, so the count and the
   *  ordinals can differ, and that difference is what `stale` reports. */
  folder?: ServedFolder;
  /** True when the answer's folder is not the folder the page drew — the
   *  members are still true rows and are still shown, with one line above
   *  them saying the position has moved. */
  stale?: boolean;
  /** The route's own sentence for a refusal, or ours where the read failed. */
  error?: string;
  /** The read failed and can be asked for again. */
  again?: boolean;
  /** Where it can: why its members are not here. */
  wait?: ReadWait;
  /** Where the group is read in pages: what is held of it. */
  pages?: FolderPages;
  /** Read without the page's filters. */
  whole?: boolean;
  /** The further page being read, or the one that did not load. */
  more?: FurtherRead;
}

interface FurtherRead {
  side: "older" | "newer";
  failed: boolean;
  wait?: ReadWait;
  /** The reader pressed for it; else a step or a jump asked. */
  pressed: boolean;
}

interface FolderMembersApi {
  /** The state of one folder, by the id the page is holding. */
  stateOf: (id: FolderResponseId) => FolderMembersState | undefined;
  /** Open a folder the reader clicked. Idempotent — a second call while the
   *  first is in flight, or after it landed, does nothing. A read whose
   *  `wanted` says no by its turn is not made. */
  open: (folder: ServedFolder, wanted?: () => boolean) => void;
  /** The page of a group's members beside the ones held. */
  more: (folder: ServedFolder, side: "older" | "newer", pressed: boolean, wanted?: () => boolean) => void;
  /** Stops waiting for the group's read under way: it stands as failed until
   *  its answer lands. */
  late: (folder: ServedFolder) => void;
  /** Asks again for a group whose read failed. For one still out, the reader's
   *  press (`pressed`) asks anew in its place, and a step's waits for it. */
  again: (folder: ServedFolder, pressed: boolean) => void;
  /** The permalink path: resolve an event key to the folder of the CURRENT
   *  answer that holds it, and fetch its members. Resolves to the folder's own
   *  response-scoped id once the members are in hand, or to null when the
   *  route refused (the event is served as its own row, sits below the window,
   *  or the position holds nothing). */
  resolveEventKey: (eventKey: string) => Promise<FolderResponseId | null>;
  /** The last ask for this event's folder got no answer, as against a refusal. */
  eventUnread: (eventKey: string) => boolean;
  /** True on a page that reads folders off the wire at all. */
  enabled: boolean;
}

const NO_FOLDERS: FolderMembersApi = {
  stateOf: () => undefined,
  open: () => {},
  more: () => {},
  late: () => {},
  again: () => {},
  resolveEventKey: async () => null,
  eventUnread: () => false,
  enabled: false,
};

const FolderMembersContext = createContext<FolderMembersApi>(NO_FOLDERS);

export function useFolderMembers(): FolderMembersApi {
  return useContext(FolderMembersContext);
}

/** Did the answer's folder come from the same grouping the page drew? Compared
 *  on the three facts a re-grouping moves — the id, the member count and the
 *  first ordinal — rather than on a tip token, which this contract does not
 *  carry on the members route. */
function sameGrouping(drawn: ServedFolder, answered: ServedFolder): boolean {
  return (
    drawn.responseId === answered.responseId &&
    drawn.count === answered.count &&
    drawn.ordinalFirst === answered.ordinalFirst
  );
}

const NOT_READ = "Rails could not read them just now.";

/** A read left before its turn. */
class NotWanted extends Error {}

/** A read not answered yet. */
interface Out extends OutRead {
  /** Lets the queue go on past it, where the history it is of has gone. */
  pass: () => void;
  begun: boolean;
  /** It has gone on for `GROUP_WAIT_MS` since it began. */
  slow: boolean;
  /** Another read took its place. */
  replaced: boolean;
}
const outNow = (asks = 0): Out => ({
  pass: () => {},
  stop: new AbortController(),
  begun: false,
  slow: false,
  asks,
  until: 0,
  replaced: false,
});

/** Why a group's read is out: its turn is to come, until it has a reason of its own. */
const whyOut = (r: Out | undefined, own: boolean): ReadWait =>
  r && !r.slow && r.until <= Date.now() ? { why: "queued", asked: true, ...(own ? { own } : {}) } : waitOf(r);
/** Whether a press now may ask in place of the read. */
const replaceable = (r: Out) => r.begun && canReplace(r);

/** A read over at its answer, at `stop`, or after `MOST_MS`. */
async function inTime<T>(read: (signal: AbortSignal) => Promise<T>, stop: AbortController): Promise<T> {
  let timer = 0;
  const over = new Promise<never>((_, no) => {
    stop.signal.addEventListener("abort", () => no(new Error("no answer")), { once: true });
    timer = window.setTimeout(() => stop.abort(), MOST_MS);
  });
  return Promise.race([read(stop.signal), over]).finally(() => window.clearTimeout(timer));
}

/** The card the reader is at: the chosen one where it is in the window, else the
 *  first that starts in it. */
function readersCard(): { el: Element; top: number } | null {
  for (const el of [
    ...document.querySelectorAll("[data-pane-at]"),
    ...document.querySelectorAll("[data-row-at][data-event-id], [data-row-at] [data-event-id]"),
  ]) {
    const { top, height } = el.getBoundingClientRect();
    if (height > 0 && top >= 0 && top < window.innerHeight) return { el, top };
  }
  return null;
}

/** Whether the place a group's members come in at is over what the reader sees:
 *  over the window, or under the docked strip. */
function comesInOver(id: string, side: "older" | "newer" | undefined): boolean {
  const group = `[data-flow-folder="${CSS.escape(id)}"]`;
  const part = document.querySelector(`${group} [data-group-page${side ? `-side="${side}"` : ""}]`);
  if (!part) return false;
  const strip = document.querySelector("[data-pane-strip]")?.getBoundingClientRect().bottom ?? 0;
  return part.getBoundingClientRect().bottom <= Math.max(0, strip);
}

/** The members held with a further page of them. */
export function withPage(had: FolderMembersState, got: FolderPageResult, side: "older" | "newer"): FolderMembersState {
  if (!had.pages || !got.pages) return had;
  const all = mergeMembers(
    { events: had.events ?? [], ordinals: had.pages.ordinals },
    { events: got.events, ordinals: got.pages.ordinals },
  );
  return {
    ...had,
    more: undefined,
    events: all.events,
    pages: { ...had.pages, ordinals: all.ordinals, count: got.pages.count, [side]: got.pages[side] },
  };
}

export function FolderMembersProvider({
  readMembers,
  tip,
  children,
}: {
  /** The family's own read, or undefined on a page that serves no folders. */
  readMembers?: FolderMembersReader;
  /** The page's own answer identity. Any change drops the whole map — see the
   *  header on why a cached member list cannot outlive the grouping it came
   *  from. */
  tip: string;
  children: ReactNode;
}) {
  // The map is a REF so an in-flight read is never restarted by an unrelated
  // render; `version` is what tells consumers the map moved.
  const [version, bump] = useState(0);
  const byId = useRef(new Map<string, FolderMembersState>());
  /** The reads not answered yet. */
  const out = useRef(new Map<string, Out>());
  const tipRef = useRef(tip);
  if (tipRef.current !== tip) {
    tipRef.current = tip;
    byId.current = new Map();
    // The new history's reads do not wait for the old one's.
    // A link's event is asked for again (`resolveEventKey`).
    for (const r of out.current.values()) {
      r.pass();
      r.stop.abort();
    }
    out.current = new Map();
  }

  useOnLeave(() => {
    for (const r of out.current.values()) r.stop.abort();
  });

  const stay = useRef<{ el: Element; top: number } | null>(null);
  const set = useCallback((id: string, state: FolderMembersState) => {
    const had = byId.current.get(id);
    // Members the reader pressed for open where they stand, if that is in view.
    // Any others leave the reader where they are, and a step that waits for
    // them goes on from there: the reader can have scrolled since it was asked.
    if (state.status === "ready" && !state.more) {
      const more = had?.more;
      const wait = document.querySelector(`[data-flow-folder="${CSS.escape(id)}"] [data-group-wait]`);
      if (wait || had?.again || more?.failed || more?.pressed === false || comesInOver(id, more?.side))
        stay.current = readersCard();
    }
    byId.current.set(id, state);
    const draw = () => bump((v) => v + 1);
    // At once: a scroll in between would count as the card having moved.
    if (stay.current) flushSync(draw);
    else draw();
  }, []);
  useLayoutEffect(() => {
    const at = stay.current;
    stay.current = null;
    if (!at?.el.isConnected) return;
    const by = at.el.getBoundingClientRect().top - at.top;
    if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
  }, [version]);

  // ONE READ AT A TIME, and the reason is not politeness.
  //
  // A date filter opens every folder it leaves standing at once, and a reader
  // can open several in quick succession. Folders are computed on demand and
  // cached on the position's tip, so the FIRST read pays for the grouping
  // pass and the rest are map lookups on the server — but only if the rest
  // arrive after it. Simultaneous cold requests would each start their own
  // pass instead, and on the deepest position that pass reads 25,000 events.
  // So the reads queue: the first pays, the queue behind it is answered from
  // the cache it filled. Nothing opens every folder in view (decision 0021).
  // A slow one is said to be, and the next still waits for it to end.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  type Read<T> = (asks: Pick<FolderAsk, "signal" | "asking">) => Promise<T>;
  /** Says why a read is out: `GROUP_WAIT_MS` after it was asked for where its
   *  turn has not come, and as long after it began. */
  const late = useCallback(
    (id: string, side?: "older" | "newer") => {
      const had = byId.current.get(id);
      if (!had || (side ? had.more?.side !== side : had.status === "ready")) return;
      const r = out.current.get(`${id} ${side ?? "first"}`);
      // Its group's other end can be the read under way.
      const own = [...out.current].some(([key, o]) => o !== r && o.begun && key.startsWith(`${id} `));
      const wait = whyOut(r, own);
      set(
        id,
        side
          ? { ...had, more: { ...had.more!, failed: true, wait } }
          : { status: "error", error: NOT_READ, again: true, wait },
      );
    },
    [set],
  );
  const isLate = useCallback((id: string, side?: "older" | "newer") => {
    const had = byId.current.get(id);
    return side ? had?.more?.side === side && had.more.failed : had?.status === "error";
  }, []);
  const enqueue = useCallback(
    <T,>(id: string, side: "older" | "newer" | undefined, r: Out, read: Read<T>, wanted?: () => boolean) => {
      const key = `${id} ${side ?? "first"}`;
      const reads = out.current;
      const passed = new Promise<void>((go) => (r.pass = go));
      const turn = queue.current;
      const mine = () => reads === out.current && reads.get(key) === r;
      /** What the row says moves with the read, once it says it. */
      const tell = () => void (mine() && isLate(id, side) && late(id, side));
      const got = turn.then((): Promise<T> => {
        if (wanted && !wanted()) throw new NotWanted();
        r.stop.signal.throwIfAborted();
        r.begun = true;
        window.setTimeout(() => ((r.slow = true), mine() && late(id, side)), GROUP_WAIT_MS);
        const asking: Asking = {
          tries: TRIES - r.asks,
          onAsk: () => ((r.asks += 1), (r.until = 0), tell()),
          onWait: (until) => ((r.until = until), tell()),
        };
        return inTime((signal) => read({ signal, asking }), r.stop);
      });
      reads.set(key, r);
      window.setTimeout(() => mine() && !r.begun && late(id, side), GROUP_WAIT_MS);
      const end = () => void (reads.get(key) === r && reads.delete(key));
      // The chain must never reject, or every read behind a failure is skipped.
      const ended = got.then(end, end);
      queue.current = turn.then(() => Promise.race([ended, passed]));
      return got;
    },
    [late, isLate],
  );

  const run = useCallback(
    async (id: string, drawn: ServedFolder | null, ask: FolderAsk, wanted?: () => boolean, r = outNow()) => {
      if (!readMembers) return null;
      const map = byId.current;
      set(id, { status: "pending" });
      try {
        const answer = await enqueue(id, undefined, r, (o) => readMembers({ ...ask, ...o }), wanted);
        // The history or its filter moved on: these are another list's members.
        if (map !== byId.current || r.replaced) return null;
        set(id, {
          status: "ready",
          events: answer.events,
          folder: answer.folder,
          stale: drawn && answer.folder ? !sameGrouping(drawn, answer.folder) : false,
          pages: answer.pages,
          whole: ask.whole,
        });
        return answer;
      } catch (err) {
        if (map !== byId.current || r.replaced) return null;
        if (err instanceof NotWanted) {
          map.delete(id);
          bump((v) => v + 1);
          return null;
        }
        // A refusal carries the route's own sentence; anything else is a
        // transport failure and gets one of ours. Either way the card states
        // it — never an empty expanded area.
        const refused = err instanceof FolderRefusal;
        set(id, {
          status: "error",
          error: refused ? err.message : NOT_READ,
          again: !refused,
          ...(refused ? {} : { wait: failedOf(err, r) }),
        });
        return null;
      }
    },
    [readMembers, set, enqueue],
  );
  /** The read of the history now shown. */
  const nowRun = useRef(run);
  nowRun.current = run;

  const api = useMemo<FolderMembersApi>(() => {
    if (!readMembers) return NO_FOLDERS;
    /** The read a step waits for. */
    const giveUp = (id: string) => {
      const had = byId.current.get(id);
      if (had?.status === "pending") late(id);
      else if (had?.more && !had.more.failed) late(id, had.more.side);
    };
    /** Waits again for a read still out, as long as a step does. */
    const join = (id: string, state: FolderMembersState) => {
      set(id, state);
      window.setTimeout(() => byId.current.get(id) === state && giveUp(id), GROUP_WAIT_MS);
    };
    return {
      enabled: true,
      stateOf: (id) => byId.current.get(id),
      open: (folder, wanted) => {
        if (byId.current.has(folder.responseId)) return;
        void run(folder.responseId, folder, { folder: folder.responseId }, wanted);
      },
      more: (folder, side, pressed, wanted) => {
        const id = folder.responseId;
        const had = byId.current.get(id);
        const cursor = had?.pages?.[side];
        if (!had || !cursor || (had.more && !had.more.failed)) return;
        const map = byId.current;
        const next: FolderMembersState = { ...had, more: { side, failed: false, pressed } };
        const was = out.current.get(`${id} ${side}`);
        if (was && !(pressed && replaceable(was))) return join(id, next);
        if (!was && (had.more?.wait?.until ?? 0) > Date.now()) return;
        const r = outNow(was?.asks);
        if (was) {
          was.replaced = true;
          was.stop.abort();
        }
        set(id, next);
        // The other side may have landed since, or be out.
        const land = (put: (now: FolderMembersState) => FolderMembersState) => {
          const now = map === byId.current && map.get(id);
          if (now) set(id, { ...put(now), ...(now.more && now.more.side !== side ? { more: now.more } : {}) });
        };
        enqueue(
          id,
          side,
          r,
          (o) => readMembers({ folder: id, cursor, newer: side === "newer", whole: had.whole, ...o }),
          wanted,
        ).then(
          (got) => r.replaced || land((now) => withPage(now, got, side)),
          (err) =>
            r.replaced ||
            land((now) => ({
              ...now,
              more: err instanceof NotWanted ? undefined : { side, failed: true, pressed, wait: failedOf(err, r) },
            })),
        );
      },
      late: (folder) => giveUp(folder.responseId),
      again: (folder, pressed) => {
        const id = folder.responseId;
        const had = byId.current.get(id);
        if (!had?.again) return;
        const was = out.current.get(`${id} first`);
        if (was && !(pressed && replaceable(was))) return join(id, { status: "pending" });
        if (!was && (had.wait?.until ?? 0) > Date.now()) return;
        if (was) {
          was.replaced = true;
          was.stop.abort();
        }
        void run(id, folder, { folder: id }, undefined, outNow(was?.asks));
      },
      eventUnread: (eventKey) => byId.current.get(`event:${eventKey}`)?.again === true,
      resolveEventKey: async (eventKey) => {
        // Keyed on the EVENT while the answer is out, because the folder it
        // belongs to is precisely what is not known yet; re-keyed onto the
        // folder's own id once it is, so a later click on that folder reads
        // the same cached answer.
        const key = `event:${eventKey}`;
        if (owes(byId.current.get(key)?.wait)) return null;
        let answer: FolderPageResult | null;
        for (;;) {
          const map = byId.current;
          const r = outNow();
          answer = await nowRun.current(key, null, { event: eventKey, whole: true }, undefined, r);
          if (map === byId.current) break;
          // The history changed under the read, and a folder's id is good only
          // in the one that gave it. The server's wait still holds.
          if (r.until > Date.now()) {
            set(key, { status: "error", error: NOT_READ, again: true, wait: failedOf(null, r) });
            return null;
          }
        }
        if (!answer?.folder) return null;
        byId.current.delete(key);
        set(answer.folder.responseId, {
          status: "ready",
          events: answer.events,
          folder: answer.folder,
          stale: false,
          pages: answer.pages,
          whole: true,
        });
        return answer.folder.responseId;
      },
    };
    // `version` is in the deps deliberately: a new api identity is what makes
    // an open folder redraw when its members land.
  }, [readMembers, run, set, enqueue, late, tip, version]);

  return <FolderMembersContext.Provider value={api}>{children}</FolderMembersContext.Provider>;
}
