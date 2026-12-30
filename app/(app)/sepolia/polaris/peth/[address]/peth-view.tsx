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

import { positionTitle } from "@/lib/shared/position-name";
import { copiedCards } from "@/components/shared/event-copy-context";
import { polarisVenues } from "@/lib/polaris/contracts";
import { readPolarisPeth } from "@/lib/api/fetch-polaris-peth";
import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { RailRouteFilterNotice } from "@/components/shared/rail-map/route-filter";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { polarisTrail } from "@/components/protocol/polaris/polaris-trail";
import { polarisOwnerMenuItems } from "@/components/protocol/polaris/polaris-owner-menu";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { CHAIN_TRUTH_DISPLAY_ITEMS, TimelineActivityHeader } from "@/components/shared/timeline-toolbar";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { boundaryFromLimit } from "@/lib/shared/timeline-boundary";
import { PETH_HEAVY, PETH_UNREAD, PolarisPethCard } from "@/components/protocol/polaris/polaris-peth-card";
import { PolarisPethPlaces, type PethPlaceEvents } from "@/components/protocol/polaris/polaris-peth-places";
import {
  pethNames,
  PETH_DROPPED_ZAP_WORDS,
  PETH_ABOVE_WATERMARK_WORDS,
  PolarisPethEventCard,
} from "@/components/protocol/polaris/polaris-peth-event-card";
import { pethRailContext } from "@/lib/polaris/peth-map-context";
import { POLARIS_VENUES } from "@/lib/polaris/asset-catalog";
import {
  PETH_DROPPED_ZAP_NOTE,
  PETH_ABOVE_WATERMARK_NOTE,
  pethAmountText,
  pethHeadlines,
  pethHeadRead,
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
  type PethHeadlines,
  type PethPinnedFetch,
} from "@/lib/polaris/peth-ledger";
import { pethSpotStrip } from "@/lib/polaris/peth-strip";
import { PETH_PLACE_NAMES } from "@/lib/polaris/peth-place-links";
import { polarisPethAccountHref } from "@/lib/polaris/routes";
import { railBoxOnWords, railBoxRouteName } from "@/lib/polaris/rail-map";
import { BOX_PARAM, boxFromParam, pethBoxTxs } from "@/lib/polaris/peth-hub";
import { polarisPethEventPage } from "@/lib/polaris/peth-explorer";
import { pethStoredAsOf } from "@/lib/polaris/peth-as-of";
import { isPethRefusal, PETH_FIRST_READ, PETH_OLDER_READ, type PethRefusal } from "@/lib/polaris/peth-page-data-shared";
import { PolarisPethHttpError, type PethLedgerRow, type PolarisPethResponse } from "@/lib/sources/api/polaris-peth";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the cards and panels it composes (DetailTopRow, PolarisPethCard, PolarisPethPlaces and the timeline's cards), which hold the receipts scopes; only counts sit outside them";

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
    items.push(
      <>
        Mints at the peg stability module (PSM) and POLAR conversions carry a valuation on their rows, which ETH out
        does not count.
      </>,
    );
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

export default function PethView({
  address,
  initial,
  eventMap = null,
}: {
  address: string;
  initial: PolarisPethResponse | PethRefusal | null;
  /** On the event page, the event's transaction on the Polaris map
   *  (ui-jobs 947), under its panel. */
  eventMap?: ReactNode;
}) {
  const deployment = usePolarisDeployment();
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
    readPolarisPeth(deployment, address, { limit: String(PETH_FIRST_READ) })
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
  }, [initial, deployment, address]);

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
        const page = await readPolarisPeth(deployment, address, {
          limit: String(PETH_OLDER_READ),
          offset: String(offset),
        });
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
    readPolarisPeth(deployment, address, { tx })
      .then((d) => {
        if (cancelled) return;
        setPinnedFetch({ tx, row: d.rows?.[0] ?? null, read: "done", note: d.tx_row_note ?? null, shape: d.shape });
      })
      .catch(() => !cancelled && setPinnedFetch({ tx, row: null, read: "failed" }));
    return () => {
      cancelled = true;
    };
  }, [data, pinnedLoaded, pinnedTx, deployment, address]);

  const rows = data?.rows;
  // The answer's protocol rows (ui-jobs 931): Swap router trades into or out of USDp, GOLDp
  // or POLAR alone, listed in chain order with no ledger figure.
  const protocolRows = data?.protocol_rows;
  const listed = useMemo(
    () => pethListedRows([rows, older, pinned ? [pinned] : []], protocolRows),
    [rows, older, pinned, protocolRows],
  );
  const rowById = useMemo(() => new Map(listed.map((r) => [pethRowId(r), r])), [listed]);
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
  // A pinned Swap router trade that shape 2 does not list: the notice says why.
  const pinnedNote = pinnedFetch && pinnedFetch.tx === pinnedTx ? pinnedFetch.note : null;

  // `?box=<key>` (ui-jobs 931, 938): a Polaris map page's link filters the
  // timeline to a route's transactions, resolved from this page's answer
  // (`pethBoxTxs`).
  const [filterTxs, setFilterTxs] = useState<string[]>([]);
  const [boxKey, setBoxKey] = useState<string | null>(null);
  const boxParamRead = useRef(false);
  useEffect(() => {
    if (onEventPage || !data || boxParamRead.current) return;
    boxParamRead.current = true;
    const box = boxFromParam(new URLSearchParams(window.location.search).get(BOX_PARAM));
    const ids = box ? pethBoxTxs(data, box, pethRailContext(deployment, address)) : [];
    if (ids.length > 0) {
      setFilterTxs(ids);
      setBoxKey(box);
    }
  }, [onEventPage, data, address]);
  const clearBox = () => {
    if (filterTxs.length === 0) return;
    setFilterTxs([]);
    setBoxKey(null);
    const url = new URL(window.location.href);
    url.searchParams.delete(BOX_PARAM);
    window.history.replaceState(window.history.state, "", url);
  };
  const boxRows = useMemo(
    () => (onEventPage || filterTxs.length === 0 ? null : new Set(filterTxs)),
    [filterTxs, onEventPage],
  );

  const events = useMemo(
    () =>
      listed.map((r) =>
        pethTimelineEvent(r, pethNames(deployment), polarisVenues(deployment.contracts), PETH_PLACE_NAMES),
      ),
    [listed],
  );
  // Filtered to a route, the timeline hides the other rows after numbering,
  // as the Place axis does: numbers, the count and the cut stay the list's.
  const hideIds = useMemo(
    () => (boxRows ? new Set(listed.map(pethRowId).filter((id) => !boxRows.has(id))) : null),
    [listed, boxRows],
  );
  const shownCount = boxRows ? listed.length - (hideIds?.size ?? 0) : listed.length;
  const total = data?.total_rows != null ? data.total_rows + (protocolRows?.length ?? 0) : listed.length;
  const olderCount = Math.max(0, total - listed.length);

  const tl = useTimelineEvents(events, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `${deployment.session}-peth-${address}`,
    protocolKey: "polaris-peth",
    olderCount,
    hideIds,
    onClearHideIds: clearBox,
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
        href: `${polarisPethAccountHref(deployment, address)}?${q}#peth-timeline`,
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
        <DetailTopRow
          session={deployment.session}
          wallet={address}
          owner={{
            wallet: address,
            pending: false,
            trail: polarisTrail(deployment, address),
            menuItems: polarisOwnerMenuItems(deployment, address, undefined, false),
          }}
          tools={false}
        />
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

  const stripAssets = pethSpotStrip(deployment, figures.spot, headBlock);

  return (
    <div className="py-8 space-y-6">
      {/* The wallet heading under Back (H13), as the Trove page draws it: the
          address is the heading, so the card leaves it out. */}
      <DetailTopRow
        session={deployment.session}
        wallet={address}
        owner={{
          wallet: address,
          pending: false,
          trail: polarisTrail(deployment, address),
          menuItems: polarisOwnerMenuItems(deployment, address, undefined, false),
        }}
        assets={stripAssets}
        tools={false}
        card
      />
      {!onEventPage && (
        <>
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
        </>
      )}
      <div id="peth-timeline" className="scroll-mt-4">
        <ChainTruthTimeline
          liveWindow={{ off: "No live row is built for this family's head yet.", standard: "S106" }}
          persistKeyPrefix="polaris-peth"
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
          notice={
            boxRows ? (
              <RailRouteFilterNotice
                shown={shownCount}
                total={shownCount}
                route={railBoxRouteName(boxKey)}
                mapName="Polaris map"
                onWords={railBoxOnWords(boxKey, "Polaris map")}
                anatomy="L13·polaris"
                onClear={clearBox}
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
          eventPage={(slot) => polarisPethEventPage(deployment, { ...slot, address, row: rowById.get(slot.event.id) })}
          renderCard={copiedCards(
            { position: () => positionTitle("Polaris", { noun: "pETH account", id: address }) },
            (event, meta) => {
              const r = rowById.get(event.id);
              if (!r) return null;
              return (
                <PolarisPethEventCard
                  row={r}
                  isLast={meta.isLast}
                  eventNumber={meta.eventNumber}
                  shape={shapeById.get(pethRowId(r))}
                />
              );
            },
          )}
        />
      </div>
      {/* The event's transaction on the map, under its panel (ui-jobs 947). */}
      {onEventPage && eventMap}
      <ProvInspectorLayer />
    </div>
  );
}
