"use client";

// The Liquity-fork PROTOCOL view (/ebisu/branches, /asymmetry/branches) —
// shared by both forks, the sibling of Liquity V2's branch-rates + redemption
// surface and of /aave-v4/hubs. Protocol-aggregate, read-only: where the trove
// pages answer "where does THIS trove stand", this answers what only the whole
// roster can — how the branches compare.
//
// Two sections, both fed by ONE head-block read (/api/chain/<fork>/branches):
//   1. A branch band — one card per collateral branch: its own oracle price,
//      size, TCR against its own CCR/SCR, and the rate span its borrowers set.
//   2. Redemption — what a redemption does and the order it does it in.
//
// THE QUEUE IS NOT LISTED HERE, and that is the point. Until 2026-08-29 this
// file drew up to 60 trove rows per branch in redemption order. The listing
// already produces exactly that view — the branch facet, the open status and an
// interest-rate sort — and produces it better: every trove rather than the
// walk's first 60, paged, filterable, and each row the card grammar the rest of
// the site speaks. So the Redemption section links INTO the listing with those
// three selections set (one link per branch, under the prose that says what a
// queue IS), and this page keeps only what is true of a BRANCH. The branch
// card's own link is the plainer one it always was — that branch's troves, no
// status or order imposed.
//
// What that link cannot say, said here in prose instead: a zombie is redeemed
// before the sorted list whatever its rate, and the listing cannot sort it there;
// and the per-trove "how much is redeemed before
// me" lives on each trove's own page (RedemptionRunway), which is the form a
// holder acts on.
//
// Framing follows the V4 hub view: present, don't rank. Fixed canonical branch
// order (the catalog's), no score, no risk valence — the only chroma is the
// app's interaction blue (navigation) and the one factual red the shared
// RatioBar reserves for a liquidation line. A branch's rates are its
// borrowers' own choices, not a protocol setting, so nothing here reads as
// "better"; redemption is exposure, not danger.

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ScopeNote, useScopedRows } from "@/components/shared/asset-scope-note";
import { useAssetScope } from "@/lib/shared/asset-scope";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { ProvenanceInfoTabs } from "@/components/shared/provenance-info-tabs";
import { RatioBar, type RatioBarTick } from "@/components/shared/ratio-bar";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { liquityForkRedemptionContent, type LiquityForkLearnMoreParams } from "@/lib/shared/learn-more-content";
import { forkLiveVocab, forkReadBy } from "@/lib/shared/liquity-fork-live-provenance";
import { formatUsdValue } from "@/lib/utils/format";
import { figureReceipt, readReceipt } from "@/lib/shared/figure-receipt";
import { useChainId } from "@/lib/shared/chain-context";
import type { LiquityForkBranchesResponse, LiquityForkBranchState } from "@/lib/api/fetch-liquity-fork-branches";
import { AmountText } from "@/components/shared/amount-text";
import { BlockRef } from "@/components/shared/block-ref";
import { INPLACE_TEXT, FOOT_LINK } from "@/lib/shared/ui-grammar";
import { liquityFamilyTerms } from "@/lib/liquity/ltv";
import { shutdownDateProv, shutdownDay, withdrawalDateProv } from "@/lib/shared/liquity-family-shutdown";
import { allBranchesShutDown, liquidatesAfterShutdown } from "@/lib/liquity-fork/shutdown";
import { BranchCcrNotice } from "@/components/protocol/liquity/branch-ccr-notice";
import type { LiquityV2BranchCcr } from "@/lib/liquity-v2/branch-ccr";
import { OPEN_ACTIVE } from "@/lib/liquity-v2/listing-visibility";

const ratePct = (x: number) => `${x.toFixed(2)}%`;
const ratio = (x: number) => `${(x * 100).toFixed(1)}%`;

/** How this family's explorers name the three listing selections that reproduce
 *  a branch's redemption queue. The forks and the V2 reference name them
 *  differently, and the page is a Server Component, so a builder function can't
 *  cross the boundary — the shape is described with serializable fields
 *  instead. Defaults reproduce the forks' wiring, so Ebisu/Asymmetry/Base Dollar
 *  pass nothing. */
export interface LiquityForkUrlWiring {
  /** The listing's collateral facet param a branch card deep-links into.
   *  Forks: "branch". Liquity V2: "collateralTypes". */
  filterParam?: string;
  /** The `status` value for the open troves with Dormant left out: the
   *  listings' link-only "active" (lib/liquity-v2/listing-visibility.ts), on
   *  Liquity V2 and the forks alike. */
  openStatus?: string;
  /** The listing's sort value for the user-set annual interest rate — the
   *  queue's own order. Forks: "rate". Liquity V2: "interestRate". */
  rateSort?: string;
}

const DEFAULT_WIRING: Required<LiquityForkUrlWiring> = {
  filterParam: "branch",
  openStatus: OPEN_ACTIVE,
  rateSort: "rate",
};

/** The listing URL that IS this branch's redemption queue: the branch's troves
 *  in the sorted list, lowest rate first. `status=active` keeps the Dormant
 *  troves out.
 *
 *  ZOMBIES ARE DELIBERATELY EXCLUDED, and the first attempt included them —
 *  they are redeemed ahead of the sorted list, so it looked right. It isn't.
 *  The listing's zombie bucket is the INDEX's predicate (an open trove under
 *  the MIN_DEBT floor); the queue's is the chain's (outside the sorted list AND
 *  still carrying debt). A fully-redeemed zombie satisfies the first and not the
 *  second, so selecting the bucket puts troves at the head of a list called
 *  "queue" that are not in the queue at all — on WETH it filled the first page
 *  with rates below the queue's own front. The zombie rule is stated in prose,
 *  where it can be true, instead of in a sort that cannot express it. */
function queueHref(hrefBase: string, symbol: string, wiring: Required<LiquityForkUrlWiring>) {
  const params = new URLSearchParams();
  params.set(wiring.filterParam, symbol);
  params.set("status", wiring.openStatus);
  params.set("sortBy", wiring.rateSort);
  params.set("sortOrder", "asc");
  return `${hrefBase}?${params.toString()}`;
}

/** One branch's summary card — identity, price, size, TCR, rate span. */
function BranchCard({
  branch,
  data,
  hrefBase,
  wiring,
  ccr,
}: {
  branch: LiquityForkBranchState;
  data: LiquityForkBranchesResponse;
  hrefBase: string;
  wiring: Required<LiquityForkUrlWiring>;
  /** Liquity V2's read against the CCR (ui-jobs 747). */
  ccr?: LiquityV2BranchCcr;
}) {
  const vocab = forkLiveVocab(data.protocol, forkReadBy(data));
  // The deployment's documented terms (decision 0065).
  const terms = liquityFamilyTerms(data.protocol);
  const Branch = terms.branch.charAt(0).toUpperCase() + terms.branch.slice(1);
  const sym = branch.symbol;
  // A shut-down branch (ui-jobs 612): the status word and its date, with the receipt.
  const shut = branch.shutdown ?? null;
  const shutLine = shut ? (
    <div className="mt-1 text-[11px] tabular-nums text-rb-500" data-branch-shutdown="" data-anatomy="M6.1">
      <span className="font-semibold text-caution-700 dark:text-caution-400">Shut down</span>{" "}
      <Prov info={shutdownDateProv(data.protocol, sym, shut)}>{shutdownDay(shut.at)}</Prov>
      {shut.disagree && <span className="ml-1 text-rb-400">· the chain now reads live</span>}
    </div>
  ) : null;

  if (branch.stale) {
    return (
      <div className="rounded-xl bg-raised px-4 py-3.5">
        <div className="flex items-center gap-2">
          <TokenChipIcon symbol={sym} size={20} filterable={false} />
          <span className="text-sm font-semibold text-foreground">{sym}</span>
        </div>
        {shutLine}
        <p className="mt-2 text-[11px] leading-relaxed text-rb-500">
          This branch&rsquo;s contracts didn&rsquo;t answer on this read: its figures are withheld rather than
          estimated. The rest of the roster is unaffected.
        </p>
      </div>
    );
  }

  // The TCR bar's axis is the branch's own CCR: how its total ratio stands
  // against the line that gates new borrowing on it. Fill is the TCR as a
  // fraction of CCR (capped at 1 — above the gate the bar is simply full),
  // and the SCR tick marks the shutdown line below it. Neither tick is red:
  // a branch below CCR gates borrowing and below SCR can be wound down —
  // neither liquidates anyone, so neither earns the liquidation colour.
  const ccrFill = branch.tcr != null ? Math.min(1, branch.tcr / branch.ccr) : null;
  const ticks: RatioBarTick[] =
    branch.tcr != null
      ? [{ f: branch.scr / branch.ccr, kind: "neutral", title: `SCR ${ratio(branch.scr)}: branch shutdown line` }]
      : [];

  return (
    <div className="rounded-xl bg-raised px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <Link
          href={`${hrefBase}?${wiring.filterParam}=${encodeURIComponent(sym)}`}
          className="group/branch flex items-center gap-2"
        >
          <TokenChipIcon symbol={sym} size={20} filterable={false} />
          <span className="text-sm font-semibold text-foreground group-hover/branch:text-blue-600 dark:group-hover/branch:text-[var(--text-link)]">
            {sym}
          </span>
        </Link>
        {branch.priceUsd != null && (
          <span className="text-[11px] tabular-nums text-rb-500">
            <Prov
              {...readReceipt(vocab.branchPriceProv(sym, branch.priceStale), branch.priceUsd, branch.exact?.priceUsd)}
            >
              {formatUsdValue(branch.priceUsd)}
            </Prov>
            {branch.priceStale && <span className="ml-1 text-rb-400">· last good</span>}
          </span>
        )}
      </div>
      {shutLine}
      {!shut && <BranchCcrNotice state={ccr} anatomy="M6.2" compact />}

      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
        <div>
          <div className="text-[11px] text-rb-500">{Branch} debt</div>
          <div className="mt-0.5 text-xs tabular-nums text-foreground">
            {/* The unit rides in the children, so no `symbol` prop — the
                receipts row renders display + symbol and would double it. */}
            {branch.branchDebt != null ? (
              <Prov
                {...readReceipt(
                  vocab.branchAggregateProv("The branch's entire debt", "getEntireBranchDebt", sym),
                  branch.branchDebt,
                  branch.exact?.branchDebt,
                )}
              >
                <AmountText value={branch.branchDebt} format="compact" /> {data.debtSymbol}
              </Prov>
            ) : (
              "—"
            )}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-rb-500">{Branch} collateral</div>
          <div className="mt-0.5 text-xs tabular-nums text-foreground">
            {branch.branchColl != null ? (
              <>
                <Prov
                  {...readReceipt(
                    vocab.branchAggregateProv("The branch's entire collateral", "getEntireBranchColl", sym),
                    branch.branchColl,
                    branch.exact?.branchColl,
                  )}
                >
                  <AmountText value={branch.branchColl} format="compact" /> {sym}
                </Prov>
                {branch.branchCollUsd != null && (
                  <span className="ml-1 text-rb-500">
                    ·{" "}
                    <Prov {...figureReceipt(vocab.branchCollUsdProv(sym), branch.branchCollUsd)}>
                      {formatUsdValue(branch.branchCollUsd)}
                    </Prov>
                  </span>
                )}
              </>
            ) : (
              "—"
            )}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-rb-500">Troves</div>
          <div className="mt-0.5 text-xs tabular-nums text-foreground">
            {branch.listedCount != null ? (
              <Prov info={vocab.branchListSizeProv(sym)}>{branch.listedCount}</Prov>
            ) : (
              <span className="text-rb-500">— not read</span>
            )}
            {branch.zombieCount > 0 && (
              <span className="ml-1 text-rb-500">
                {/* A capped ids enumeration can miss zombies — the count is
                    then a floor, and both the glyph and the receipt say so. */}
                +{" "}
                <Prov info={vocab.zombieProv(sym, branch.idsCapped)}>
                  {branch.idsCapped ? `≥${branch.zombieCount}` : branch.zombieCount}
                </Prov>{" "}
                {terms.dormant.toLowerCase()}
              </span>
            )}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-rb-500">Rates set</div>
          <div className="mt-0.5 text-xs tabular-nums text-foreground">
            {branch.minRatePct != null && branch.maxRatePct != null ? (
              branch.queueCapped ? (
                // The walk stopped short of the list's back, so the span's top
                // and any average would read over a slice while claiming the
                // branch. The minimum IS exact (the walk starts at the queue
                // front), so only it is stated.
                <Prov
                  {...readReceipt(
                    vocab.branchRateSpanProv("The lowest user-set interest rate", sym, branch.queue.length),
                    branch.minRatePct,
                  )}
                >
                  from {ratePct(branch.minRatePct)}
                </Prov>
              ) : (
                <Prov info={vocab.branchRateSpanProv("The span of user-set interest rates", sym)}>
                  {branch.minRatePct === branch.maxRatePct
                    ? ratePct(branch.minRatePct)
                    : `${ratePct(branch.minRatePct)}–${ratePct(branch.maxRatePct)}`}
                </Prov>
              )
            ) : (
              <span className="text-rb-500">
                {shut ? "none" : branch.queueUnread && branch.listedCount !== 0 ? "— not read" : "no queued troves"}
              </span>
            )}
            {branch.avgRatePct != null && !branch.queueCapped && (
              <span className="ml-1 text-rb-500">
                ·{" "}
                <Prov
                  {...readReceipt(
                    vocab.branchRateSpanProv("The debt-weighted average interest rate", sym),
                    branch.avgRatePct,
                  )}
                >
                  {ratePct(branch.avgRatePct)}
                </Prov>{" "}
                avg
              </span>
            )}
          </div>
        </div>
      </div>

      {/* A shut-down branch takes no borrowing: its ratio against the CCR and
          the shutdown line go, and the per-Trove line where the pools were
          emptied. */}
      {shut ? null : branch.tcr != null && ccrFill != null ? (
        <>
          <RatioBar fill={ccrFill} ticks={ticks} />
          <div className="mt-2 flex items-baseline justify-between text-[11px] tabular-nums text-rb-500">
            <span>
              TCR <Prov {...figureReceipt(vocab.branchTcrProv(sym), branch.tcr)}>{ratio(branch.tcr)}</Prov>
            </span>
            <span>
              CCR{" "}
              <Prov info={vocab.branchConstantProv("Critical collateral ratio", "CCR", sym)}>{ratio(branch.ccr)}</Prov>
            </span>
          </div>
        </>
      ) : (
        <p className="mt-2.5 text-[11px] leading-relaxed text-rb-500">
          {branch.queue.length === 0 && !branch.queueUnread
            ? // Not simply "no debt": these branches keep dust in their aggregate
              // interest bookkeeping after the last debt goes, and dividing
              // collateral by dust yields a ratio in the quintillions. With no
              // debt-bearing troves there is no ratio to state — so it isn't.
              // An empty queue beside a zombie count means every remaining
              // trove was redeemed to zero debt (a debt-bearing zombie rides
              // the queue) — the branch still holds their collateral.
              branch.zombieCount > 0
              ? "This branch's remaining Troves are dormant with no debt left, so there is no total collateral ratio to state."
              : "No troves on this branch, so there is no total collateral ratio to state."
            : branch.priceUsd != null
              ? branch.listedCount !== 0
                ? "This branch's Troves were not read, so its total collateral ratio is not stated."
                : "No Trove is in this branch's sorted list, and its last dormant Trove (lastZombieTroveId) was not read, so its total collateral ratio is not stated."
              : "This branch's oracle didn't answer on this read, so its total collateral ratio is withheld rather than estimated."}
        </p>
      )}

      {(!shut || liquidatesAfterShutdown(shut)) && (
        <p className="mt-2.5 text-[11px] leading-relaxed text-rb-500">
          {terms.ltv ? (
            // The docs state the per-Trove limit as a Max LTV, 1 ÷ MCR
            // (decision 0065).
            <>
              Liquidates above Max LTV{" "}
              <Prov
                info={{
                  kind: "derived",
                  summary: `Max LTV for the ${sym} branch. The highest debt a Trove may carry per dollar of collateral, 1 ÷ the branch's minimum collateral ratio (MCR).`,
                  formula: "1 ÷ MCR",
                  inputs: [
                    {
                      label: "MCR",
                      value: ratio(branch.mcr),
                      kind: "chain",
                      pclass: "state",
                      note: "the branch's governance-set constant",
                    },
                  ],
                }}
              >
                {`${(100 / branch.mcr).toFixed(2)}%`}
              </Prov>{" "}
              per trove.
            </>
          ) : (
            <>
              Liquidates below the {terms.limitText} of{" "}
              <Prov info={vocab.branchConstantProv("Minimum collateral ratio", "MCR", sym)}>{ratio(branch.mcr)}</Prov>{" "}
              per trove.
            </>
          )}
          {!shut && (
            <>
              {" "}
              {data.protocol === "liquity-v2"
                ? "Below CCR, borrowing reverts unless the branch ends at or above it; below "
                : "Below CCR the branch stops new borrowing; below "}
              <Prov info={vocab.branchConstantProv("Shutdown collateral ratio", "SCR", sym)}>{ratio(branch.scr)}</Prov>{" "}
              it can be shut down. Each branch sets its own.
            </>
          )}
        </p>
      )}
    </div>
  );
}

/** The Redemption section when every branch is shut down (ui-jobs 612): the
 *  state, in the section's two paragraphs. The dates come from the branches'
 *  shutdown state (the catalog's record, else the live read), each with its
 *  receipt; the pools' emptying from the record's withdrawal and this read's
 *  branch collateral. */
function ShutDownRedemption({
  data,
  protocolName,
  learnMore,
}: {
  data: LiquityForkBranchesResponse;
  protocolName: string;
  learnMore: LiquityForkLearnMoreParams;
}) {
  const branchWord = learnMore.terms.branch;
  const states = data.branches.map((b) => ({ sym: b.symbol, s: b.shutdown! }));
  const day = (at: number) => shutdownDay(at);
  const one = <T,>(xs: T[]) => (xs.length > 0 && xs.every((x) => x === xs[0]) ? xs[0] : null);
  const shutDay = one(states.map((x) => day(x.s.at)));
  const first = states[0];
  const recs = states.map((x) => x.s.record);
  const withdrawals = recs.map((r) => r?.withdrawal ?? null);
  const withdrawDay = withdrawals.every((w) => w != null) ? one(withdrawals.map((w) => day(w!.at))) : null;
  const by = one(recs.map((r) => r?.by ?? null));
  const poolsEmpty = data.branches.every((b) => b.branchColl != null && b.branchColl < 1e-12);
  return (
    <>
      <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-rb-500" data-redemption-shutdown="">
        Every {branchWord} of {protocolName} has been shut down
        {shutDay ? (
          <>
            {" "}
            since <Prov info={shutdownDateProv(data.protocol, first.sym, first.s)}>{shutDay}</Prov>
          </>
        ) : null}
        , and standard redemptions of {learnMore.stablecoin} no longer reach any of them.
      </p>
      <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-rb-500">
        {withdrawDay && by && first.s.record ? (
          <>
            A shutdown redemption could take a {branchWord}&rsquo;s collateral from the shutdown until the {by} withdrew
            the pools&rsquo; collateral on{" "}
            <Prov info={withdrawalDateProv(data.protocol, first.sym, first.s.record)!}>{withdrawDay}</Prov>
            {poolsEmpty ? <>; the pools now hold none.</> : "."}
          </>
        ) : (
          <>Shutdown redemptions remain open on them.</>
        )}
      </p>
    </>
  );
}

export interface LiquityForkBranchesViewProps {
  data: LiquityForkBranchesResponse;
  /** Display name ("Ebisu" | "Asymmetry"). */
  protocolName: string;
  /** The explorer's listing path ("/ethereum/ebisu"). Both forks route a trove at
   *  `${basePath}/${branch}/${troveId}`, so the paths are derived from this
   *  rather than passed in as a builder — the pages are Server Components, and
   *  a function prop can't cross that boundary. */
  basePath: string;
  /** The fork's Learn-More parameters (name, stablecoin, verified docs link). */
  learnMore: LiquityForkLearnMoreParams;
  /** Divergent link wiring. Omit for the forks (their defaults); Liquity V2
   *  overrides the filter param and trove-path shape. */
  urls?: LiquityForkUrlWiring;
  /** The asset preference (ui-jobs 557): each branch's keys, its collateral
   *  and the stablecoin, by branch key (`branchScopeKeys`). */
  scopeKeys?: Record<string, string[]>;
  /** Liquity V2's branches read against their CCR, by symbol (ui-jobs 747). */
  ccr?: Partial<Record<string, LiquityV2BranchCcr>>;
  /** A block rendered beneath the branch cards, before the Redemption section
   *  (Liquity V2's Stability Pool depth table). */
  afterBranches?: ReactNode;
}

export function LiquityForkBranchesView({
  data,
  protocolName,
  basePath,
  learnMore,
  urls,
  scopeKeys,
  ccr,
  afterBranches,
}: LiquityForkBranchesViewProps) {
  const registry = useReceiptRegistry();
  const wiring: Required<LiquityForkUrlWiring> = { ...DEFAULT_WIRING, ...urls };
  const [showEmpty, setShowEmpty] = useState(false);

  // An empty branch is real protocol state, not noise — but a roster where
  // most branches are unused buries the ones carrying debt. Default to the
  // branches with troves, and say exactly what's hidden.
  // A branch is kept when its collateral or the stablecoin is one of the
  // reader's assets.
  const scoped = useScopedRows(data.branches, (b) => scopeKeys?.[b.key] ?? []);
  const branches = scoped.rows;
  const withTroves = useMemo(() => branches.filter((b) => b.queue.length > 0 || b.queueUnread), [branches]);
  const emptyCount = branches.length - withTroves.length;
  const shown = showEmpty || withTroves.length === 0 ? branches : withTroves;
  // A queue link is offered only where the SORTED LIST has something in it —
  // `listedCount`, not `queue.length`. The two differ on a branch whose only
  // queue member is a zombie (asymmetry's cbBTC18: 0 listed, 1 zombie): its
  // card rightly says "no queued troves", and a link beside that saying
  // "cbBTC18 queue →" would open an empty listing. The link excludes zombies,
  // so its availability has to be decided on the same set it will show.
  // A shut-down branch takes no standard redemption, so it has no queue to
  // link (ui-jobs 612). An unread count keeps the link.
  const queued = shown.filter((b) => b.listedCount !== 0 && !b.shutdown);
  const allShut = allBranchesShutDown(data.branches);
  const someShut = !allShut && data.branches.some((b) => b.shutdown);

  if (data.chainStale) {
    return (
      <div className="py-12 text-center text-rb-500">
        <p className="mb-1">Couldn&apos;t read {protocolName}&apos;s branches from chain.</p>
        <p className="text-sm">
          This view is a live contract read with no cached fallback, so when the read fails it shows nothing. Try again
          shortly.
        </p>
      </div>
    );
  }

  return (
    <ProvReceiptsScope registry={registry}>
      <div data-anatomy="M6">
        <section>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-semibold text-foreground">Branches</h2>
            {emptyCount > 0 && withTroves.length > 0 && (
              <button
                type="button"
                onClick={() => setShowEmpty((v) => !v)}
                className={`text-[11px] font-semibold ${INPLACE_TEXT}`}
              >
                {showEmpty ? "Hide" : "Show"} {emptyCount} branch{emptyCount === 1 ? "" : "es"} with{" "}
                {allShut ? "no Trove in debt" : "no queued troves"}
              </button>
            )}
          </div>
          <ScopeNote scoped={scoped} noun={["branch", "branches"]} className="mt-1" />
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" {...scoped.listProps}>
            {shown.map((b) => (
              <BranchCard
                key={b.key}
                branch={b}
                data={data}
                hrefBase={basePath}
                wiring={wiring}
                ccr={ccr?.[b.symbol]}
              />
            ))}
          </div>
        </section>

        {afterBranches ? <div className="mt-8">{afterBranches}</div> : null}

        <section className="mt-8">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">Redemption</h2>
            <LearnMore content={liquityForkRedemptionContent(learnMore)} inline />
          </div>
          {allShut ? (
            <ShutDownRedemption data={data} protocolName={protocolName} learnMore={learnMore} />
          ) : (
            <>
              <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-rb-500">
                Anyone holding {learnMore.stablecoin} can redeem it against {protocolName} at $1 face value. A
                redemption routes across the {someShut ? "branches not shut down" : "branches"} by how much of each is
                unbacked, then sweeps the branch it lands on from the LOWEST user-set interest rate up, so a
                borrower&rsquo;s rate is also their place in this queue. Being redeemed isn&rsquo;t a penalty: the trove
                gives up collateral and sheds the same value of debt, and its{" "}
                {learnMore.terms.ltv ? "LTV falls" : `${learnMore.terms.ratioText} rises`}.
              </p>
              <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-rb-500">
                A branch&rsquo;s queue is its troves in rate order, which is the listing sorted that way. One link per
                branch below. Two things that order leaves out: a Trove redeemed below the minimum debt drops out of the
                sorted list, and the branch&rsquo;s most recent one with debt left is redeemed ahead of everything in
                it, whatever rate it carries, so those sit under the listing&rsquo;s {learnMore.terms.dormant} status
                rather than in these links; and how much is redeemed before any one trove is stated on that
                trove&rsquo;s own page.
              </p>
              {queued.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
                  {queued.map((b) => (
                    <Link
                      key={b.key}
                      href={queueHref(basePath, b.symbol, wiring)}
                      className={`text-[13px] ${FOOT_LINK}`}
                    >
                      {b.symbol} queue
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-[13px] text-rb-500">
                  {scoped.on && !scoped.peek && scoped.rows.length < scoped.total
                    ? "No branch in your focus holds a trove to redeem against."
                    : "No branch currently holds a trove to redeem against."}
                </p>
              )}
            </>
          )}
        </section>

        <ProvenanceInfoTabs className="mt-6" />
      </div>
    </ProvReceiptsScope>
  );
}

/** The page header's live-read stamp — the block every figure was read at. */
export function LiquityForkBranchesStamp({ data }: { data: LiquityForkBranchesResponse }) {
  const chainId = useChainId();
  // Under Focus the totals still cover every branch, and say so.
  const focused = useAssetScope().on;
  if (data.chainStale || data.blockNumber === 0) return null;
  return (
    <p className="mt-2 text-[11px] text-rb-500">
      Chain snapshot · <BlockRef block={data.blockNumber} chainId={chainId} />
      {" · "}
      {data.totalDebt == null ? (
        <span className="text-rb-400">the totals are withheld: not every branch answered on this read</span>
      ) : (
        <>
          <AmountText value={data.totalDebt} format="compact" /> {data.debtSymbol} outstanding
          {data.totalCollUsd != null && ` against ${formatUsdValue(data.totalCollUsd)} of collateral`}
          {focused && ` across all ${data.branches.length} branches`}
        </>
      )}
      {data.totalDebt != null && !data.totalCollUsdComplete && data.branches.some((b) => !b.stale) && (
        <span className="text-rb-400"> · a collateral total is withheld: not every branch priced on this read</span>
      )}
    </p>
  );
}
