// The browser entry folder-window.test.mjs bundles: a SparkLend account's page
// whose newest row is one group of several thousand transfers. The group's
// read is answered here, whole or a page of 500 at a time, and every other
// read is refused.
import { createElement as h, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import SparkPositionView from "@/app/(app)/ethereum/spark/[wallet]/position-view";
import { FolderMembersProvider, useFolderMembers } from "@/lib/shared/folder-members";
import { endMembers, MemberRow } from "@/components/shared/group-frame";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { FolderResponseId, ServedFolder } from "@/lib/shared/timeline-folder";
import sample from "../fixtures/spark-position-page/sample.json";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const PAGE = 500;
/** What the index stores beside the group's first and last events. */
const ENDS = { before: "2500000000", after: "1250000000" };
const wallet = sample.wallet;
const old = sample.timeline.events as unknown as BaseActivityEvent[];
const like = old.find((e) => e.actionType === "transfer_out")!;
const hex = (n: number, len: number) => n.toString(16).padStart(len, "0");

/** Set, the group's newest member is a borrow. */
let oddTop = 0;
/** Set, the group's members stand before every other event. */
let atFoot = 0;
/** Set, the events before the group, the last of them last. */
let under: BaseActivityEvent[] | null = null;
/** The sample's events again, `times` over, after `from`. */
const again = (times: number, from: { blockNumber: number; timestamp: number }, mark: number): BaseActivityEvent[] =>
  Array.from({ length: times }, (_, k) =>
    old.map((e, i): BaseActivityEvent => {
      const n = k * old.length + i + 1;
      const txHash = `0x${mark}${hex(n, 63)}`;
      return {
        ...e,
        id: e.id.replaceAll(e.txHash, txHash),
        txHash,
        blockNumber: from.blockNumber + n * 25,
        timestamp: from.timestamp + n * 300,
      };
    }),
  ).flat();
/** Member `k` (1 the oldest), twelve an hour after the sample's last event. */
function member(k: number): BaseActivityEvent {
  const last = atFoot
    ? { blockNumber: old[0].blockNumber - (atFoot + 1) * 25, timestamp: old[0].timestamp - (atFoot + 1) * 300 }
    : (under ?? old)[(under ?? old).length - 1];
  const txHash = `0x${hex(k, 64)}`;
  return {
    ...(k === oddTop ? old.find((e) => e.actionType === "borrow")! : like),
    id: `transfer_out:0xb3973d459df38ae57797811f2a1fd061da1bc123:${txHash}:1`,
    txHash,
    blockNumber: last.blockNumber + k * 25,
    timestamp: last.timestamp + k * 300,
  };
}

function folderOf(members: BaseActivityEvent[], first = atFoot ? 1 : old.length + 1): ServedFolder {
  const [a, z] = [members[0], members[members.length - 1]];
  const day = (t: number) => String(Math.floor(t / 86_400) * 86_400);
  const byDay = new Map<string, number>();
  for (const m of members) byDay.set(day(m.timestamp), (byDay.get(day(m.timestamp)) ?? 0) + 1);
  return {
    responseId: "f1" as FolderResponseId,
    kind: "transfer",
    count: members.length,
    txCount: members.length,
    ordinalFirst: first,
    ordinalLast: first + members.length - 1,
    firstAt: a.timestamp,
    lastAt: z.timestamp,
    firstBlock: a.blockNumber,
    lastBlock: z.blockNumber,
    legs: [
      {
        verb: "Sent",
        asset: like.flows[0].token,
        assetKeyKind: "tokenAddress",
        amount: String(Number(like.flows[0].amount) * members.length),
        count: members.length,
        provWhat: "spTokens sent",
        symbol: like.flows[0].tokenSymbol,
        decimals: like.flows[0].tokenDecimals,
      },
    ],
    counts: oddTop
      ? [
          { key: "transfer_out", count: members.length - 1 },
          { key: "borrow", count: 1 },
        ]
      : [{ key: "transfer_out", count: members.length }],
    other: 0,
    stateBefore: { [`supply:${like.flows[0].token.toLowerCase()}`]: ENDS.before },
    stateAfter: { [`supply:${like.flows[0].token.toLowerCase()}`]: ENDS.after },
    flows: [],
    actors: null,
    byDay: [...byDay].map(([key, count]) => ({ key, count })),
    cells: null,
  };
}

/** The strip's line: one point a week to the group's last day. */
function series(folder: ServedFolder) {
  const day = (t: number) => Math.floor(t / 86_400);
  const [first, today] = [day(old[0].timestamp), day(folder.lastAt)];
  const points = Array.from({ length: Math.ceil((today - first + 1) / 7) }, (_, i) => {
    const from = first + i * 7;
    return [from, Math.min(from + 6, today), 200_000, 80_000];
  });
  return { bin: "week", first, today, window: { from: first, activeDays: old.length }, points, gaps: [] };
}

interface Fiber {
  return: Fiber | null;
  memoizedProps: { value?: Record<string, unknown>; tl?: { toggleHiddenAction: (key: string) => void } } | null;
}

interface Asked {
  folder: string | null;
  event: string | null;
  cursor: string | null;
  newer: boolean;
}

/** The props of the nearest part of the page over a row that `is`. */
function above(is: (p: NonNullable<Fiber["memoizedProps"]>) => boolean, from = "[data-event-id]") {
  const el = document.querySelector(from)!;
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"))!;
  let at = (el as unknown as Record<string, Fiber | null>)[key];
  while (at && !(at.memoizedProps && is(at.memoizedProps))) at = at.return;
  return at!.memoizedProps!;
}

(window as unknown as { t: unknown }).t = {
  asked: [] as Asked[],
  /** Every other read the page made. */
  refused: [] as string[],
  /** The first place whose events are not here, or what is `within` it. */
  part: (within = "") =>
    document.querySelector(["failed", "waiting", "later"].map((s) => `[data-group-page="${s}"]${within}`).join()),
  /** Set, the next page read fails. */
  fail: false,
  id: (k: number) => member(k).id,
  /** The day of the last event of a kind outside the group. */
  dayOf: (action: string) => Math.floor(old.findLast((e) => e.actionType === action)!.timestamp / 86_400),
  /** Member `k`'s day. */
  day: (k: number) => Math.floor(member(k).timestamp / 86_400),
  /** The first and last of a list of members, by number, all in one second. */
  ends: (ns: number[]) => {
    const { first, last } = endMembers(ns.map((n) => h(MemberRow, { key: n, n, at: 1, words: "", draw: () => null })));
    return [first, last].map((e) => Number((e as ReactElement).key));
  },
  /** Set, a read of members waits for `release`. */
  hang: false,
  held: [] as (() => void)[],
  release() {
    const t = (window as unknown as { t: { hang: boolean; held: (() => void)[] } }).t;
    t.hang = false;
    for (const go of t.held.splice(0)) go();
  },
  /** A read that is not answered, then one after the history changed: the
   *  histories whose read was asked. */
  async twoTips() {
    const asked: string[] = [];
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    const folder = folderOf([member(1), member(2)]);
    let api: ReturnType<typeof useFolderMembers>;
    const Row = () => ((api = useFolderMembers()), null);
    for (const tip of ["first", "second"]) {
      const readMembers = () => (asked.push(tip), new Promise<never>(() => {}));
      flushSync(() => root.render(h(FolderMembersProvider, { readMembers, tip, children: h(Row) })));
      api!.open(folder);
      await new Promise((r) => setTimeout(r, 50));
    }
    return asked;
  },
  /** Two groups asked for at once, the first slow: the reads made and why
   *  each is out once both have said so, once the first has ended, and once the
   *  second has been out as long. */
  async slowTurn() {
    const asked: string[] = [];
    const answers: (() => void)[] = [];
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    const folders = ["a", "b"].map((id) => ({ ...folderOf([member(1), member(2)]), responseId: id as never }));
    let api: ReturnType<typeof useFolderMembers>;
    const Row = () => ((api = useFolderMembers()), null);
    const readMembers = async ({ folder }: { folder?: string }) => {
      asked.push(folder!);
      await new Promise<void>((go) => answers.push(go));
      return { events: [], folder: folders[0] } as never;
    };
    flushSync(() => root.render(h(FolderMembersProvider, { readMembers, tip: "t", children: h(Row) } as never)));
    for (const f of folders) api!.open(f);
    const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const why = (id: string) => api!.stateOf(id as never)?.wait?.why ?? null;
    await rest(700);
    const slow = { asked: [...asked], a: why("a"), b: why("b") };
    answers.shift()!();
    await rest(200);
    const begun = { asked: [...asked], b: why("b") };
    await rest(600);
    return { slow, begun, then: why("b") };
  },
  /** Reads out as the history changes, and as the page is left: those stopped. */
  async stops() {
    const stopped: string[] = [];
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    const group = { ...folderOf([member(1), member(2)]), responseId: "a" as never };
    let api: ReturnType<typeof useFolderMembers>;
    const Row = () => ((api = useFolderMembers()), null);
    const readMembers = ({ folder, event, signal }: { folder?: string; event?: string; signal?: AbortSignal }) =>
      new Promise<never>(() => signal?.addEventListener("abort", () => stopped.push(folder ?? event!)));
    const draw = (tip: string | null) =>
      flushSync(() => root.render(tip && h(FolderMembersProvider, { readMembers, tip, children: h(Row) } as never)));
    const rest = () => new Promise((r) => setTimeout(r, 50));
    draw("one");
    api!.open(group);
    await rest();
    draw("two");
    await rest();
    const changed = [...stopped];
    void api!.resolveEventKey("e");
    await rest();
    draw("three");
    await rest();
    const linked = [...stopped];
    draw(null);
    await rest();
    return { changed, linked, left: stopped };
  },
  /** A link's event asked for as the history changes: the folder it is given, and
   *  what is held of the one the old history had. `wait`, the server has asked
   *  for one when it changes. */
  async linkMoves(wait: boolean) {
    const answers: ((id: string) => void)[] = [];
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    let api: ReturnType<typeof useFolderMembers>;
    const Row = () => ((api = useFolderMembers()), null);
    const readMembers = ({ asking }: { asking?: { onWait?: (until: number) => void } }) =>
      new Promise((go) => {
        if (wait) asking?.onWait?.(Date.now() + 60_000);
        answers.push((id) =>
          go({ events: [], folder: { ...folderOf([member(1), member(2)]), responseId: id as never } }),
        );
      });
    const draw = (tip: string) =>
      flushSync(() => root.render(h(FolderMembersProvider, { readMembers, tip, children: h(Row) } as never)));
    const rest = () => new Promise((r) => setTimeout(r, 50));
    draw("one");
    let got: string | null | undefined;
    void api!.resolveEventKey("e").then((id) => (got = id));
    await rest();
    draw("two");
    answers[0]("old");
    await rest();
    const early = got ?? null;
    answers[1]?.("new");
    await rest();
    if (wait) await api!.resolveEventKey("e");
    const said = { got: got ?? null, unread: api!.eventUnread("e"), old: api!.stateOf("old" as never)?.status ?? null };
    root.render(null);
    return { asked: answers.length, early, ...said };
  },
  /** Three groups asked for at once, the second left before its turn and asked
   *  for again: the order they were read in, and the most read at one time. */
  async turns() {
    const asked: string[] = [];
    let out = 0;
    let most = 0;
    const answers: (() => void)[] = [];
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    const folders = ["a", "b", "c"].map((id) => ({ ...folderOf([member(1), member(2)]), responseId: id as never }));
    let api: ReturnType<typeof useFolderMembers>;
    const Row = () => ((api = useFolderMembers()), null);
    const readMembers = async ({ folder }: { folder?: string }) => {
      asked.push(folder!);
      most = Math.max(most, ++out);
      await new Promise<void>((go) => answers.push(go));
      out--;
      return { events: [], folder: folders[0] } as never;
    };
    flushSync(() => root.render(h(FolderMembersProvider, { readMembers, tip: "t", children: h(Row) } as never)));
    const wait = () => new Promise((r) => setTimeout(r, 50));
    let near = true;
    folders.forEach((f, i) => api!.open(f, i === 1 ? () => near : () => true));
    near = false;
    await wait();
    answers.shift()?.();
    await wait();
    near = true;
    api!.open(folders[1], () => near);
    answers.shift()?.();
    await wait();
    answers.shift()?.();
    root.unmount();
    return { asked, most };
  },
  /** The page's pane, whose steps and jumps its strip and buttons take. */
  pane: () => above((p) => typeof p.value?.seek === "function", "[data-pane-list]").value,
  sync: (on: boolean) =>
    (above((p) => typeof p.value?.setRowStamp === "function").value!.set as (k: string, v: boolean) => void)(
      "syncTimeline",
      on,
    ),
  /** Display's "Group like events". */
  group: (on: boolean) =>
    flushSync(() =>
      (above((p) => typeof p.value?.setRowStamp === "function").value!.set as (k: string, v: boolean) => void)(
        "groupEvents",
        on,
      ),
    ),
  /** Hides or shows one kind of event, as the toolbar's filter does. */
  filter: (action: string) =>
    above((p) => typeof p.tl?.toggleHiddenAction === "function").tl!.toggleHiddenAction(action),
  mount(count: number, paged: boolean, query = "", foot = false, loose = false, odd = false, mixed = 0) {
    const t = (
      window as unknown as {
        t: {
          asked: Asked[];
          refused: string[];
          fail: boolean;
          hang: boolean;
          held: (() => void)[];
          /** Set, a group's read is answered 429 with this wait, in seconds. */
          busy?: number;
        };
      }
    ).t;
    atFoot = foot ? count : 0;
    oddTop = odd ? count : 0;
    under = mixed ? again(mixed, old[old.length - 1], 1) : null;
    const members = Array.from({ length: count }, (_, i) => member(i + 1));
    const folder = folderOf(members, under ? under.length + 1 : undefined);
    const first = folder.ordinalFirst;
    const place = {
      tip: "t",
      totalEvents: old.length + count,
      events: loose ? [...members, ...old] : old,
      plan: loose
        ? [...members, ...old].map((_, i) => ({ kind: "event" as const, ordinal: i + 1 }))
        : foot
          ? [
              { kind: "folder" as const, folder },
              ...old.map((_, i) => ({ kind: "event" as const, ordinal: count + i + 1 })),
            ]
          : [...old.map((_, i) => ({ kind: "event" as const, ordinal: i + 1 })), { kind: "folder" as const, folder }],
      firstAt: Math.min(old[0].timestamp, folder.firstAt),
      lastAt: Math.max(old[old.length - 1].timestamp, folder.lastAt),
    };
    // The group sits between other events, and a closed group whose row gives two sums follows them all.
    let top: BaseActivityEvent[] = [];
    let small: ServedFolder | null = null;
    if (under) {
      const over = again(mixed, members[count - 1], 2);
      const last = over[over.length - 1];
      top = members.slice(0, 3).map((m, i) => {
        const txHash = `0x3${hex(i + 1, 63)}`;
        const id = m.id.replaceAll(m.txHash, txHash);
        return { ...m, id, txHash, blockNumber: last.blockNumber + i + 1, timestamp: last.timestamp + i + 1 };
      });
      small = { ...folderOf(top, under.length + count + over.length + 1), responseId: "f2" as FolderResponseId };
      small.legs = [...small.legs, { ...small.legs[0], symbol: "spDAI", asset: `0x${hex(7, 40)}` }];
      const event = (from: number) => (_: unknown, i: number) => ({ kind: "event" as const, ordinal: from + i });
      Object.assign(place, {
        totalEvents: small.ordinalLast,
        events: [...under, ...over],
        plan: [
          ...under.map(event(1)),
          { kind: "folder" as const, folder },
          ...over.map(event(folder.ordinalLast + 1)),
          { kind: "folder" as const, folder: small },
        ],
        firstAt: under[0].timestamp,
        lastAt: small.lastAt,
      });
    }
    window.fetch = async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "http://dom.test/");
      if (url.pathname === "/api/spark/flows") return new Response(JSON.stringify(sample.flows), { status: 200 });
      if (url.pathname === "/api/spark/flows/series")
        return new Response(JSON.stringify(series(folder)), { status: 200 });
      if (url.pathname === "/api/spark/timeline/place") return new Response(JSON.stringify(place), { status: 200 });
      if (url.pathname !== "/api/spark/timeline/folder") {
        t.refused.push(url.pathname + url.search);
        throw new Error(`no read: ${url.pathname}`);
      }
      const q = url.searchParams;
      const ask = { folder: q.get("folder"), event: q.get("event"), cursor: q.get("cursor"), newer: q.has("newer") };
      t.asked.push(ask);
      if (t.hang) await new Promise<void>((go) => t.held.push(go));
      if (t.busy != null)
        return new Response('{"error":"Busy"}', { status: 429, headers: { "Retry-After": String(t.busy) } });
      if (t.fail) {
        t.fail = false;
        return new Response("{}", { status: 500 });
      }
      const answer = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
      if (ask.folder === "f2") return answer({ events: top, folder: small });
      if (!paged) return answer({ events: members, folder });
      // A page holds [from, to) of the members, the oldest first.
      let to = count;
      if (ask.cursor) to = ask.newer ? Math.min(count, Number(ask.cursor) + PAGE) : Number(ask.cursor);
      else if (ask.event) to = Math.min(count, members.findIndex((m) => m.id === ask.event) + PAGE / 2);
      const from = ask.cursor && ask.newer ? Number(ask.cursor) : Math.max(0, to - PAGE);
      return answer({
        events: members.slice(from, to),
        ...(ask.cursor ? {} : { folder }),
        ordinals: members.slice(from, to).map((_, i) => first + from + i),
        total: count,
        olderCursor: from > 0 ? String(from) : null,
        newerCursor: to < count ? String(to) : null,
      });
    };
    const page = h(SparkPositionView, {
      wallet,
      initialPosition: sample.positions.data[0] as never,
      seed: {
        events: old,
        cutoffBlock: null,
        opening: null,
        grouped: null,
        positionsFailed: false,
        place,
        whole: false,
        earlier: null,
        sinceZero: null,
        lastLife: null,
        tooLong: false,
      },
      fixtureChain: sample.chain as never,
      fixtureFlows: sample.flows as never,
    });
    history.replaceState(null, "", `/ethereum/spark/${wallet}${query}`);
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        h(
          AppRouterContext.Provider,
          { value: router as never },
          h(
            PathnameContext.Provider,
            { value: `/ethereum/spark/${wallet}` },
            h(
              SearchParamsContext.Provider,
              { value: new URLSearchParams(query) as never },
              h(PathParamsContext.Provider, { value: { wallet } }, page),
            ),
          ),
        ),
      ),
    );
  },
};
