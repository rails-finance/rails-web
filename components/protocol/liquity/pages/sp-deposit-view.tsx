"use client";

// A Stability Pool deposit's reads, for the shared position page
// (../sp-position-page.tsx). The server hands the position row and its newest
// events; the browser reads the pool's getters at head for an open deposit, what
// each liquidation did to it, and the rest of a long history. One view for
// Liquity V2 and its forks: a page differs by its deployment
// (lib/liquity-v2/sp-deployment.ts).

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { FlowHuesContext, PAID_IN_HUES } from "@/components/shared/lifetime-flows-tip";
import { FlowsStoreContext, useFlowFocusRoot, useFlowFocusValue } from "@/components/shared/flow-focus-context";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { DetailMenu } from "@/components/shared/position-card";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import { RailRouteFilterNotice, useRailRouteFilter } from "@/components/shared/rail-map/route-filter";
import { LIQUITY_V2_MAP_TITLE } from "@/components/protocol/liquity/liquity-v2-trail";
import { SpDepositFirstView } from "@/components/protocol/liquity/sp-first-view";
import { SpDepositPositionPage } from "@/components/protocol/liquity/sp-position-page";
import { SpLiquidationsUnread } from "@/components/protocol/liquity/sp-liquidations-unread";
import { SpOpenStretchLiquidations } from "@/components/protocol/liquity/sp-liquidations";
import { LiquityV2DepositSinceTouchRow } from "@/components/protocol/liquity/sp-since-touch";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { fetchLiquityV2DepositChain, type LiquityV2DepositChain } from "@/lib/api/fetch-liquity-v2-sp-chain";
import { sboldDepositorVault } from "@/lib/liquity-v2/sbold";
import { RAIL_BOX_PARAM, RAIL_BY_PARAM } from "@/lib/liquity-v2/rail-map";
import { spDepositHref, spPoolOf, type SpDeployment } from "@/lib/liquity-v2/sp-deployment";
import { spFirstViewWords } from "@/lib/liquity-v2/sp-first-view-words";
import { spDepositFlows, spDepositFlowsFromDays } from "@/lib/liquity-v2/sp-flow-timelines";
import { depositLife } from "@/lib/liquity-v2/sp-life";
import {
  spBranchCheck,
  spLiquidationNotes,
  spLiquidationsMiss,
  spNotesOnRows,
  statedWithdrawalBlock,
  type SpLiquidationsRead,
} from "@/lib/liquity-v2/sp-liquidations";
import { depositLifetime, depositNow, depositNowFromChain, priceUnits } from "@/lib/liquity-v2/sp-math";
import type { SpPageFixture } from "@/lib/liquity-v2/sp-page-fixture";
import { spFeedProv } from "@/lib/liquity-v2/sp-provenance";
import { SP_FIRST_READ, SP_WHOLE_LIFE_READ, spMoved, spTimelineEvent } from "@/lib/liquity-v2/sp-timeline-events";
import { liquityV2SpSizeDims } from "@/lib/liquity-v2/timeline-size";
import { boldPriceReason, boldStripAsset, useBoldPrice } from "@/lib/liquity-v2/use-bold-price";
import { Prov } from "@/components/shared/provenance";
import { useBranchShutdown } from "@/hooks/useBranchShutdown";
import { liquityFamilyTerms } from "@/lib/liquity/ltv";
import {
  recordedShutdown,
  shutdownDateProv,
  shutdownDay,
  withdrawalDateProv,
  type BranchShutdownState,
} from "@/lib/shared/liquity-family-shutdown";
import { positionExports } from "@/lib/shared/position-exports";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { boundaryFromLimit } from "@/lib/shared/timeline-boundary";
import {
  readLiquityV2Sp,
  type LiquityV2DepositDay,
  type LiquityV2DepositDaysResponse,
  type LiquityV2DepositEventRow,
  type LiquityV2DepositLiquidationsResponse,
  type LiquityV2DepositTimelineResponse,
} from "@/lib/sources/api/liquity-v2-sp";

// check:prov reads this.
const PROV_EXEMPT =
  "composition only: the overview, the timeline's cards and the flows panel each hold the receipts scope their figures draw in";

const NO_FOCUS: never[] = [];

/** The second side's hue for the parts drawn from CSS: it is paid in, so violet. */
const PAID_IN_VARS = {
  "--flow-debt": PAID_IN_HUES.debt.solid,
  "--flow-debt-label": "var(--color-violet-700)",
  display: "contents",
} as CSSProperties;

export function SpDepositView({
  dep,
  branch,
  depositor,
  initial,
  nowSec,
  fixture = null,
  routeTxs = null,
  routeName = null,
}: {
  dep: SpDeployment;
  /** The branch symbol, as the routes key it. */
  branch: string;
  depositor: string;
  initial: LiquityV2DepositTimelineResponse<string> | null;
  /** The page's clock, unix seconds: the server's, or the fixture's. */
  nowSec: number;
  /** A fixture's answers to the browser's reads, which it makes none of. */
  fixture?: SpPageFixture | null;
  /** A Liquity V2 map route's transactions, which the timeline is filtered to. */
  routeTxs?: string[] | null;
  routeName?: string | null;
}) {
  const coll = spPoolOf(dep, branch);
  const S = dep.stable.symbol;
  const w = spFirstViewWords(S, branch);
  const v2 = dep.id === "liquity-v2";
  const [data, setData] = useState(initial);
  const [failed, setFailed] = useState(false);
  const boldPrice = useBoldPrice(!v2 || data?.position?.status === "closed" ? null : undefined);
  const shutdown = useBranchShutdown(dep.id, branch, !v2);

  const read = useCallback(
    <T,>(route: Parameters<typeof readLiquityV2Sp>[0], params: Record<string, string> = {}) =>
      readLiquityV2Sp<T>(route, { collateralType: branch, wallet: depositor, ...params }, { api: dep.api }),
    [branch, depositor, dep.api],
  );

  // The index's rows, where the server's read did not answer.
  useEffect(() => {
    if (initial || fixture) return;
    let live = true;
    read<LiquityV2DepositTimelineResponse<string>>("stability-pool/timeline", {
      order: "desc",
      limit: String(SP_FIRST_READ),
    })
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [initial, fixture, read]);

  const row = data?.position ?? null;
  const open = row?.status === "open";
  const total = data?.totalEvents ?? 0;

  // The pool's getters at head.
  const [chain, setChain] = useState<LiquityV2DepositChain | null>(fixture?.chain ?? null);
  const [chainSettled, setChainSettled] = useState(fixture != null);
  useEffect(() => {
    if (fixture || !open) return;
    let live = true;
    fetchLiquityV2DepositChain(branch, depositor, dep)
      .then((c) => live && !c.chainStale && setChain(c))
      .catch(() => undefined)
      .finally(() => live && setChainSettled(true));
    return () => {
      live = false;
    };
  }, [fixture, open, branch, depositor, dep]);
  const chainPending = open && !chainSettled;

  // What each liquidation did to the deposit.
  const [liq, setLiq] = useState<LiquityV2DepositLiquidationsResponse<string> | null>(fixture?.liquidations ?? null);
  const [liqState, setLiqState] = useState<SpLiquidationsRead>(
    fixture ? (fixture.liquidations ? "done" : "failed") : "reading",
  );
  const [liqTries, setLiqTries] = useState(0);
  useEffect(() => {
    if (fixture) return;
    let live = true;
    read<LiquityV2DepositLiquidationsResponse<string>>("stability-pool/liquidations")
      .then((d) => {
        if (!live) return;
        if (!Array.isArray(d?.stretches)) return setLiqState("failed");
        setLiq(d);
        setLiqState("done");
      })
      .catch((e) => live && setLiqState(spLiquidationsMiss(e)));
    return () => {
      live = false;
    };
  }, [fixture, read, liqTries]);

  // The whole life: the first read where it held every row, else one longer
  // read, or past SP_WHOLE_LIFE_READ the day rows.
  const firstRows = data?.rows;
  const firstWhole = firstRows != null && firstRows.length >= total;
  const [lifeRows, setLifeRows] = useState<LiquityV2DepositEventRow<string>[] | null>(null);
  const [lifeDays, setLifeDays] = useState<LiquityV2DepositDay[] | null>(null);
  const [lifeRead, setLifeRead] = useState<FlowsRead>("reading");
  // One read under way at a time; one that failed can be made again.
  const life = useRef<Promise<LiquityV2DepositEventRow<string>[]> | null>(null);
  const readLife = useCallback(() => {
    life.current ??= read<LiquityV2DepositTimelineResponse<string>>("stability-pool/timeline", {
      order: "asc",
      limit: String(SP_WHOLE_LIFE_READ),
    }).then(
      (d) => d.rows,
      (e) => {
        life.current = null;
        throw e;
      },
    );
    return life.current;
  }, [read]);
  useEffect(() => {
    if (fixture || firstRows == null || firstWhole) return;
    let live = true;
    const settle = <T,>(p: Promise<T>, take: (d: T) => void) =>
      p
        .then((d) => {
          if (!live) return;
          take(d);
          setLifeRead("done");
        })
        .catch(() => live && setLifeRead("failed"));
    if (total > SP_WHOLE_LIFE_READ)
      void settle(read<LiquityV2DepositDaysResponse<string>>("stability-pool/flows/daily"), (d) => setLifeDays(d.days));
    else void settle(readLife(), setLifeRows);
    return () => {
      live = false;
    };
  }, [fixture, firstRows, firstWhole, total, read, readLife]);
  const wholeAsc = useMemo(
    () => (firstWhole && firstRows ? [...firstRows].reverse() : lifeRows),
    [firstWhole, firstRows, lifeRows],
  );
  const listed = useMemo(() => wholeAsc ?? (firstRows ? [...firstRows].reverse() : []), [wholeAsc, firstRows]);
  const lifePending = !firstWhole && total <= SP_WHOLE_LIFE_READ && lifeRows == null && lifeRead === "reading";
  const rowById = useMemo(() => new Map(listed.map((r) => [r.event_key, r])), [listed]);
  const events = useMemo(() => listed.map((r) => spTimelineEvent(r, dep.chainId)), [listed, dep.chainId]);
  const olderCount = Math.max(0, total - listed.length);
  const lastRow = listed.at(-1) ?? null;

  const lifetime = useMemo(() => (row ? depositLifetime(row) : null), [row]);
  // Laid over the index only where the two agree on the last event.
  const now = useMemo(() => (lifetime && chain && open ? depositNow(lifetime, chain) : null), [lifetime, chain, open]);
  const live = useMemo(() => (chain && open ? depositNowFromChain(chain) : null), [chain, open]);

  // The admin's withdrawal of the pool's collateral (Ebisu), where the answer
  // and the catalog's record name the same block.
  const withdrawnAt = statedWithdrawalBlock(
    liq?.coll_withdrawn_at_block,
    recordedShutdown(dep.id, branch)?.withdrawal?.block,
  );
  const openStretch =
    liq?.since_last_touch && liq.since_last_touch.from.event_key === lastRow?.event_key ? liq.since_last_touch : null;

  // The withdrawal is said once, beside the newest gains the page shows: in the
  // live row where that lists liquidations, else on the newest stretch with one.
  const saidLive = withdrawnAt != null && now != null && (openStretch?.liquidations.length ?? 0) > 0;
  const notes = useMemo(() => {
    if (!liq) return undefined;
    const shown = spNotesOnRows(spLiquidationNotes(branch, coll.pool, liq, dep, withdrawnAt), (k) => rowById.has(k));
    const at = withdrawnAt == null || saidLive ? -1 : shown.findLastIndex((n) => n.stretch.liquidations.length > 0);
    return shown.map((n, i) => (i === at ? { ...n, withdrawalLine: true } : n));
  }, [liq, branch, coll.pool, dep, rowById, withdrawnAt, saidLive]);

  // A fall stands at its own liquidation, so the chart waits for that read too.
  const liqSettled = liqState !== "reading" && liqState !== "asking";
  const flowsReady = (wholeAsc != null || lifeDays != null) && !chainPending && liqSettled;
  const flows = useMemo(() => {
    if (!flowsReady) return null;
    const o = { open, now, behind: live != null && now == null, nowSec, liquidations: liq, withdrawnAt };
    return wholeAsc
      ? spDepositFlows(branch, wholeAsc, o, dep)
      : lifeDays
        ? spDepositFlowsFromDays(branch, lifeDays, o, dep)
        : null;
  }, [flowsReady, wholeAsc, lifeDays, nowSec, open, branch, now, live, dep, liq, withdrawnAt]);
  const over = useCallback(
    (only: ReadonlySet<string>) =>
      spDepositFlows(
        branch,
        (wholeAsc ?? []).filter((r) => only.has(r.event_key)),
        { open, now: null, nowSec },
        dep,
      )?.timeline ?? null,
    [branch, wholeAsc, open, nowSec, dep],
  );
  const flowFocus = useFlowFocusValue(useFlowFocusRoot(flows?.focus ?? NO_FOCUS), flows?.timeline ?? null);

  const sizeDims = useMemo(() => liquityV2SpSizeDims((e) => rowById.get(e.id)?.top_up_or_withdrawal, S), [rowById, S]);
  const route = useRailRouteFilter(events, routeTxs, [RAIL_BOX_PARAM, RAIL_BY_PARAM]);
  const tl = useTimelineEvents(events, {
    storageKey: `${dep.id}-sp-${branch}-${depositor}`,
    protocolKey: `${dep.id}-sp`,
    olderCount,
    size: sizeDims,
    hideIds: route.hideIds,
    onClearHideIds: route.clear,
  });
  const boundary = useMemo(() => {
    const oldest = tl.sortedEvents[0];
    if (olderCount === 0 || !oldest || lifePending) return null;
    return boundaryFromLimit({
      total,
      listed: listed.length,
      cutBlock: oldest.blockNumber,
      cutAt: oldest.timestamp,
      state: null,
    });
  }, [olderCount, total, listed.length, tl.sortedEvents, lifePending]);

  const owner = {
    wallet: depositor,
    position: { market: branch, noun: "Deposit", term: w.pool },
    vault: v2 ? sboldDepositorVault(depositor) : undefined,
  };
  const heading = (
    <DetailTopRow
      session={dep.session as SessionProtocol}
      wallet={depositor}
      owner={owner}
      fallbackHref={dep.spPath}
      tools={false}
      showPrices={false}
      showStamp={false}
    />
  );
  if (!data && !failed)
    return (
      <div className="space-y-6 py-8">
        {heading}
        <PositionLoading />
      </div>
    );
  if (!row || !lifetime)
    return (
      <div className="space-y-6 py-8">
        {heading}
        <p className="text-sm text-rb-500">
          The index did not answer for this deposit just now. Reload the page to try again.
        </p>
      </div>
    );

  const price = chain && open ? priceUnits(chain.priceRaw) : null;
  // A closed deposit is stated at no price: none is read at its closing block.
  const priceAssets: LatestPriceAsset[] = open
    ? [
        ...(price != null && chain
          ? [
              {
                symbol: coll.symbol,
                address: coll.collateralAddr,
                price,
                label: `${coll.symbol} at the branch price feed`,
                triggerLabel: coll.symbol,
                info: spFeedProv(branch, chain.priceStale, dep),
              },
            ]
          : []),
        ...(v2 ? [boldStripAsset(boldPrice)] : []),
      ]
    : [];
  const name = { market: branch, noun: "Deposit", id: depositor };
  const identityText = () => positionTitle(`${dep.name} ${w.pool}`, name);
  const menu = (
    <DetailMenu
      pill={{ noun: "Deposit" }}
      menu={{
        leading: () => (
          <FirstViewMenuRows
            noun="Deposit"
            status={
              open
                ? { key: "open", word: w.statusOpen, tone: "live" }
                : { key: "closed", word: w.statusClosed, tone: "muted" }
            }
            wallet={depositor}
            id={null}
            pagePath={spDepositHref(dep, branch, depositor)}
            identityText={identityText}
            name={positionName(name).text}
          />
        ),
        exports: {
          ...positionExports({
            title: identityText(),
            status: open ? w.statusOpen : w.statusClosed,
            wallet: depositor,
            tl,
            csvFilename: `${dep.id}-stability-pool-${branch}-${depositor}.csv`,
            moved: (e) => spMoved(rowById.get(e.id)!, S, coll.symbol),
            whole:
              fixture == null && wholeAsc == null && total <= SP_WHOLE_LIFE_READ
                ? async () => {
                    const rows = await readLife();
                    setLifeRows(rows);
                    setLifeRead("done");
                    const byId = new Map(rows.map((r) => [r.event_key, r]));
                    return {
                      events: rows.map((r) => spTimelineEvent(r, dep.chainId)),
                      missing: Math.max(0, total - rows.length),
                      moved: (e) => spMoved(byId.get(e.id)!, S, coll.symbol),
                    };
                  }
                : undefined,
          }),
          reading: lifePending || chainPending,
        },
      }}
      identityText={identityText}
      name={positionName(name).text}
    />
  );

  return (
    <FlowsStoreContext.Provider value={flowFocus.store}>
      <FlowHuesContext.Provider value={PAID_IN_HUES}>
        <div style={PAID_IN_VARS}>
          <SpDepositPositionPage
            dep={dep}
            branch={branch}
            depositor={depositor}
            identityText={identityText}
            heading={heading}
            overview={
              <SpDepositFirstView
                row={row}
                dep={dep}
                lifetime={lifetime}
                live={live}
                now={now}
                pending={chainPending}
                pool={
                  chain?.totalDepositsRaw != null
                    ? { totalRaw: BigInt(chain.totalDepositsRaw), block: chain.blockNumber }
                    : null
                }
                life={depositLife(listed)}
                readBlock={
                  open && chain
                    ? chain.blockNumber
                    : data?.served_thru_block != null
                      ? Number(data.served_thru_block)
                      : null
                }
                readAt={open && chain ? chain.blockTimestamp : undefined}
                priceAssets={priceAssets}
                priceReason={open && v2 ? boldPriceReason(boldPrice) : undefined}
                shutdown={open && shutdown ? <ShutdownLine dep={dep} symbol={branch} state={shutdown} /> : undefined}
                menu={menu}
              />
            }
            positionNotice={
              liqSettled && liqState === "done" ? null : (
                <SpLiquidationsUnread
                  read={liqState}
                  ask={() => {
                    setLiqState("asking");
                    setLiqTries((n) => n + 1);
                  }}
                />
              )
            }
            rowById={rowById}
            focus={flows ? flowFocus : null}
            flows={{
              read: flowsReady ? "done" : lifeRead === "failed" ? "failed" : "reading",
              timeline: flows?.timeline ?? null,
              over,
            }}
            tl={tl}
            closed={!open}
            boundary={boundary}
            loadOlder={lifePending ? { state: "loading", load: () => {} } : undefined}
            notes={notes}
            notice={
              route.clear ? (
                <RailRouteFilterNotice
                  shown={route.shown}
                  total={route.total}
                  route={routeName}
                  mapName={LIQUITY_V2_MAP_TITLE}
                  anatomy="L13·liquity-v2"
                  onClear={route.clear}
                />
              ) : undefined
            }
            liveWindow={
              now && chain
                ? () => (
                    <LiquityV2DepositSinceTouchRow
                      branch={branch}
                      dep={dep}
                      recorded={lifetime.recorded}
                      burned={now.pendingLoss}
                      now={now.now}
                      gain={now.pendingYield}
                      stash={lifetime.stash}
                      paidIn={now.collSinceTouch}
                      price={price}
                      priceStale={chain.priceStale}
                      fromBlock={Number(row.last_block)}
                      fromAt={Number(row.last_timestamp)}
                      toAt={chain.blockTimestamp}
                      headBlock={chain.blockNumber}
                      sinceOpen={olderCount === 0 && listed.length === 1}
                      liquidations={
                        openStretch && liq ? (
                          <SpOpenStretchLiquidations
                            dep={dep}
                            branch={branch}
                            stretch={openStretch}
                            servedThru={liq.served_thru_block}
                            check={spBranchCheck(liq)}
                            withdrawalLine={saidLive}
                            withdrawnAtBlock={liq.coll_withdrawn_at_block}
                          />
                        ) : undefined
                      }
                    />
                  )
                : undefined
            }
          />
        </div>
      </FlowHuesContext.Provider>
    </FlowsStoreContext.Provider>
  );
}

/** A shut-down branch's line under the headlines (ui-jobs 608, 612):
 *  the shutdown and, where the record holds it, the admin's withdrawal of the
 *  pools' collateral, each date with its receipt. The deposit still reads at
 *  head and can be withdrawn (rails-ops TO-DO-stability-pool-deposits §3.2). */
function ShutdownLine({ dep, symbol, state }: { dep: SpDeployment; symbol: string; state: BranchShutdownState }) {
  const terms = liquityFamilyTerms(dep.id);
  const day = <Prov info={shutdownDateProv(dep.id, symbol, state, { trove: false })}>{shutdownDay(state.at)}</Prov>;
  const w = state.record?.withdrawal;
  const wProv = state.record ? withdrawalDateProv(dep.id, symbol, state.record) : null;
  let line: ReactNode;
  if (state.record && w && wProv)
    line = (
      <>
        The {terms.branch}&rsquo;s {state.record.by} shut it down on {day}. Every pool has held 0 collateral since{" "}
        <Prov info={wProv}>{shutdownDay(w.at)}</Prov>; the deposit can still be withdrawn.
      </>
    );
  else
    line = (
      <>
        The {terms.branch} shut down on {day}; the deposit can still be withdrawn.
      </>
    );
  return (
    <p data-sp-shutdown="" data-anatomy="C6.1">
      {line}
    </p>
  );
}
