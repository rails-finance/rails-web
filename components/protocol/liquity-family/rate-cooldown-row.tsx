"use client";

// A Trove's 7-day rate-change cooldown, while it runs, in the timeline's head
// slot (rails-ops TO-DO-ui-jobs 831; anatomy L7.3). Liquity V2 and each fork's
// Trove page draw it the same way. The deadline is read from the rows the page
// holds (lib/liquity-v2/rate-cooldown.ts); a Trove with no cooldown running,
// a closed or zombie Trove and a shut-down branch draw none. Live only: no row
// states a cooldown that has ended.
//
// It stands in the slot through `ChainTruthTimeline`'s `liveWindow`: a fact
// about this one Trove at now, so it is outside every count and every filter,
// and the market notes switch leaves it standing. The frame is the T1 shape of
// <NoteRowShell>: the hourglass node, the words, the time left in the date
// column, no ⋮ and no number. Opened, what the fee rule means until the end
// date, and a Learn more whose modal holds the mechanics and this Trove's
// clocks (lib/shared/learn-more-content.ts `liquityRateCooldownContent`).

import { FAMILY_NOTES } from "@/lib/liquity/family-notes";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { LearnMoreModal } from "@/components/shared/learn-more-modal";
import { LinkedValue } from "@/components/shared/linked-value";
import { useEventPane } from "@/components/shared/event-pane";
import { NoteRowShell } from "@/components/shared/note-row-shell";
import { Prov, type Provenance, type ProvInput } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import {
  cooldownFeeWords,
  liquityRateCooldownContent,
  type LiquityForkLearnMoreParams,
} from "@/lib/shared/learn-more-content";
import { EXPLAIN_TEXT } from "@/lib/shared/ui-grammar";
import { LIQUITY_FAMILY_TERMS, type LiquityFamilyTerms } from "@/lib/liquity/ltv";
import { formatTimestamp } from "@/lib/shared/format-event";
import { useChainId } from "@/lib/shared/chain-context";
import { explorerUrl, type ChainId } from "@/lib/shared/chains";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isAsymmetryEvent, isBasedollarEvent, isEbisuEvent, isLiquityEvent } from "@/lib/shared/types/event-shape";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import {
  cooldownLeft,
  INTEREST_RATE_ADJ_COOLDOWN,
  rateCooldown,
  type CooldownRow,
  type CooldownStart,
  type RateCooldown,
  type RateCooldownClock,
} from "@/lib/liquity-v2/rate-cooldown";

/** The page's rows as the cooldown reads them: Liquity V2's and the three
 *  forks' Trove events. Anything else (a surplus claim) is left out. */
export function cooldownRows(events: readonly BaseActivityEvent[]): CooldownRow[] {
  const out: CooldownRow[] = [];
  for (const e of events) {
    const base = { id: e.id, timestamp: e.timestamp, blockNumber: e.blockNumber, txHash: e.txHash };
    if (isLiquityEvent(e)) {
      const d = e.context.data;
      out.push({
        ...base,
        op: d.operation,
        batchManager:
          d.batchManager ?? d.stateAfter?.interestBatchManager ?? d.batchUpdate?.interestBatchManager ?? null,
      });
    } else if (isEbisuEvent(e) || isAsymmetryEvent(e) || isBasedollarEvent(e)) {
      const d = e.context.data;
      out.push({ ...base, op: d.eventType, batchManager: d.batchManager ?? null });
    }
  }
  return out;
}

/** Seconds now, ticking each minute; null until mounted, so the server and
 *  the first client render draw nothing. */
function useNowSeconds(active: boolean): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [active]);
  return active ? now : null;
}

/** The head slot's row for a Trove page, or undefined where no cooldown runs:
 *  pass it as `ChainTruthTimeline`'s `liveWindow`. `active` is false on a
 *  closed or zombie Trove and on a shut-down branch. */
export function useRateCooldownWindow({
  events,
  folders,
  active,
  positionPath,
  fork,
  cooldown = INTEREST_RATE_ADJ_COOLDOWN,
}: {
  events: readonly BaseActivityEvent[];
  /** The Trove page's path, which the event links hang off. */
  positionPath: string;
  /** A fork's names and links for the row's Learn more; none on Liquity V2. */
  fork?: LiquityForkLearnMoreParams;
  folders?: readonly ServedFolder[] | null;
  active: boolean;
  cooldown?: number;
}): (() => ReactNode) | undefined {
  const now = useNowSeconds(active);
  const rows = useMemo(() => cooldownRows(events), [events]);
  const state = useMemo(
    () => (now == null ? null : rateCooldown(rows, { now, cooldown, folders: folders ?? [] })),
    [rows, now, cooldown, folders],
  );
  if (!active || now == null || !state) return undefined;
  return () => <RateCooldownRow state={state} now={now} positionPath={positionPath} fork={fork} />;
}

/** "28 Nov 2026, 14:32 UTC". */
const dateTime = (ts: number) => `${formatDate(ts)}, ${formatTimestamp(ts)} UTC`;

/** What started a clock, as the clause after "when". */
const STARTED: Record<CooldownStart, string> = {
  open: "the Trove opened",
  "open-batch": "the Trove opened in the batch",
  rate: "the Trove's rate changed",
  join: "the Trove joined the batch",
  leave: "the Trove left the batch",
  "batch-rate": "the delegate changed the batch's rate",
};

const COOLDOWN_INPUT: ProvInput = {
  label: "INTEREST_RATE_ADJ_COOLDOWN",
  value: "7 days",
  kind: "chain",
  definition: true,
  note: "Dependencies/Constants.sol",
};

/** A clock's time as a receipt leaf: the block time of the event that set it. */
function clockInput(label: string, clock: RateCooldownClock, chainId: ChainId): ProvInput {
  return {
    label,
    value: dateTime(clock.row.timestamp),
    kind: "chain",
    contract: { name: "TroveManager" },
    note: `set to the block's time when ${STARTED[clock.start]}, block ${clock.row.blockNumber.toLocaleString("en-US")}`,
    verify: {
      kind: "etherscan",
      href: explorerUrl(chainId, "tx", clock.row.txHash),
      text: "To check: open the transaction and read its block's time.",
    },
  };
}

/** The receipt behind the deadline the fee test reads. */
function deadlineProv(state: RateCooldown, chainId: ChainId, fee: string): Provenance {
  const batched = state.batchManager != null;
  const inputs = batched
    ? [
        clockInput("Trove lastInterestRateAdjTime", state.troveClock, chainId),
        ...(state.delegate ? [clockInput("batch lastInterestRateAdjTime", state.delegate, chainId)] : []),
        COOLDOWN_INPUT,
      ]
    : [clockInput("lastInterestRateAdjTime", state.clock, chainId), COOLDOWN_INPUT];
  return {
    kind: "chain-derived",
    words: batched ? FAMILY_NOTES.rateFreeInBatch : FAMILY_NOTES.rateFree,
    summary: batched
      ? `End of the Trove's rate-change cooldown — the later of the Trove's and the batch's lastInterestRateAdjTime plus INTEREST_RATE_ADJ_COOLDOWN; leaving the batch at any other rate before it adds ${fee} to the debt.`
      : `End of the Trove's rate-change cooldown — its lastInterestRateAdjTime plus INTEREST_RATE_ADJ_COOLDOWN; a rate change before it adds ${fee} to the debt.`,
    formula: batched
      ? "max(Trove, batch lastInterestRateAdjTime) + INTEREST_RATE_ADJ_COOLDOWN"
      : "lastInterestRateAdjTime + INTEREST_RATE_ADJ_COOLDOWN",
    inputs,
    source: { block: state.clock.row.blockNumber, txHash: state.clock.row.txHash },
  };
}

/** The receipt behind the delegate's cooldown on the batch's rate. */
function delegateProv(clock: RateCooldownClock, chainId: ChainId, fee: string): Provenance {
  return {
    kind: "chain-derived",
    words: FAMILY_NOTES.batchRateFree,
    summary: `End of the batch's rate-change cooldown — the batch's lastInterestRateAdjTime plus INTEREST_RATE_ADJ_COOLDOWN; a batch rate change before it adds ${fee} to the batch's debt.`,
    formula: "batch lastInterestRateAdjTime + INTEREST_RATE_ADJ_COOLDOWN",
    inputs: [clockInput("batch lastInterestRateAdjTime", clock, chainId), COOLDOWN_INPUT],
    source: { block: clock.row.blockNumber, txHash: clock.row.txHash },
  };
}

/** The event page each start opens, as its tooltip names it. */
const STARTED_EVENT: Record<CooldownStart, string> = {
  open: "Opening event →",
  "open-batch": "Opening event →",
  rate: "Rate change event →",
  join: "Batch join event →",
  leave: "Batch leave event →",
  "batch-rate": "Batch rate change event →",
};

/** The words for the row that set a clock, linked to its event page: a
 *  LinkedValue (anatomy L14) whose tooltip names that page. */
export function CooldownEventLink({
  clock,
  positionPath,
  onChoose,
}: {
  clock: RateCooldownClock;
  positionPath: string;
  /** The page chose the event in its timeline. */
  onChoose?: () => void;
}) {
  const pane = useEventPane();
  const choose = () => {
    pane?.choose(clock.row.id);
    onChoose?.();
  };
  return (
    <LinkedValue
      href={`${positionPath}/event/${encodeURIComponent(clock.row.id)}`}
      tip={STARTED_EVENT[clock.start]}
      onFollow={pane ? choose : undefined}
      label={STARTED[clock.start]}
      className="underline decoration-dotted underline-offset-2"
      dataAttrs={{ "data-rate-cooldown-event": clock.row.id }}
    >
      {STARTED[clock.start]}
    </LinkedValue>
  );
}

/** The row's sentences in a deployment's words (`terms`: Liquity V2's, or a
 *  fork's), so the row names the fee as the Learn more does. */
export function rateCooldownWords(batched: boolean, terms: LiquityFamilyTerms) {
  const { fee, size } = cooldownFeeWords(terms);
  return {
    fee,
    rule: batched
      ? `Until then, leaving the batch at any other rate adds ${fee} to the debt${size}.`
      : `Until then, a rate change adds ${fee} to the debt${size}.`,
    same: batched ? "Leaving at the batch's rate adds no fee." : "A change to the same rate adds no fee.",
    batchRule: `A batch rate change before then adds ${fee} to the batch's debt, shared across its Troves.`,
  };
}

/** The open row's words: the rule until the end date, the same-rate line and
 *  the Learn more link. */
export function RateCooldownBody({
  batched,
  terms,
  onLearnMore,
}: {
  batched: boolean;
  terms: LiquityFamilyTerms;
  onLearnMore: () => void;
}) {
  const words = rateCooldownWords(batched, terms);
  return (
    <p>
      <span data-rate-cooldown-fee="">{words.rule}</span> <span data-rate-cooldown-same="">{words.same}</span>{" "}
      <button
        type="button"
        onClick={onLearnMore}
        className={`cursor-pointer focus-ring rounded-sm ${EXPLAIN_TEXT}`}
        data-rate-cooldown-learn-more=""
      >
        Learn more
      </button>
    </p>
  );
}

/** This Trove's clocks, after the Learn more's shared text: the events that
 *  set them, linked, the deadline with its receipt, and the delegate's
 *  cooldown on the batch rate where it runs. */
export function RateCooldownClocks({
  state,
  terms,
  positionPath,
  onChoose,
}: {
  state: RateCooldown;
  terms: LiquityFamilyTerms;
  positionPath: string;
  onChoose?: () => void;
}) {
  const chainId = useChainId();
  const words = rateCooldownWords(state.batchManager != null, terms);
  const eventLink = (clock: RateCooldownClock) => (
    <CooldownEventLink clock={clock} positionPath={positionPath} onChoose={onChoose} />
  );
  const deadline = (
    <Prov info={deadlineProv(state, chainId, words.fee)} value={String(state.clock.endsAt)}>
      {dateTime(state.clock.endsAt)}
    </Prov>
  );
  return (
    <div className="space-y-3">
      {state.batchManager != null && state.clock.start === "batch-rate" ? (
        <p data-rate-cooldown-clock="">
          This Trove&apos;s clock started on {dateTime(state.troveClock.row.timestamp)}, when{" "}
          {eventLink(state.troveClock)}. The batch&apos;s clock started on {dateTime(state.clock.row.timestamp)}, when{" "}
          {eventLink(state.clock)}. The later one sets the end: {deadline}.
        </p>
      ) : (
        <p data-rate-cooldown-clock="">
          This Trove&apos;s clock started on {dateTime(state.clock.row.timestamp)}, when {eventLink(state.clock)}. The
          cooldown ends 7 days later: {deadline}.
        </p>
      )}
      {state.delegate && (
        <p data-rate-cooldown-delegate="">
          The {terms.delegate}&apos;s cooldown on the batch rate runs until{" "}
          <Prov info={delegateProv(state.delegate, chainId, words.fee)} value={String(state.delegate.endsAt)}>
            {dateTime(state.delegate.endsAt)}
          </Prov>
          . {words.batchRule}
        </p>
      )}
    </div>
  );
}

export function RateCooldownRow({
  state,
  now,
  positionPath,
  fork,
}: {
  state: RateCooldown;
  now: number;
  positionPath: string;
  /** A fork's names, terms and links (Ebisu, Asymmetry, Basedollar). */
  fork?: LiquityForkLearnMoreParams;
}) {
  const chainId = useChainId();
  const [learnOpen, setLearnOpen] = useState(false);
  const batched = state.batchManager != null;
  const terms = fork?.terms ?? LIQUITY_FAMILY_TERMS["liquity-v2"];
  const ends = dateTime(state.clock.endsAt);
  const left = cooldownLeft(state.clock.endsAt - now);
  const prov = deadlineProv(state, chainId, rateCooldownWords(batched, terms).fee);
  const content = liquityRateCooldownContent(
    fork ? { family: "fork", fork } : { family: "liquity-v2", protocolName: "Liquity V2" },
    batched,
  );

  return (
    <div
      data-anatomy="L7.3"
      data-note-item="rate-cooldown"
      data-rate-cooldown-ends={state.clock.endsAt}
      data-rate-cooldown-start={state.clock.start}
      data-rate-cooldown-batched={batched ? "" : undefined}
    >
      <NoteRowShell
        icon="cooldown"
        label={`Rate-change cooldown, ends ${ends}, ${left} left`}
        marker={{ attr: "data-rate-cooldown", value: state.clock.row.id }}
        spine={{ flankText: <span data-rate-cooldown-left="">{left}</span> }}
        header={
          <span className="block min-w-0 max-w-full text-sm text-rb-500 max-sm:text-xs" data-head-kind="">
            Rate-change cooldown
            {/* On a phone the end is in the opened row. */}
            <span className="max-sm:hidden">
              {" "}
              · ends{" "}
              <Prov info={prov} value={String(state.clock.endsAt)}>
                {ends}
              </Prov>
            </span>
          </span>
        }
        meta={null}
      >
        <div className="space-y-2.5 pb-3 pr-5 pt-3 text-sm max-sm:pt-1 max-sm:text-xs">
          <p className="sm:hidden" data-rate-cooldown-ends-line="">
            Ends{" "}
            <Prov info={prov} value={String(state.clock.endsAt)}>
              {ends}
            </Prov>
            .
          </p>
          <RateCooldownBody batched={batched} terms={terms} onLearnMore={() => setLearnOpen(true)} />
          <p className="text-xs text-rb-500">Not counted in this page&apos;s events.</p>
          {/* Inside the body, so its receipts open in the row's receipts scope. */}
          {learnOpen && (
            <LearnMoreModal
              content={content}
              onClose={() => setLearnOpen(false)}
              anatomy="L7.3"
              extra={
                <RateCooldownClocks
                  state={state}
                  terms={terms}
                  positionPath={positionPath}
                  onChoose={() => setLearnOpen(false)}
                />
              }
            />
          )}
        </div>
      </NoteRowShell>
    </div>
  );
}
