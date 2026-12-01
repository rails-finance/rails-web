"use client";

// A Polaris pETH account's page (ui-jobs 865), on the redeemer page's shell
// (app/(app)/ethereum/liquity-v2/redeemer/[address]/redeemer-view.tsx): the
// card (P1) with the address's figures, the places its pETH sits (C24·polaris)
// in the Lifetime flows slot, then the shared timeline (P3), one row per
// transaction, newest first, with the Type filter by effect and kind. Past the
// first read the timeline closes on a boundary card and the cut notice reads
// the rest on request; the card's sums cover every row. Under `event/<id>` the
// page draws one row on the shared event page (P4): the timeline alone, in its
// pinned mode.
//
// Each row's Explanation links the place its tokens went to or came from, and
// each place in the box links its rows: "N events" narrows the timeline to
// that place on the Place axis (`?hidePlaces=`, every other place hidden), on
// the page without a reload (ui-jobs 872).
//
// The answer can lack either half. While the ledger lane reads the history,
// the ledger's figures and rows are absent and the head reads stand; with no
// chain read the head figures are absent and the stored ledger stands. Each
// absent figure says which.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { EventRowLinkContext, EventRowMapContext } from "@/components/shared/event-card-menu";
import { CHAIN_TRUTH_DISPLAY_ITEMS, TimelineActivityHeader } from "@/components/shared/timeline-toolbar";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { boundaryFromLimit } from "@/lib/shared/timeline-boundary";
import { PETH_HEAVY, PETH_UNREAD, PolarisPethCard } from "@/components/protocol/polaris/polaris-peth-card";
import { PolarisPethPlaces, type PethPlaceEvents } from "@/components/protocol/polaris/polaris-peth-places";
import {
  PETH_NAMES,
  PETH_DROPPED_ZAP_WORDS,
  PETH_ABOVE_WATERMARK_WORDS,
  PETH_SPINE_KEY,
  PolarisPethEventCard,
} from "@/components/protocol/polaris/polaris-peth-event-card";
import { PolarisPethMap } from "@/components/protocol/polaris/polaris-peth-map";
import { buildPethMapFill, pethMapFillRow, pethMapLedgerBlock, pethMapNewEdge } from "@/lib/polaris/peth-map-fill";
import { pethMapContext, pethRailContext } from "@/lib/polaris/peth-map-context";
import { POLARIS_MAP_LAYOUT } from "@/lib/polaris/peth-map-layout";
import {
  hotSets,
  MAP_EDGE_PARAM,
  mapEdgesFromParam,
  mapEdgesIn,
  mapEdgesWaiting,
  mapSettleWaiting,
  mapSplitEdges,
  mapLandingClearsFilter,
  mergeFillRows,
  type MapFill,
  type MapSelection,
} from "@/lib/shared/protocol-map/types";
import { PETH, POLARIS_VENUES } from "@/lib/polaris/asset-catalog";
import {
  PETH_DROPPED_ZAP_NOTE,
  PETH_ABOVE_WATERMARK_NOTE,
  pethAmountText,
  pethHeadlines,
  pethHeadRead,
  pethKindLabel,
  pethLedgerGap,
  pethListedRows,
  pethLedgerUnchecked,
  pethScannedTo,
  pethPlaceKey,
  pethPlaceName,
  pethPlaceLoaded,
  pethPlaceView,
  pethPlaces,
  pethPinnedRead,
  pethRowId,
  pethRowShapes,
  pethTimelineEvent,
  units,
  type PethHeadlines,
  type PethPinnedFetch,
} from "@/lib/polaris/peth-ledger";
import { pethHeadProv } from "@/lib/polaris/peth-provenance";
import { PETH_PLACE_NAMES } from "@/lib/polaris/peth-place-links";
import { polarisMapHref, polarisMapTxHref, polarisPethAccountHref } from "@/lib/polaris/routes";
import { RAIL_MAP_ROW_LINK } from "@/lib/polaris/rail-map";
import { BOX_PARAM, boxFromParam, pethBoxTxs } from "@/lib/polaris/peth-hub";
import { polarisPethEventPage } from "@/lib/polaris/peth-explorer";
import { pethStoredAsOf } from "@/lib/polaris/peth-as-of";
import { isPethRefusal, PETH_FIRST_READ, PETH_OLDER_READ, type PethRefusal } from "@/lib/polaris/peth-page-data-shared";
import {
  PolarisPethHttpError,
  readPolarisPeth,
  type PethLedgerRow,
  type PolarisPethResponse,
} from "@/lib/sources/api/polaris-peth";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the cards and panels it composes (DetailTopRow, PolarisPethCard, PolarisPethPlaces, PolarisPethMap and the timeline's cards), which hold the receipts scopes; only counts sit outside them";

/** The sentence a refused address reads, by what the route said. */
export function pethRefusalText(r: PethRefusal): string {
  const said = `${r.code ?? ""} ${r.reason ?? ""}`.toLowerCase();
  if (/heavy/.test(said)) return PETH_HEAVY;
  if (/protocol|contract/.test(said))
    return "This address is a Polaris contract. Its pETH belongs to the protocol, so it has no account page.";
  return r.reason ? `The index refused this address: ${r.reason}` : "The index refused this address.";
}

const strong = (s: string) => <span className="font-semibold text-foreground">{s}</span>;

function PethExplanation({
  f,
  ledgerGap,
  headRead,
  unchecked,
}: {
  f: PethHeadlines;
  ledgerGap: "reading" | "too_heavy" | null;
  headRead: boolean;
  /** The ledger is served with its freshness unchecked. */
  unchecked: boolean;
}) {
  const eth = (raw: bigint | null) => (raw == null ? null : `${pethAmountText(raw)} ETH`);
  const items: ReactNode[] = [];
  if (f.pethHeld != null) items.push(<>This address holds {strong(`${pethAmountText(f.pethHeld)} pETH`)} now.</>);
  else items.push(<>The pETH this address holds now was not read.</>);
  if (f.atSpot != null && f.atFloor != null)
    items.push(
      <>
        That holding is worth {strong(eth(f.atSpot)!)} at spot and {strong(eth(f.atFloor)!)} at the floor. The gap is
        the downside a holder carries.
      </>,
    );
  if (ledgerGap == null) {
    if (f.ethIn != null) items.push(<>This address paid {strong(eth(f.ethIn)!)} for pETH and fpETH.</>);
    if (f.ethOut != null) items.push(<>This address received {strong(eth(f.ethOut)!)} for pETH and fpETH.</>);
    if (f.curveFees != null)
      items.push(
        <>
          The bonding curve took {strong(`${pethAmountText(f.curveFees)} pETH`)} in fees on this address&rsquo;s trades.
        </>,
      );
    items.push(<>PSM mints and POLAR conversions carry a valuation on their rows, which ETH out does not count.</>);
    items.push(<>pETH received by plain transfer counts in pETH held and in neither ETH figure.</>);
  } else if (ledgerGap === "too_heavy") {
    items.push(<>{PETH_HEAVY}</>);
  } else {
    items.push(
      <>The history of this address is still being read, so ETH in, ETH out and the fees are not stated yet.</>,
    );
  }
  if (ledgerGap == null && unchecked)
    items.push(<>The history may stop short of this address&rsquo;s latest transactions.</>);
  if (!headRead) items.push(<>{PETH_UNREAD.head}</>);
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-rb-500">
      {items.map((it, i) => (
        <li key={i}>{it}</li>
      ))}
    </ul>
  );
}

const mapNodeName = (id: string | undefined) => POLARIS_MAP_LAYOUT.nodes.find((n) => n.id === id)?.title ?? id;

/** One arrow by name, bold: "A → B". */
function ArrowName({ id }: { id: string }) {
  const e = POLARIS_MAP_LAYOUT.edges.find((x) => x.id === id);
  return (
    <span className="font-semibold text-foreground">
      {mapNodeName(e?.from)} → {mapNodeName(e?.to)}
    </span>
  );
}

/** The timeline's notice while it is filtered to arrows of the map: one by
 *  name, several by their count. `waiting`: arrows of `?map=` that only rows
 *  left to read can use, which the filter takes in once the older events load;
 *  `unused`: those of them no row uses once every row is read. */
function MapFilterNotice({
  edgeIds,
  fromMapPage = false,
  count,
  onClear,
  waiting,
  unused = [],
}: {
  edgeIds: string[];
  /** The filter came from a route on the Polaris map page (`?box=`). */
  fromMapPage?: boolean;
  count: number;
  onClear: () => void;
  waiting?: { edgeIds: string[]; newest: number; state: "idle" | "loading" | "failed"; load: () => void };
  unused?: string[];
}) {
  const w = waiting && waiting.edgeIds.length > 0 ? waiting : null;
  const newest = w ? `${w.newest.toLocaleString("en-US")} ${w.newest === 1 ? "transaction" : "transactions"}` : "";
  return (
    <p
      className="text-sm text-rb-500"
      data-map-filter={edgeIds.length > 0 ? edgeIds.join(",") : undefined}
      data-map-filter-box={fromMapPage ? "" : undefined}
      data-map-filter-waiting={w ? w.edgeIds.join(",") : undefined}
      data-map-filter-unused={unused.length > 0 ? unused.join(",") : undefined}
      data-anatomy="L13·polaris"
    >
      {fromMapPage && (
        <>
          The timeline shows the {count.toLocaleString("en-US")} {count === 1 ? "transaction" : "transactions"} of the
          Polaris map&rsquo;s route.{" "}
        </>
      )}
      {!fromMapPage && edgeIds.length > 0 && (
        <>
          The timeline shows the {count.toLocaleString("en-US")} {count === 1 ? "transaction" : "transactions"} on{" "}
          {edgeIds.length > 1 ? (
            <>{edgeIds.length.toLocaleString("en-US")} of the map&rsquo;s arrows. </>
          ) : (
            <>
              the map&rsquo;s <ArrowName id={edgeIds[0]} /> arrow.{" "}
            </>
          )}
        </>
      )}
      {w && (
        <>
          {w.edgeIds.length > 1 ? (
            <>
              {w.edgeIds.length.toLocaleString("en-US")} {edgeIds.length > 0 ? "more " : ""}of the map&rsquo;s arrows
              are not used in the newest {newest}.{" "}
            </>
          ) : (
            <>
              The map&rsquo;s <ArrowName id={w.edgeIds[0]} /> arrow is not used in the newest {newest}.{" "}
            </>
          )}
          {w.state === "loading" ? (
            <>Loading the older events… </>
          ) : (
            <>
              {w.state === "failed" && <>The older events did not load. </>}
              <button type="button" className={`${INLINE_LINK} cursor-pointer`} onClick={w.load}>
                {w.state === "failed" ? "Try again" : "Load the older events"}
              </button>{" "}
              to see {w.edgeIds.length > 1 ? "their" : "its"} transactions.{" "}
            </>
          )}
        </>
      )}
      {unused.length > 1 ? (
        <>
          {unused.length.toLocaleString("en-US")} {edgeIds.length > 0 ? "more " : ""}of the map&rsquo;s arrows are not
          used by this address.{" "}
        </>
      ) : unused.length === 1 ? (
        <>
          The map&rsquo;s <ArrowName id={unused[0]} /> arrow is not used by this address.{" "}
        </>
      ) : null}
      <button type="button" className={`${INLINE_LINK} cursor-pointer`} onClick={onClear}>
        Clear filter
      </button>
    </p>
  );
}

/** The url's `?map=`, set to the arrows given, or dropped with none. */
function writeMapParam(ids: string[]) {
  const url = new URL(window.location.href);
  if (ids.length > 0) url.searchParams.set(MAP_EDGE_PARAM, ids.join(","));
  else url.searchParams.delete(MAP_EDGE_PARAM);
  window.history.replaceState(window.history.state, "", url);
}

export default function PethView({
  address,
  initial,
  mapFill,
  handAddedPlaces,
}: {
  address: string;
  initial: PolarisPethResponse | PethRefusal | null;
  /** The map's fill, summed on the server (ui-jobs 873). */
  mapFill?: MapFill | null;
  /** DEV ONLY: rows whose places were added by hand. */
  handAddedPlaces?: string[] | null;
}) {
  const [data, setData] = useState<PolarisPethResponse | null>(isPethRefusal(initial) ? null : initial);
  const [refused, setRefused] = useState<PethRefusal | null>(isPethRefusal(initial) ? initial : null);
  const [failed, setFailed] = useState(false);
  // The route answers 404 (no active deployment) or 503 (a deployment column
  // missing) where the deployment is not set up for this page: a reload does
  // not change that.
  const [notSetUp, setNotSetUp] = useState(false);
  const pinnedId = useParams<{ eventId?: string }>()?.eventId;
  const onEventPage = pinnedId != null;

  useEffect(() => {
    if (initial) return;
    let cancelled = false;
    readPolarisPeth(address, { limit: String(PETH_FIRST_READ) })
      .then((d) => !cancelled && setData(d))
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof PolarisPethHttpError && (err.status === 404 || err.status === 503)) setNotSetUp(true);
        else if (err instanceof PolarisPethHttpError && err.status >= 400 && err.status < 500)
          setRefused({ refused: true, status: err.status, reason: err.reason, code: err.code });
        else setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [initial, address]);

  // The rows past the first read, on the cut notice's "Load the older
  // events": pages of PETH_OLDER_READ (the route's most), newest first, read
  // on while a page comes back full. A row landing meanwhile shifts the pages
  // down, so a page can repeat a row; the list keeps each transaction once.
  const [older, setOlder] = useState<PethLedgerRow[]>([]);
  // Each older page with its answer's shape, for the rows' flank words.
  const [olderPages, setOlderPages] = useState<{ rows: PethLedgerRow[]; shape?: 2 }[]>([]);
  const [olderRead, setOlderRead] = useState<"idle" | "loading" | "failed">("idle");
  const reading = useRef(false);
  const loadRest = async () => {
    if (!data?.rows || reading.current) return;
    reading.current = true;
    setOlderRead("loading");
    const got: PethLedgerRow[] = [];
    const pages: { rows: PethLedgerRow[]; shape?: 2 }[] = [];
    try {
      // The offsets count the first page's rows. While the api deploys, a
      // page can come back in the other shape (ui-jobs 881), whose ledger
      // lists more or fewer rows, so older rows can be skipped or repeated at
      // the offsets until a reload.
      for (let offset = data.rows.length; ; offset += PETH_OLDER_READ) {
        const page = await readPolarisPeth(address, { limit: String(PETH_OLDER_READ), offset: String(offset) });
        got.push(...(page.rows ?? []));
        pages.push({ rows: page.rows ?? [], shape: page.shape });
        if ((page.rows ?? []).length < PETH_OLDER_READ) break;
      }
      setOlder(got);
      setOlderPages(pages);
      setOlderRead("idle");
    } catch {
      setOlderRead("failed");
    } finally {
      reading.current = false;
    }
  };

  // The event page's row where the reads above do not hold it (past the
  // first read, or an address too heavy to list): read alone by `tx`. While
  // it runs the timeline draws a skeleton; a failed read says so; a read
  // with no row leaves the not-found notice.
  // The read is kept with its tx: a read for the last pinned event answers
  // nothing for the next, so its notice never draws for one render.
  const [pinnedFetch, setPinnedFetch] = useState<PethPinnedFetch | null>(null);
  const pinnedTx = pinnedId ? decodeURIComponent(pinnedId).toLowerCase() : null;
  const pinned = pinnedFetch && pinnedFetch.tx === pinnedTx ? pinnedFetch.row : null;
  const pinnedLoaded =
    pinnedTx == null ||
    [...(data?.rows ?? []), ...(data?.protocol_rows ?? []), ...older].some((r) => pethRowId(r) === pinnedTx);
  useEffect(() => {
    if (!data || pinnedLoaded || !pinnedTx || !/^0x[0-9a-f]{64}$/.test(pinnedTx)) return;
    let cancelled = false;
    const tx = pinnedTx;
    setPinnedFetch({ tx, row: null, read: "loading" });
    readPolarisPeth(address, { tx })
      .then((d) => {
        if (cancelled) return;
        setPinnedFetch({ tx, row: d.rows?.[0] ?? null, read: "done", note: d.tx_row_note ?? null, shape: d.shape });
      })
      .catch(() => !cancelled && setPinnedFetch({ tx, row: null, read: "failed" }));
    return () => {
      cancelled = true;
    };
  }, [data, pinnedLoaded, pinnedTx, address]);

  const rows = data?.rows;
  // The answer's protocol rows (ui-jobs 931): zaps into or out of USDp, GOLDp
  // or POLAR alone, listed in chain order with no ledger figure.
  const protocolRows = data?.protocol_rows;
  const listed = useMemo(
    () => pethListedRows([rows, older, pinned ? [pinned] : []], protocolRows),
    [rows, older, pinned, protocolRows],
  );
  const rowById = useMemo(() => new Map(listed.map((r) => [pethRowId(r), r])), [listed]);
  // The transactions the Polaris map page reads (its rows and protocol rows,
  // the first read's): each row of one links to that transaction's map
  // (ui-jobs 940). An older row is not on the map, so it has no link.
  const mapTxs = useMemo(
    () => new Set([...(data?.rows ?? []), ...(data?.protocol_rows ?? [])].map((r) => r.tx_hash.toLowerCase())),
    [data],
  );
  // Each row's shape from its own answer (ui-jobs 881), in the list's order.
  const pinnedShape = pinnedFetch && pinnedFetch.tx === pinnedTx ? pinnedFetch.shape : undefined;
  const shapeById = useMemo(
    () =>
      pethRowShapes([
        { rows: [...(rows ?? []), ...(protocolRows ?? [])], shape: data?.shape },
        ...olderPages,
        { rows: pinned ? [pinned] : [], shape: pinnedShape },
      ]),
    [rows, protocolRows, data?.shape, olderPages, pinned, pinnedShape],
  );
  // A pinned zap that shape 2 does not list: the notice says why.
  const pinnedNote = pinnedFetch && pinnedFetch.tx === pinnedTx ? pinnedFetch.note : null;

  // The map (ui-jobs 873): the server's fill, or the same builder over the
  // client's read where the server read did not answer. Rows read past the
  // first name their edges through the same function, so the map lights them.
  const mapCtx = useMemo(() => pethMapContext(address), [address]);
  const baseFill = useMemo(() => mapFill ?? (data ? buildPethMapFill(data, mapCtx) : null), [mapFill, data, mapCtx]);
  const fill = useMemo(() => {
    // Rows read later name their edges by the same rule: none while the
    // server sends no places.
    // mergeFillRows recounts the rows and each arrow's count over them. Each
    // row reads by its own answer's shape (ui-jobs 881).
    if (!baseFill || older.length === 0 || baseFill.edgesUnknown) return baseFill;
    return mergeFillRows(
      baseFill,
      older.map((r) => pethMapFillRow(r, mapCtx, shapeById.get(pethRowId(r)))),
      pethMapNewEdge(mapCtx, pethMapLedgerBlock(data)),
    );
  }, [baseFill, older, mapCtx, data, shapeById]);
  const [selection, setSelection] = useState<MapSelection>(null);
  // Each "Show on the map" turned on, which opens a collapsed map.
  const [mapAsks, setMapAsks] = useState(0);
  // The arrows the timeline is filtered to: one from the map, several from
  // the explanation's "more steps" line.
  const [filterEdges, setFilterEdges] = useState<string[]>([]);
  // Arrows of `?map=` that only rows left to read can use: kept in the url
  // and the notice until the older events load (on the notice's button or
  // the cut notice's), then filtered to.
  const [waitingEdges, setWaitingEdges] = useState<string[]>([]);
  // Waiting arrows no row uses once every row is read: the notice says so
  // until Clear filter or Clear all, and `?map=` drops them.
  const [unusedEdges, setUnusedEdges] = useState<string[]>([]);
  // `?map=<arrow>[,<arrow>…]` applies once, and only for arrows this address
  // used: those the first read has, and those `mapEdgesWaiting` keeps.
  const mapParamRead = useRef(false);
  // `?box=<key>` (ui-jobs 931, 938): a Polaris map page's link filters the
  // timeline to a route's transactions, resolved from this page's answer
  // (`pethBoxTxs`), beside any `?map=` arrows.
  const [filterTxs, setFilterTxs] = useState<string[]>([]);
  const boxParamRead = useRef(false);
  useEffect(() => {
    if (onEventPage || !data || boxParamRead.current) return;
    boxParamRead.current = true;
    const box = boxFromParam(new URLSearchParams(window.location.search).get(BOX_PARAM));
    const ids = box ? pethBoxTxs(data, box, pethRailContext(address)) : [];
    if (ids.length > 0) setFilterTxs(ids);
  }, [onEventPage, data, address]);
  useEffect(() => {
    if (onEventPage || !baseFill || mapParamRead.current) return;
    mapParamRead.current = true;
    const raw = new URLSearchParams(window.location.search).get(MAP_EDGE_PARAM);
    const ids = mapEdgesFromParam(raw, baseFill);
    const waits = mapEdgesWaiting(raw, POLARIS_MAP_LAYOUT, baseFill);
    if (ids.length > 0) setFilterEdges(ids);
    if (waits.length > 0) setWaitingEdges(waits);
    if (ids.length === 1 && waits.length === 0) setSelection({ type: "edge", id: ids[0] });
  }, [onEventPage, baseFill]);
  // Once the older rows merge, each waiting arrow the fill now has joins the
  // filter; with every row read, the rest are stated as unused and dropped
  // from the url (`mapSettleWaiting`).
  useEffect(() => {
    if (onEventPage || !fill || waitingEdges.length === 0 || olderRead === "loading") return;
    // An arrow is stated unused only once the fill counts every row: a read
    // that skipped rows (the offsets across 881's shapes) keeps it waiting.
    const { join, wait, unused } = mapSettleWaiting(waitingEdges, fill);
    if (join.length === 0 && unused.length === 0) return;
    setWaitingEdges(wait);
    if (unused.length > 0) setUnusedEdges((u) => [...u, ...unused.filter((id) => !u.includes(id))]);
    const ids = [...filterEdges, ...join.filter((id) => !filterEdges.includes(id))];
    setFilterEdges(ids);
    if (ids.length === 1) setSelection({ type: "edge", id: ids[0] });
    writeMapParam([...ids, ...wait]);
  }, [onEventPage, fill, waitingEdges, filterEdges, olderRead]);
  // The explanation's times land on their event in place, as `?at=` does on
  // load; a map filter that hides the event is cleared first.
  const [landAt, setLandAt] = useState<{ id: string; seq: number } | null>(null);
  const landOn = (id: string) => {
    if (mapLandingClearsFilter(id, hideIds)) {
      applyFilter(null);
      setSelection(null);
    }
    setLandAt((l) => ({ id, seq: (l?.seq ?? 0) + 1 }));
  };
  const applyFilter = (edgeIds: string[] | null) => {
    const ids = edgeIds ?? [];
    // A new filter from the map, or a clear, drops the map page's hashes.
    if (filterTxs.length > 0) {
      setFilterTxs([]);
      const url = new URL(window.location.href);
      url.searchParams.delete(BOX_PARAM);
      window.history.replaceState(window.history.state, "", url);
    }
    // Under server totals an arrow can stand with none of its rows read yet:
    // it waits for the older events, as a `?map=` arrow does (`mapSplitEdges`).
    const { now, wait } = fill ? mapSplitEdges(ids, fill) : { now: ids, wait: [] };
    setFilterEdges(now);
    setWaitingEdges(wait);
    setUnusedEdges([]);
    if (ids.length === 1) setSelection({ type: "edge", id: ids[0] });
    writeMapParam([...now, ...wait]);
    if (ids.length > 0)
      document.getElementById("peth-timeline")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const hot = useMemo(() => (fill ? hotSets(POLARIS_MAP_LAYOUT, fill, selection) : null), [fill, selection]);
  const edgeRows = useMemo(() => {
    if (onEventPage) return null;
    const byEdge =
      fill && filterEdges.length > 0 && !fill.edgesUnknown
        ? fill.rows.filter((r) => r.edgeIds.some((id) => filterEdges.includes(id))).map((r) => r.id)
        : null;
    if (byEdge == null && filterTxs.length === 0) return null;
    return new Set([...(byEdge ?? []), ...filterTxs]);
  }, [fill, filterEdges, filterTxs, onEventPage]);
  const rowLabel = (id: string) => {
    const r = rowById.get(id);
    return r ? pethKindLabel(r.kind) : null;
  };

  const events = useMemo(
    () => listed.map((r) => pethTimelineEvent(r, PETH_NAMES, POLARIS_VENUES, PETH_PLACE_NAMES)),
    [listed],
  );
  // Filtered to an arrow, the timeline hides the other rows after numbering,
  // as the Place axis does: numbers, the count and the cut stay the list's.
  // While only arrows of `?map=` wait for the older rows, or are stated as
  // unused, an empty set: it hides nothing, and the toolbar's Clear all
  // clears them.
  const hideIds = useMemo(
    () =>
      edgeRows
        ? new Set(listed.map(pethRowId).filter((id) => !edgeRows.has(id)))
        : (waitingEdges.length > 0 || unusedEdges.length > 0) && !onEventPage
          ? new Set<string>()
          : null,
    [listed, edgeRows, waitingEdges.length, unusedEdges.length, onEventPage],
  );
  const shownCount = edgeRows ? listed.length - (hideIds?.size ?? 0) : listed.length;
  const total = data?.total_rows != null ? data.total_rows + (protocolRows?.length ?? 0) : listed.length;
  const olderCount = Math.max(0, total - listed.length);

  const tl = useTimelineEvents(events, {
    storageKey: `polaris-peth-${address}`,
    protocolKey: "polaris-peth",
    olderCount,
    hideIds,
    onClearHideIds: () => {
      applyFilter(null);
      setSelection(null);
    },
  });
  const boundary = useMemo(() => {
    const oldest = tl.sortedEvents[0];
    if (olderCount === 0 || !oldest) return null;
    return boundaryFromLimit({
      total,
      listed: listed.length,
      cutBlock: oldest.blockNumber,
      cutAt: oldest.timestamp,
      state: null,
    });
  }, [olderCount, total, listed.length, tl.sortedEvents]);

  // A place's "N events": its rows over the whole ledger, and the timeline
  // narrowed to it by hiding every other place of the whole ledger and the
  // rows with none (pethPlaceView). A place with rows past those loaded
  // reads the older events first; the cut notice shows the read.
  const placeCounts = data?.place_counts;
  const hidePlacesExactly = tl.hidePlacesExactly;
  const loadRestRef = useRef(loadRest);
  loadRestRef.current = loadRest;
  const placeEvents = useMemo<PethPlaceEvents>(
    () => (match) => {
      const hit = placeCounts?.find((c) => match(c.place));
      if (!hit) return null;
      const key = pethPlaceKey(hit.place);
      // Ledger rows against the route's counts; the protocol rows listed at
      // the place join the stated count.
      const at = pethPlaceLoaded(listed, key);
      const view = pethPlaceView(placeCounts ?? [], key, at.ledger, at.protocol);
      if (!view) return null;
      const q = new URLSearchParams({ hidePlaces: view.hide.join(",") }).toString();
      return {
        rows: view.rows,
        name: pethPlaceName(hit.place, PETH_PLACE_NAMES),
        href: `${polarisPethAccountHref(address)}?${q}#peth-timeline`,
        show: () => {
          hidePlacesExactly(view.hide);
          if (view.needsOlder) void loadRestRef.current();
          document.getElementById("peth-timeline")?.scrollIntoView({ block: "start" });
        },
      };
    },
    [placeCounts, listed, hidePlacesExactly, address],
  );

  const figures = useMemo(() => (data ? pethHeadlines(data) : null), [data]);
  const places = useMemo(() => (data ? pethPlaces(data) : null), [data]);

  if (refused)
    return (
      <div className="py-8 space-y-6">
        <DetailTopRow session="polaris" wallet={address} owner={{ wallet: address, pending: false }} tools={false} />
        <p className="text-sm text-rb-500" data-peth-refused={refused.code ?? refused.status}>
          {pethRefusalText(refused)}
        </p>
      </div>
    );
  if (notSetUp)
    return (
      <div className="py-8 text-sm text-rb-500" data-peth-not-set-up="">
        Polaris on Sepolia is not set up for pETH accounts yet.
      </div>
    );
  if (!data && !failed) return <DetailBodySkeleton />;
  if (!data || !figures || !places)
    return (
      <div className="py-8 text-sm text-rb-500">The index did not answer for this address. Reload to try again.</div>
    );

  const ledgerGap = pethLedgerGap(data);
  const headRead = pethHeadRead(data);
  const headBlock = data.head?.block ?? null;
  const scannedTo = pethScannedTo(data);
  const unchecked = pethLedgerUnchecked(data);
  const newest = listed.length > 0 ? Number(listed[listed.length - 1].block_timestamp ?? 0) : null;
  const firstAt = olderCount === 0 && listed.length > 0 ? Number(listed[0].block_timestamp ?? 0) : null;

  const spot = figures.spot != null ? units(figures.spot) : null;
  const stripAssets: LatestPriceAsset[] =
    spot != null && spot > 0
      ? [
          {
            symbol: PETH.symbol,
            address: PETH.address,
            price: spot,
            unit: "ETH",
            label: `${PETH.symbol} at spot`,
            triggerLabel: PETH.symbol,
            info: pethHeadProv("spot", headBlock),
          },
        ]
      : [];

  return (
    <div className="py-8 space-y-6">
      {/* The wallet heading under Back (H13), as the Trove page draws it: the
          address is the heading, so the card leaves it out. */}
      <DetailTopRow
        session="polaris"
        wallet={address}
        owner={{ wallet: address, pending: false }}
        assets={stripAssets}
        tools={false}
        card
      />
      {!onEventPage && (
        <>
          <p className="text-sm" data-peth-map-page-link="" data-anatomy="O12.2·polaris">
            <a
              href={polarisMapHref(address)}
              className={INLINE_LINK}
              aria-label="Polaris map: how this address used Polaris"
            >
              Polaris map →
            </a>
          </p>
          <PolarisPethCard
            address={address}
            figures={figures}
            ledgerGap={ledgerGap}
            headRead={headRead}
            scannedTo={scannedTo}
            unchecked={unchecked}
            headBlock={headBlock}
            lastAt={newest}
            explanation={
              <PethExplanation f={figures} ledgerGap={ledgerGap} headRead={headRead} unchecked={unchecked} />
            }
          />
          <PolarisPethPlaces
            places={places}
            headRead={headRead}
            headBlock={headBlock}
            storedAsOf={pethStoredAsOf(data)}
            events={placeEvents}
          />
          {fill && (
            <PolarisPethMap
              address={address}
              fill={fill}
              ledgerGap={ledgerGap}
              selection={selection}
              onSelect={setSelection}
              onFilter={(edgeId) => applyFilter([edgeId])}
              onAt={landOn}
              // Any edge the page's fill has, older rows' included.
              onEdges={(ids) => applyFilter(mapEdgesIn(ids, fill))}
              rowLabel={rowLabel}
              handAddedPlaces={handAddedPlaces}
              openAsks={mapAsks}
            />
          )}
        </>
      )}
      <div id="peth-timeline" className="scroll-mt-4">
        <ChainTruthTimeline
          persistKeyPrefix="polaris-peth"
          // The flanks' words follow the answer's shape (ui-jobs 881): the key
          // row, one per page, follows the first answer; each row below, its own.
          spineKey={data?.shape === 2 ? PETH_SPINE_KEY : undefined}
          pinnedNotFound={
            pinnedNote === PETH_DROPPED_ZAP_NOTE
              ? PETH_DROPPED_ZAP_WORDS
              : pinnedNote === PETH_ABOVE_WATERMARK_NOTE
                ? PETH_ABOVE_WATERMARK_WORDS
                : undefined
          }
          pinnedRead={pethPinnedRead(pinnedFetch, pinnedTx, pinnedLoaded)}
          closed={false}
          tl={tl}
          boundary={boundary}
          loadOlder={olderCount > 0 ? { state: olderRead, load: () => void loadRest() } : undefined}
          landAt={landAt}
          notice={
            ((filterEdges.length > 0 || filterTxs.length > 0) && edgeRows) ||
            ((waitingEdges.length > 0 || unusedEdges.length > 0) && !onEventPage) ? (
              <MapFilterNotice
                edgeIds={edgeRows ? filterEdges : []}
                fromMapPage={edgeRows != null && filterTxs.length > 0}
                count={shownCount}
                onClear={() => applyFilter(null)}
                waiting={{
                  edgeIds: waitingEdges,
                  newest: listed.length,
                  state: olderRead,
                  load: () => void loadRest(),
                }}
                unused={unusedEdges}
              />
            ) : undefined
          }
          displayItems={CHAIN_TRUTH_DISPLAY_ITEMS}
          emptyLabel={
            ledgerGap === "too_heavy"
              ? PETH_HEAVY
              : ledgerGap === "reading"
                ? "The history of this address is still being read"
                : "No pETH, fpETH or vpETH transactions recorded for this address"
          }
          toolbarLeading={
            <TimelineActivityHeader events={events} closed={false} firstAt={firstAt} tenurePending={firstAt == null} />
          }
          eventPage={(slot) => polarisPethEventPage({ ...slot, address, row: rowById.get(slot.event.id) })}
          renderCard={(event, meta) => {
            const r = rowById.get(event.id);
            if (!r) return null;
            const plain = (
              <PolarisPethEventCard
                row={r}
                isLast={meta.isLast}
                eventNumber={meta.eventNumber}
                shape={shapeById.get(pethRowId(r))}
              />
            );
            // "Show on the Polaris map" in the row's ⋮: the map page drawn
            // for this transaction.
            const card = mapTxs.has(r.tx_hash.toLowerCase()) ? (
              <EventRowLinkContext.Provider
                value={{ ...RAIL_MAP_ROW_LINK, href: polarisMapTxHref(address, r.tx_hash) }}
              >
                {plain}
              </EventRowLinkContext.Provider>
            ) : (
              plain
            );
            if (onEventPage || !fill || fill.edgesUnknown) return card;
            // A click on a row selects it on the map (ui-jobs 873), and a
            // selection on the map marks its rows here. A click on a link or
            // a button inside the card belongs to the card. "Show on the map"
            // in the row's ⋮ is its keyboard control (ui-jobs 887).
            const lit = hot?.any === true && hot.rows.has(event.id);
            const chosen = selection?.type === "row" && selection.id === event.id;
            const select = () => setSelection({ type: "row", id: event.id });
            return (
              <EventRowMapContext.Provider
                value={{
                  kind: pethKindLabel(r.kind),
                  checked: chosen,
                  toggle: () => {
                    setSelection(chosen ? null : { type: "row", id: event.id });
                    if (!chosen) setMapAsks((n) => n + 1);
                  },
                }}
              >
                <div
                  className={`rounded-xl ${lit ? "ring-2 ring-[var(--focus-ring)]" : ""}`}
                  data-map-row={event.id}
                  data-map-lit={lit ? "" : undefined}
                  data-anatomy="L12·polaris"
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("a, button")) return;
                    select();
                  }}
                >
                  {card}
                </div>
              </EventRowMapContext.Provider>
            );
          }}
        />
      </div>
      <ProvInspectorLayer />
    </div>
  );
}
