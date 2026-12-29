"use client";

// A Polaris Floor Loan's page, in the three sections
// (rails-ops standards/detail-page-anatomy.md) on the CDP page's shell: the
// card, the Lifetime flows panel (lib/polaris/sp-loan-flow-timelines.ts), the
// shared timeline. The loans manager's getters at head
// (/api/chain/polaris/reserve-loan) are the card's figures and the fees
// accrued since the last touch; the index holds the touches. The price strip
// quotes fpETH at the floor, in WETH, the debt's unit. Under `event/<id>` the
// page draws one touch on the shared event page (P4): the timeline alone, in
// its pinned mode, as the CDP page does.

import { positionTitle } from "@/lib/shared/position-name";
import { copiedCards } from "@/components/shared/event-copy-context";
import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { LifetimeFlowsPanel } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import {
  FlowFocusContext,
  useFlowFocusRoot,
  useFlowFocusValue,
  FlowsStoreContext,
} from "@/components/shared/flow-focus-context";
import {
  CHAIN_TRUTH_DISPLAY_ITEMS,
  PETH_ACCOUNT_LINKS_ITEM,
  TimelineActivityHeader,
} from "@/components/shared/timeline-toolbar";
import { Prov } from "@/components/shared/provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { PolarisLoanCard, type PolarisLoanNow } from "@/components/protocol/polaris/polaris-loan-card";
import { PolarisLoanEventCard } from "@/components/protocol/polaris/polaris-sp-loan-event-cards";
import {
  PolarisLoanSinceTouchRow,
  polarisLoanWindowStands,
} from "@/components/protocol/polaris/polaris-sp-loan-since-touch";
import {
  PolarisLoanFlowsNote,
  polarisLoanFlowsContent,
} from "@/components/protocol/polaris/polaris-sp-loan-flows-note";
import { fetchPolarisLoanChain, type PolarisLoanChain } from "@/lib/api/fetch-polaris-sp-loans-chain";
import { FPETH } from "@/lib/polaris/asset-catalog";
import { polarisPaths } from "@/lib/polaris/routes";
import { polarisOwnerMenuItems } from "@/components/protocol/polaris/polaris-owner-menu";
import { polarisTrail } from "@/components/protocol/polaris/polaris-trail";
import { atFloor, big, loanLifetime, max0, units } from "@/lib/polaris/sp-loan-math";
import { loanFlows } from "@/lib/polaris/sp-loan-flow-timelines";
import { loanTimelineEvent } from "@/lib/polaris/sp-loan-timeline-events";
import { polarisLoanEventPage } from "@/lib/polaris/sp-loan-explorer";
import { loanLiveProv } from "@/lib/polaris/sp-loan-provenance";
import {
  readPolarisSpLoans,
  type PolarisFloorDaysResponse,
  type PolarisLoanEventRow,
  type PolarisLoanTimelineResponse,
} from "@/lib/sources/api/polaris-sp-loans";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes (DetailTopRow, PolarisLoanCard, LifetimeFlowsPanel and the timeline's cards), which hold the receipts scopes";

const NO_FOCUS: never[] = [];

/** The preset and "Mark pETH account links" (ui-jobs 872). */
const POLARIS_POSITION_DISPLAY_ITEMS = [...CHAIN_TRUTH_DISPLAY_ITEMS, PETH_ACCOUNT_LINKS_ITEM];

export default function LoanView({ loanId, initial }: { loanId: string; initial: PolarisLoanTimelineResponse | null }) {
  const deployment = usePolarisDeployment();
  const [data, setData] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [chain, setChain] = useState<PolarisLoanChain | null>(null);
  const [chainSettled, setChainSettled] = useState(false);
  // The event route draws the timeline alone, its card in page mode.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;

  useEffect(() => {
    if (initial) return;
    let cancelled = false;
    readPolarisSpLoans<PolarisLoanTimelineResponse>(deployment, "reserve-loans/timeline", { id: loanId, limit: "5000" })
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [initial, deployment, loanId]);

  // The live read answers for a closed loan too (the floor), so it always runs.
  useEffect(() => {
    let cancelled = false;
    fetchPolarisLoanChain(deployment, loanId)
      .then((c) => !cancelled && setChain(c))
      .catch(() => undefined)
      .finally(() => !cancelled && setChainSettled(true));
    return () => {
      cancelled = true;
    };
  }, [deployment, loanId]);

  const row = data?.position ?? null;
  const open = row?.status === "open";
  const touches = useMemo(() => data?.rows ?? [], [data]);
  const lifetime = useMemo(() => (touches.length ? loanLifetime(touches) : null), [touches]);

  const now = useMemo<PolarisLoanNow | null>(() => {
    if (!chain || !lifetime || !open) return null;
    const debt = big(chain.debtRaw);
    return {
      coll: big(chain.collRaw),
      debt,
      cost: max0(debt - lifetime.netBorrowed),
      netBorrowed: lifetime.netBorrowed,
      floor: big(chain.floorPriceRaw),
      atFloor: atFloor(chain.collRaw, chain.floorPriceRaw),
    };
  }, [chain, lifetime, open]);

  // Set on mount, so the server's render and the first client render agree.
  const [nowSec, setNowSec] = useState<number | null>(null);
  useEffect(() => setNowSec(Math.floor(Date.now() / 1000)), []);
  // The floor at each day's close, read once; a failed read leaves the
  // touches' floors, carried.
  const [floorDays, setFloorDays] = useState<PolarisFloorDaysResponse["days"] | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    readPolarisSpLoans<PolarisFloorDaysResponse>(deployment, "reserve-loans/floor/daily", {})
      .then((d) => !cancelled && setFloorDays(d.days))
      .catch(() => !cancelled && setFloorDays(null));
    return () => {
      cancelled = true;
    };
  }, [deployment]);
  const flowsReady = data != null && chainSettled && nowSec != null && floorDays !== undefined;
  const flows = useMemo(
    () => (flowsReady && nowSec != null ? loanFlows(deployment, touches, { open, chain, nowSec, floorDays }) : null),
    [flowsReady, touches, open, chain, nowSec, floorDays],
  );
  const flowFocus = useFlowFocusValue(useFlowFocusRoot(flows?.focus ?? NO_FOCUS), flows?.timeline ?? null);
  const accrued = flows?.timeline.live.pending?.length ? true : false;

  const floor = chain ? units(big(chain.floorPriceRaw)) : null;
  const stripAssets: LatestPriceAsset[] =
    floor != null && floor > 0
      ? [
          {
            symbol: FPETH.symbol,
            address: deployment.contracts.tokens.fpeth,
            price: floor,
            unit: "WETH",
            label: `${FPETH.symbol} at the floor`,
            triggerLabel: FPETH.symbol,
            info: loanLiveProv(deployment, "floor"),
          },
        ]
      : [];

  const events = useMemo(() => touches.map(loanTimelineEvent), [touches]);
  const rowById = useMemo(() => new Map(touches.map((r) => [r.event_key, r])), [touches]);
  const tl = useTimelineEvents(events, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `${deployment.session}-loan-${loanId}`,
    protocolKey: "polaris-loan",
  });
  const previousOf = useMemo(() => {
    const m = new Map<string, PolarisLoanEventRow | null>();
    let prev: PolarisLoanEventRow | null = null;
    for (const l of touches) {
      m.set(l.event_key, prev);
      if (l.event_type !== "transfer") prev = l;
    }
    return m;
  }, [touches]);
  const holder = chain?.owner ?? row?.holder ?? null;
  // The last touch: a transfer is none.
  const lastTouch = useMemo(() => touches.findLast((r) => r.event_type !== "transfer") ?? null, [touches]);

  if (!data && !failed) return <DetailBodySkeleton />;
  if (!row)
    return (
      <div className="py-8 text-sm text-rb-500">
        The index did not answer for this loan just now. Reload the page to try again.
      </div>
    );

  return (
    // The store from the first render, so the panel says it is reading and the
    // timeline holds its Date pill back (FlowsStoreContext, ui-jobs 764).
    <FlowsStoreContext.Provider value={flowFocus.store}>
      <FlowFocusContext.Provider value={flows ? flowFocus : null}>
        <div className="py-8 space-y-6">
          <DetailTopRow
            closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
            session={deployment.session}
            wallet={holder}
            owner={{
              wallet: holder,
              pending: !chainSettled,
              trail: polarisTrail(deployment, holder),
              href: holder ? `${polarisPaths(deployment).loans}?q=${holder}` : undefined,
              menuItems: polarisOwnerMenuItems(
                deployment,
                holder,
                holder
                  ? {
                      href: `${polarisPaths(deployment).loans}?q=${holder}`,
                      title: "Floor Loans",
                      subtitle: "The loans this wallet holds",
                    }
                  : undefined,
              ),
              wrap: chain?.owner
                ? (pill) => (
                    <Prov info={loanLiveProv(deployment, "owner")} value={chain.owner ?? undefined}>
                      {pill}
                    </Prov>
                  )
                : undefined,
            }}
            fallbackHref={polarisPaths(deployment).loans}
            assets={stripAssets}
            closed={!open}
            tools={false}
          />
          {!onEventPage && (
            <>
              <PolarisLoanCard
                row={row}
                wallet={holder}
                lifetime={lifetime}
                now={now}
                pending={open && !chainSettled}
                explanation={
                  <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-rb-500">
                    <li>
                      A Floor Loan borrows WETH from Polaris&rsquo;s reserve against {FPETH.symbol}, the floor part of
                      pETH, whose price in WETH the protocol only raises.
                    </li>
                    <li>
                      The debt is a number of shares in the reserve&rsquo;s debt. Each fee the reserve charges raises
                      the debt per share, so the debt grows with no action on the loan.
                    </li>
                    <li>The loans manager has no liquidation.</li>
                  </ul>
                }
              />
              <LifetimeFlowsPanel
                againstHolding={{ off: "No against-holding line is stated for this position yet.", standard: "S86" }}
                scrubber={flows ? <LifetimeFlowsScrubber timeline={flows.timeline} /> : null}
                read={flowsReady ? "done" : failed ? "failed" : "reading"}
                explanation={
                  <div className="space-y-2 text-sm text-rb-500">
                    <PolarisLoanFlowsNote accrued={accrued} dailyFloor={floorDays != null && floorDays.length > 0} />
                  </div>
                }
                learnMore={polarisLoanFlowsContent()}
              />
            </>
          )}
          {failed && <p className="text-sm text-rb-500">The operations could not be read just now.</p>}
          <ChainTruthTimeline
            loadOlder={{ off: "No read of the events past the cut is offered here yet.", standard: "S109" }}
            persistKeyPrefix="polaris-loan"
            closed={!open}
            tl={tl}
            displayItems={POLARIS_POSITION_DISPLAY_ITEMS}
            emptyLabel="No operations recorded for this loan"
            toolbarLeading={<TimelineActivityHeader events={events} closed={!open} />}
            liveWindow={
              open && chain && polarisLoanWindowStands(lastTouch, chain)
                ? () => <PolarisLoanSinceTouchRow last={lastTouch} chain={chain} />
                : undefined
            }
            eventPage={(slot) =>
              polarisLoanEventPage(deployment, { ...slot, loanId, holder, row: rowById.get(slot.event.id) })
            }
            renderCard={copiedCards(
              { position: () => positionTitle("Polaris", { noun: "Floor Loan", id: loanId }) },
              (event, meta) => {
                const r = rowById.get(event.id);
                return r ? (
                  <PolarisLoanEventCard
                    row={r}
                    previous={previousOf.get(r.event_key) ?? null}
                    holder={row.holder}
                    isLast={meta.isLast}
                    eventNumber={meta.eventNumber}
                  />
                ) : null;
              },
            )}
          />
          <ProvInspectorLayer />
        </div>
      </FlowFocusContext.Provider>
    </FlowsStoreContext.Provider>
  );
}
