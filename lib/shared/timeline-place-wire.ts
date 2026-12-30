// A family's place read and its groups of the whole history, between the box
// and the browser: the query sent on, the refusals passed back, and the
// answer's rows put in the wire's shape (lib/api/fetch-timeline-place.ts). A
// family gives the row builder, the folder mapper and its assets' names.
// SERVER-ONLY.

import { proxyFail, retryAfterOf, type ProxyAnswer } from "@/lib/shared/proxy-answer";
import type { SsrHop } from "@/lib/shared/listing-ssr";
import { SHAPE_RUNS_PARAM, type ServedFolder } from "@/lib/shared/timeline-folder";
import type { UpstreamFolder, UpstreamFolderMembers } from "@/lib/sources/api/timeline-folder-wire";

const PLACE_ANCHORS = ["at", "event", "ordinal"] as const;
/** What a place read leaves out, and the counts and matching days it can carry. */
const PLACE_FILTERS = ["hideActions", "from", "to", "counts", "days"] as const;

/** One place read as rails-server answers it. */
export interface UpstreamPlace<R> {
  tip: string | null;
  totalEvents: number;
  rows: (
    | { kind: "event"; ordinal: number; event: R }
    | {
        kind: "folder";
        folder: UpstreamFolder;
        /** Under a filter: how many of the group match, the matches of one that
         *  mixes, and whether some of those are left out. */
        matched?: number;
        members?: { ordinal: number; event: R }[];
        membersCut?: boolean;
      }
  )[];
  before: { events: number; firstAt: number | null };
  after: { events: number; lastAt: number | null };
  /** Absent without a filter, and from a backend that knows none. */
  matching?: { events: number; rows: number; days?: number[] };
  counts?: { action: string; assets: string[]; count: number; inSpan: number }[];
}

/** The hidden assets as the box names them, from the page's own names. */
type AssetNames = (hidden: string) => string;

/** The place at `path` (the family's `/timeline/place` on the box), or the
 *  refusal to pass on. A backend without the route answers 404 with no `code`. */
export async function readUpstreamPlace<R>(
  path: string,
  sp: URLSearchParams,
  hop: SsrHop,
  assetNames: AssetNames,
  /** Keys the family's own route takes, the same on every read. */
  extra: Record<string, string> = {},
): Promise<{ upstream: UpstreamPlace<R>; response: Response } | { refused: ProxyAnswer<never> }> {
  const wallet = sp.get("wallet");
  if (!wallet) return { refused: proxyFail(400, { error: "wallet is required" }) };
  const qs = new URLSearchParams({ wallet });
  for (const k of [...PLACE_ANCHORS, "older", "newer", ...PLACE_FILTERS]) {
    const v = sp.get(k);
    if (v != null) qs.set(k, v);
  }
  const hidden = sp.get("hideAssets");
  if (hidden) qs.set("hideAssets", assetNames(hidden));
  for (const [k, v] of Object.entries(extra)) qs.set(k, v);
  const response = await fetch(`${hop.baseUrl}${path}?${qs.toString()}`, { headers: hop.headers });
  if (response.ok) return { upstream: (await response.json()) as UpstreamPlace<R>, response };
  const body = (await response.json().catch(() => null)) as { code?: string } | null;
  if (response.status !== 404 && !body?.code)
    console.error(`Backend API error: ${response.status} ${response.statusText}`);
  return {
    refused: proxyFail(
      response.status,
      { error: `Backend error: ${response.statusText}`, ...(body?.code ? { code: body.code } : {}) },
      retryAfterOf(response),
    ),
  };
}

/** The answer's events, flat: each group's matches travel among them, in their
 *  place. */
export const placeEventRows = <R>(upstream: UpstreamPlace<R>): R[] =>
  upstream.rows.flatMap((r) => (r.kind === "event" ? [r.event] : (r.members ?? []).map((m) => m.event)));

/** `built`, the family's timeline of those events, with what puts them back
 *  among the groups. */
export function placeBody<R, T extends object>(
  upstream: UpstreamPlace<R>,
  built: T,
  names: { folder: (f: UpstreamFolder) => ServedFolder; asset: (key: string) => string },
) {
  return {
    ...built,
    totalEvents: upstream.totalEvents,
    tip: upstream.tip,
    plan: upstream.rows.map((r) =>
      r.kind === "event"
        ? { kind: "event" as const, ordinal: r.ordinal }
        : {
            kind: "folder" as const,
            folder: names.folder(r.folder),
            ...(r.matched != null ? { matched: r.matched } : {}),
            ...(r.members ? { members: r.members.map((m) => m.ordinal) } : {}),
            ...(r.membersCut ? { membersCut: true } : {}),
          },
    ),
    ...(upstream.matching
      ? {
          matching: {
            events: upstream.matching.events,
            before: upstream.before.events,
            ...(upstream.matching.days ? { days: upstream.matching.days } : {}),
          },
        }
      : {}),
    ...(upstream.counts
      ? { counts: upstream.counts.map((c) => ({ ...c, assets: [...new Set(c.assets.map(names.asset))] })) }
      : {}),
    // The history's ends, where the rows stop short of them.
    firstAt: upstream.before.firstAt,
    lastAt: upstream.after.lastAt,
  };
}

/** A group's members as the box answers a read of them: no `folder` on a page
 *  read by cursor. */
export type UpstreamFolderPage<R> = Omit<UpstreamFolderMembers<R>, "folder"> & { folder?: UpstreamFolder };

/** The query a group's open sends on: its key, the span or the whole history
 *  (`life`) it was cut from, the page of it and the timeline's filters. */
export function folderPageQuery(sp: URLSearchParams, wallet: string, assetNames: AssetNames): URLSearchParams {
  const qs = new URLSearchParams({ wallet });
  for (const k of ["event", "folder", "from", "to", "life", "hideActions", "cursor", "newer"]) {
    const v = sp.get(k);
    if (v) qs.set(k, v);
  }
  const hidden = sp.get("hideAssets");
  const assets = hidden && assetNames(hidden);
  if (assets) qs.set("hideAssets", assets);
  qs.set(SHAPE_RUNS_PARAM, "1");
  return qs;
}

/** The box's refusal of an open, passed on with its sentence and code. */
export async function folderRefusal(response: Response): Promise<ProxyAnswer<never>> {
  type Refusal = { code?: string; message?: string };
  const body = (await response.json().catch(() => null)) as (Refusal & { details?: Refusal[] }) | null;
  // A refused query names its field's fault in `details`.
  const why = body?.code ? body : body?.details?.[0];
  // Asked to wait: no statement about the folder.
  const wait = retryAfterOf(response);
  if (wait || response.status === 429) return proxyFail(response.status, { error: "Busy" }, wait);
  // Nor is a fault of the server's.
  if (response.status >= 500 && !why?.code) return proxyFail(response.status, { error: "Not read" });
  return proxyFail(response.status, {
    error: "Not found",
    code: why?.code ?? "UNKNOWN_FOLDER",
    message: why?.message ?? response.statusText,
  });
}

/** Where a page of members sits in its group; empty on a read of the group whole. */
export const folderPagePlace = <R>({
  ordinals,
  total,
  matched,
  olderCursor,
  newerCursor,
}: UpstreamFolderPage<R>): Partial<UpstreamFolderPage<R>> =>
  ordinals ? { ordinals, total, matched, olderCursor, newerCursor } : {};
