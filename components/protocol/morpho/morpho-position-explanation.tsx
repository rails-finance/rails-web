"use client";

// The Morpho position card's explanation (zone Z1): a lead ending in a period,
// then bullets under Holdings, Risk, Rate and History when two of them hold
// two or more bullets (rails-ops standards/prose-limits-and-zones.md 3.3). The
// words are content/morpho/event-prose.yaml's `position_words`; this file
// chooses which to say and draws each figure as the card does (its receipt, or
// the card's amount format). The open position's figures are the chain read at
// head; an ended position's are its replayed record. The mechanisms behind
// them are the card's "?" (position_* in the same file).
//
// Every figure is a value shown on the cards around the pane, in the loan
// token (the market oracle's numeraire); Morpho has no USD.

import { lifBonusText, lifText, morphoApy } from "@/lib/morpho/terms";
import type { ReactNode } from "react";
import type { MorphoChainPositionResponse } from "@/lib/api/fetch-morpho-position";
import { operatorLead, type ExternalActorSummary } from "@/lib/shared/external-actor";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { H, ProseExplainer } from "@/lib/shared/explainer-prose";
import { AmountText } from "@/components/shared/amount-text";
import { Prov } from "@/components/shared/provenance";
import { pct } from "@/components/shared/ratio-bar";
import { marketLabel } from "@/lib/morpho/asset-catalog";
import { morphoLtvProv } from "@/lib/morpho/position-provenance";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { arrangeByHeading } from "@/lib/shared/event-prose/nodes";
import { MORPHO_WORDS, positionWords } from "@/lib/morpho/event-templates";
import { morphoEndedBorrowing, morphoViewEmpty } from "@/lib/morpho/overview-state";
import { PastLineCopied } from "@/components/shared/position-page/past-line-more";
import { PAST_LINE_TITLE } from "@/lib/aave-family/past-line";
import { positionNodes } from "@/lib/morpho/position-nodes";
import { isMorphoEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { formatDate } from "@/lib/date";
import type { MorphoLastLife } from "@/lib/morpho/flows";
import type { MorphoPositionView } from "./morpho-position-card";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { newestActivityFolder } from "@/lib/shared/timeline-folder-reductions";
import { liquidationNext, pastLiquidationLine, sayKey } from "@/lib/shared/liquidation-next";
import { fallTextTenths } from "@/lib/shared/price-fall";
import { healthFactorProse } from "@/lib/shared/health-factor-text";

const GROUPS = ["holdings", "risk", "rate", "history"] as const;
type Group = (typeof GROUPS)[number];
type Bullet = { group: Group; node: ReactNode };

const arrange = (bullets: Bullet[]) => {
  const heading: Record<Group, string> = {
    holdings: positionWords("heading_holdings"),
    risk: positionWords("heading_risk"),
    rate: positionWords("heading_rate"),
    history: positionWords("heading_history"),
  };
  return arrangeByHeading(bullets, GROUPS, (g) => heading[g]);
};

const bulletOf = (group: Group, key: string, node: ReactNode): Bullet => ({
  group,
  node: <span key={key}>{node}</span>,
});

/** "3 times", "once", or "at least once" where the count is not known. */
const timesText = (n: number | null): string =>
  n == null || n <= 0
    ? MORPHO_WORDS.seizures_some
    : n === 1
      ? MORPHO_WORDS.seizures_once
      : `${n.toLocaleString("en-US")} ${MORPHO_WORDS.seizures_times}`;

/** The same with the day of the last one: "once on 6 Apr 2025", "3 times, last
 *  on 6 Apr 2025". */
const timesOnText = (n: number | null, at: number | null): string =>
  at == null
    ? timesText(n)
    : n === 1
      ? `${timesText(n)} ${MORPHO_WORDS.seizures_on} ${formatDate(at)}`
      : `${timesText(n)}${MORPHO_WORDS.seizures_last_on} ${formatDate(at)}`;

const txWord = (n: number) => (n === 1 ? MORPHO_WORDS.tx_one : MORPHO_WORDS.tx_many);
const eventWord = (n: number) => (n === 1 ? MORPHO_WORDS.event_one : MORPHO_WORDS.event_many);

/** The owner's transactions and the events the timeline lists from them. */
function countsBullet(txCount: number, eventsFromThem: number | null): ReactNode {
  return eventsFromThem != null && eventsFromThem >= txCount
    ? positionNodes("counts", {
        tx_count: <H>{txCount.toLocaleString("en-US")}</H>,
        tx_word: txWord(txCount),
        event_count: eventsFromThem.toLocaleString("en-US"),
        event_word: eventWord(eventsFromThem),
      })
    : positionNodes("counts_tx", {
        tx_count: <H>{txCount.toLocaleString("en-US")}</H>,
        tx_word: txWord(txCount),
      });
}

/** Past the liquidation line: who can act and for what, and whether anything
 *  can pause it. */
function pastLine(chain: MorphoChainPositionResponse): { next: ReactNode; pause: ReactNode | null } {
  const next = liquidationNext({
    who: "anyone",
    repay: "any",
    bonus: { kind: "figure", value: chain.lif - 1 },
    pause: { state: "none" },
  });
  return {
    next: positionNodes(sayKey(next.key, ["next_anyone_any_figure"]), {
      coll_symbol: chain.collateralSymbol,
      lif: lifText(chain.lif),
    }),
    pause: next.pauseKey ? positionNodes(sayKey(next.pauseKey, ["pause_none"])) : null,
  };
}

/** `pastLine`'s two sentences as one text, for the overview's Learn more. */
const pastText = (chain: MorphoChainPositionResponse): string =>
  [
    positionWords("next_anyone_any_figure", { coll_symbol: chain.collateralSymbol, lif: lifText(chain.lif) }),
    positionWords("pause_none"),
  ].join(" ");

/** What a liquidation takes over the debt it repays. */
const penaltyText = (chain: MorphoChainPositionResponse): string =>
  positionWords("penalty", { lif: lifText(chain.lif), penalty: lifBonusText(chain.lif) });

/** What a liquidation of this position does, for the page's Learn more and its
 *  copy: who can run it now where the position is past the line, else what it
 *  takes. Null where the read finds no debt, or where the overview says it in view. */
export function morphoLiquidationSaid(
  chain: MorphoChainPositionResponse | null,
): { title: string; text: string } | null {
  if (!chain || !(chain.currentDebt > 0)) return null;
  if (pastLiquidationLine(chain.healthFactor)) return { title: PAST_LINE_TITLE, text: pastText(chain) };
  return hasLtv(chain) ? { title: positionWords("penalty_title"), text: penaltyText(chain) } : null;
}

/** The events another account ran. `leadName`: the leading actor's ENS name. */
function operatorsLine(ext: ExternalActorSummary, leadName: string | null): ReactNode {
  const lead = operatorLead(ext, null, MORPHO_WORDS.operators_where);
  const external = ext.external.toLocaleString("en-US");
  const external_word = ext.external === 1 ? MORPHO_WORDS.external_one : MORPHO_WORDS.external_many;
  return leadName && ext.actors.length === 1
    ? positionNodes("operators_all", { lead, external, external_word, name: leadName })
    : leadName
      ? positionNodes("operators_most", { lead, external, external_word, name: leadName })
      : positionNodes("operators", { lead, external, external_word });
}

export function MorphoPositionExplanation({
  chain,
  txCount,
  eventCount,
  liquidationCount,
  everLiquidated,
  externalActivity,
}: {
  chain: MorphoChainPositionResponse;
  /** The timeline's event count, and how many of those are liquidations.
   *  Omit where the page cannot count the whole history. */
  eventCount?: number;
  liquidationCount?: number;
  /** The card's owner-transaction count (the activity chip's figure: DISTINCT
   *  txs excluding liquidation rows). Omit to skip. */
  txCount?: number;
  /** Whether the record carries liquidation seizures (the chip's flag). */
  everLiquidated?: boolean;
  /** Who executed the position's events: the timeline's externalActor()
   *  verdict, reduced over the whole history. Omit to skip the operator fact. */
  externalActivity?: ExternalActorSummary;
}) {
  // The two leading actors, reverse-resolved. A fixed pair of calls (rules of
  // hooks), which is also all the prose can name without becoming a list.
  const leadName = useEnsName(externalActivity?.actors[0]?.address ?? null);
  if (chain.chainStale) return null;

  const hasDebt = chain.currentDebt > 0;
  const hasColl = chain.collateral > 0;
  const hf = chain.healthFactor;
  const drop = hf != null && hf > 1 ? fallTextTenths(1 - 1 / hf) : null;
  const loan = chain.loanSymbol;
  const coll = chain.collateralSymbol;

  // The status lead: subject-first, one sentence, ending in a period.
  let lead: ReactNode = null;
  if (hasDebt) {
    lead = positionNodes("lead_debt", {
      debt: (
        <H>
          <AmountText value={chain.currentDebt} />
        </H>
      ),
      loan_symbol: loan,
      coll: (
        <H>
          <AmountText value={chain.collateral} />
        </H>
      ),
      coll_symbol: coll,
    });
  } else if (hasColl) {
    lead = positionNodes("lead_collateral", {
      coll: (
        <H>
          <AmountText value={chain.collateral} />
        </H>
      ),
      coll_symbol: coll,
    });
  }

  const bullets: Bullet[] = [];

  if (hasDebt && chain.oraclePrice > 0)
    bullets.push(
      bulletOf(
        "holdings",
        "worth",
        positionNodes("coll_worth", { coll_value: <AmountText value={chain.collateralValue} />, loan_symbol: loan }),
      ),
    );

  if (hasColl && !hasDebt) bullets.push(bulletOf("risk", "no-debt", positionNodes("no_debt")));

  if (hasDebt && hf != null) {
    const health =
      hf < 1
        ? positionNodes("health_below", { hf: healthFactorProse(hf) })
        : drop != null
          ? positionNodes("health_drop", { hf: healthFactorProse(hf), coll_symbol: coll, drop: <H>{drop}</H> })
          : null;
    if (health) bullets.push(bulletOf("risk", "health", health));
  }
  // Past the line: who can act and for what (ui-jobs 908). The LIF is stated
  // here, so the penalty bullet below steps aside.
  const past = hasDebt && pastLiquidationLine(hf);
  if (past) {
    const { next, pause } = pastLine(chain);
    bullets.push(bulletOf("risk", "next", next));
    if (pause) bullets.push(bulletOf("risk", "pause", pause));
  }

  if (hasDebt && chain.maxBorrow > chain.currentDebt)
    bullets.push(
      bulletOf(
        "risk",
        "capacity",
        positionNodes("capacity", {
          capacity: <AmountText value={chain.maxBorrow - chain.currentDebt} />,
          loan_symbol: loan,
        }),
      ),
    );
  else if (hasColl && !hasDebt && chain.maxBorrow > 0)
    bullets.push(
      bulletOf(
        "risk",
        "capacity",
        positionNodes("capacity_idle", { capacity: <AmountText value={chain.maxBorrow} />, loan_symbol: loan }),
      ),
    );

  if (hasDebt && !past) bullets.push(bulletOf("risk", "penalty", penaltyText(chain)));

  if (hasDebt && chain.borrowApr > 0)
    bullets.push(
      bulletOf(
        "rate",
        "rate",
        positionNodes("rate", {
          apr: `${(morphoApy(chain.borrowApr) * 100).toFixed(2)}%`,
          cost: <AmountText value={chain.currentDebt * morphoApy(chain.borrowApr)} />,
          loan_symbol: loan,
        }),
      ),
    );

  // The counts, said plainly: the owner's transactions behind the timeline's
  // events (one transaction can carry several), and the liquidations, which
  // are done to the position.
  if (txCount != null && txCount > 0) {
    const ownEvents = eventCount != null ? eventCount - (liquidationCount ?? 0) : null;
    bullets.push(bulletOf("history", "tx-count", countsBullet(txCount, ownEvents)));
  }
  if ((liquidationCount ?? 0) > 0 || everLiquidated)
    bullets.push(
      bulletOf(
        "history",
        "liquidated",
        positionNodes("liquidated_count", { seizures: timesText(liquidationCount ?? null) }),
      ),
    );

  // Who has been operating the position. It sits beside the counts: a position
  // run by an authorized account reads as alarming until the reader is told
  // the owner granted it (the card's "?" says how). The denominator comes
  // from operatorLead, which compares events with the transactions beside it.
  const ext = externalActivity;
  if (ext && ext.external > 0) bullets.push(bulletOf("history", "operators", operatorsLine(ext, leadName)));

  if (lead == null && bullets.length === 0) return null;

  return <ProseExplainer paragraph={lead} items={arrange(bullets)} />;
}

// ── the terminal pane: a closed or liquidated position narrated from the
// replay and the timeline already on the page (no chain overlay needed) ──────

/** What liquidations did to an ended position: how often its collateral was
 *  seized and what followed, and the debt left with no collateral. */
export function liquidationRecord(
  v: MorphoPositionView,
  events: BaseActivityEvent[],
  folders: readonly ServedFolder[] | null | undefined,
  liqCount: number | undefined,
  /** The last seizure of the life told. Absent while the lives are not read: a
   *  loaded seizure may be an earlier life's. */
  lifeSeizedAt?: number | null,
): {
  endedBySeizure: boolean;
  /** The last seizure, before the event that emptied the position; null where
   *  the page has not read it. */
  seizedAt: number | null;
  seizures: ReactNode | null;
  badDebt: ReactNode | null;
} {
  const morpho = events.filter(isMorphoEvent);
  // The newest activity overall: a served folder's last member when it is
  // newer than every loaded row, the loaded row otherwise. Morpho's two
  // folder kinds are `liquidation` (pure seizures) and `owner_run` (the
  // position's supply, withdraw, borrow and repay), so `kind` alone says which
  // one ended it.
  const newestFolder = newestActivityFolder(morpho, folders);
  const lastType = newestFolder ? null : morpho.length > 0 ? morpho[morpho.length - 1].context.data.eventType : null;
  // How the record ended: the liquidated status only says seizures exist
  // somewhere in the record (709 of 1,535 liquidated-status positions ended
  // with the seizure; the rest were closed by the owner afterwards).
  const endedBySeizure = newestFolder ? newestFolder.kind === "liquidation" : lastType === "liquidation";
  // What the owner did after the last seizure, where that seizure is a loaded
  // row (a seizure inside a folder leaves the rows after it unread here).
  const lastLiqIdx = morpho.map((e) => e.context.data.eventType).lastIndexOf("liquidation");
  const lastLiqNewest =
    lastLiqIdx >= 0 &&
    !(folders ?? []).some((f) => f.kind === "liquidation" && f.lastBlock > morpho[lastLiqIdx].blockNumber);
  const after = lastLiqNewest ? morpho.slice(lastLiqIdx + 1).map((e) => e.context.data.eventType) : [];
  const seizedAt = lifeSeizedAt ?? null;
  const repaidAfter = after.includes("repay");
  const withdrawnAfter = after.includes("withdraw_collateral");
  // The split the timeline cannot show: the Liquidate log's cleared figure
  // merges repaid + badDebt, so the written-off share rides a separate
  // backend sum (morpho_liquidation.bad_debt_assets). Stated only when it exists:
  // most liquidated records cleared fully against their collateral.
  const badDebt =
    v.badDebt > 0 && !v.loanDecimalsUnread
      ? positionNodes("bad_debt", { bad_debt: <AmountText value={v.badDebt} />, loan_symbol: v.loanSymbol })
      : null;
  if (!v.everLiquidated) return { endedBySeizure, seizedAt: null, seizures: null, badDebt };
  const seizures = timesOnText(liqCount ?? null, endedBySeizure ? null : seizedAt);
  return {
    endedBySeizure,
    seizedAt,
    seizures: endedBySeizure
      ? positionNodes("seizures_emptied", { seizures })
      : withdrawnAfter
        ? repaidAfter
          ? positionNodes("seizures_repaid", { seizures })
          : positionNodes("seizures_withdrew", { seizures })
        : positionNodes("seizures_closed", { seizures }),
    badDebt,
  };
}

/** The most an ended position held and owed; null where neither is known.
 *  `both` names the sentence for the two together. */
function peaksLine(v: MorphoPositionView, both: "peaks_both" | "peaks_most" = "peaks_both"): ReactNode | null {
  // A peak in a token whose decimals did not load is not stated.
  const hasColl = v.peakCollateral > 0 && v.collateralSymbol != null && !v.collateralDecimalsUnread;
  const hasDebt = v.peakBorrowed > 0 && !v.loanDecimalsUnread;
  // The highest debt owed at an event (interest included), where the page
  // loaded the whole history; the principal peak otherwise.
  const owed = v.peakDebtOwed != null && v.peakDebtOwed > 0;
  const peak_coll = (
    <H>
      <AmountText value={v.peakCollateral} />
    </H>
  );
  const peak_debt = (
    <H>
      <AmountText value={owed ? v.peakDebtOwed! : v.peakBorrowed} />
    </H>
  );
  const coll_symbol = v.collateralSymbol ?? v.loanSymbol;
  const loan_symbol = v.loanSymbol;
  if (hasColl && hasDebt)
    return both === "peaks_both"
      ? positionNodes(owed ? "peaks_both" : "peaks_both_principal", { peak_coll, coll_symbol, peak_debt, loan_symbol })
      : positionNodes(owed ? "peaks_most" : "peaks_most_principal", { peak_coll, coll_symbol, peak_debt, loan_symbol });
  // Peaks of the last life alone say nothing of a debt before it.
  if (hasColl) return positionNodes(v.peaksFrom != null ? "peaks_coll_last" : "peaks_coll", { peak_coll, coll_symbol });
  return hasDebt ? positionNodes(owed ? "peaks_debt" : "peaks_debt_principal", { peak_debt, loan_symbol }) : null;
}

export function MorphoClosedPositionExplanation({
  v,
  events,
  folders,
  eventCount,
  liquidationCount,
}: {
  v: MorphoPositionView;
  /** The timeline's whole event count; omit where the page cannot count it. */
  eventCount?: number;
  /** The liquidations in the whole history: the loaded rows plus the members
   *  of every served liquidation folder. Omit where the page cannot count the
   *  whole history; the pane then states no number. */
  liquidationCount?: number;
  /** The position's timeline (morpho events, ascending): the pane reads how
   *  the record ended from the rows already fetched. */
  events: BaseActivityEvent[];
  /** Every folder the index served, whole and unfiltered: the position's
   *  newest activity can sit inside one, so the closure attribution below
   *  reads it before falling back to the last loaded row. */
  folders?: readonly ServedFolder[] | null;
}) {
  if (v.status === "open") return null;

  const liqCount = liquidationCount;
  const { endedBySeizure, seizures, badDebt } = liquidationRecord(v, events, folders, liqCount);

  const lead = positionNodes(
    endedBySeizure
      ? "closed_lead_emptied"
      : v.everLiquidated
        ? "closed_lead_liquidated"
        : v.peakBorrowed > 0
          ? "closed_lead_repaid"
          : "closed_lead_no_debt",
  );

  const bullets: Bullet[] = [];

  const peaks = peaksLine(v);
  if (peaks) bullets.push(bulletOf("history", "peaks", peaks));

  if (seizures) bullets.push(bulletOf("history", "seizures", seizures));
  if (badDebt) bullets.push(bulletOf("history", "bad-debt", badDebt));

  // The counts: the owner's transactions behind the timeline's events (one
  // transaction can carry several), and the liquidations.
  const ownerEvents = eventCount != null && liqCount != null ? eventCount - liqCount : null;
  bullets.push(bulletOf("history", "closure", countsBullet(v.txCount, ownerEvents)));

  return <ProseExplainer paragraph={lead} items={arrange(bullets)} />;
}

// ── the overview's note: the lines the position page keeps under its summary ──

/** The live read has a loan-to-value to state. */
const hasLtv = (chain: MorphoChainPositionResponse): boolean =>
  chain.currentDebt > 0 && chain.maxBorrow > 0 && chain.ltv != null && chain.ltv > 0;

/** The loan-to-value against the market's LLTV; null where the read gives
 *  none. */
function ltvLine(chain: MorphoChainPositionResponse): ReactNode | null {
  if (!hasLtv(chain) || chain.ltv == null) return null;
  const coords = {
    marketId: chain.marketId,
    marketLabel: marketLabel(chain.loanSymbol, chain.collateralSymbol, chain.lltv === 0),
  };
  return positionNodes("ltv", {
    ltv: (
      <H>
        <Prov info={morphoLtvProv(chain, coords, serverReadOf(chain))}>{pct(chain.ltv)}</Prov>
      </H>
    ),
    lltv: <H>{pct(chain.lltv)}</H>,
  });
}

type NoteLine = [string, ReactNode];

export interface MorphoPast {
  events: BaseActivityEvent[];
  folders?: readonly ServedFolder[] | null;
  /** The liquidations in the whole history; omit where it is not in hand. */
  liquidationCount?: number;
  /** The time the position was last open; null while the whole history is not
   *  in hand. */
  life: MorphoLastLife | null;
}

/** The position as its last life left it: the liquidations inside that life
 *  alone, where the life is known. */
const ofLastLife = (v: MorphoPositionView, past: MorphoPast) => ({
  v: past.life ? { ...v, everLiquidated: past.life.seizures > 0 } : v,
  count: past.life?.seizures ?? past.liquidationCount,
});

const recordOf = (v: MorphoPositionView, past: MorphoPast) => {
  const last = ofLastLife(v, past);
  return liquidationRecord(last.v, past.events, past.folders, last.count, past.life?.seizedAt);
};

/** Whether a liquidation left the position empty. */
export function morphoEmptied(v: MorphoPositionView, past: MorphoPast): boolean {
  return v.status === "liquidated" && recordOf(v, past).endedBySeizure;
}

/** When a liquidated position was last liquidated; null where the page has not
 *  read it, and for any other outcome. */
export function morphoSeizedAt(v: MorphoPositionView, past: MorphoPast): number | null {
  if (v.status !== "liquidated") return null;
  const { endedBySeizure, seizedAt } = recordOf(v, past);
  return seizedAt ?? (endedBySeizure ? v.lastTs : null);
}

/** The liquidations of an earlier life, where the position was opened again. */
function earlierLines(past: MorphoPast): NoteLine[] {
  const before = past.life?.before;
  if (!before) return [];
  const when = formatDate(before.last);
  return [
    [
      "earlier",
      before.seizures === 1
        ? positionNodes("earlier_seized_once", { when })
        : positionNodes("earlier_seized", { seizures: timesText(before.seizures), when }),
    ],
  ];
}

/** What an ended position's liquidations did, then an earlier life's. */
function endedLines(v: MorphoPositionView, past: MorphoPast): NoteLine[] {
  const { seizures, badDebt } = recordOf(v, past);
  return [
    ...(seizures ? [["seizures", seizures] satisfies NoteLine] : []),
    ...(badDebt ? [["bad-debt", badDebt] satisfies NoteLine] : []),
    ...earlierLines(past),
  ];
}

/** The note's lines as one paragraph, with the card's line on the debt. */
function OverviewNote({ said, debtBasis }: { said: NoteLine[]; debtBasis?: ReactNode }) {
  if (said.length === 0 && !debtBasis) return null;
  return (
    <div className="text-sm leading-6 text-ink-body" data-morpho-overview-note="">
      {said.length > 0 && (
        <p>
          {said.map(([key, node], i) => (
            <span key={key} data-morpho-note={key}>
              {i > 0 && " "}
              {node}
            </span>
          ))}
        </p>
      )}
      {debtBasis}
    </div>
  );
}

/** The note where a supply is all that is left: how the borrowing ended, the
 *  most it held and owed, and that the supply's events are not listed. */
export function MorphoEndedBorrowingNote({
  v: held,
  past,
  externalActivity,
}: {
  v: MorphoPositionView;
  past: MorphoPast;
  externalActivity?: ExternalActorSummary;
}) {
  const leadName = useEnsName(externalActivity?.actors[0]?.address ?? null);
  const v = morphoEndedBorrowing(held, past.life);
  // The index still has the borrowing open: the events that ended it are not listed yet.
  const listed = v.status === "closed" || v.status === "liquidated";
  const at = past.life?.to ?? v.lastTs;
  const peaks = listed ? peaksLine(v, "peaks_most") : null;
  const ended = at ? formatDate(at) : "—";
  const how = !listed
    ? positionNodes("borrowing_unlisted")
    : morphoEmptied(v, past)
      ? positionNodes("borrowing_liquidated", { ended })
      : ofLastLife(v, past).v.everLiquidated
        ? positionNodes("borrowing_closed", { ended })
        : v.peakBorrowed > 0
          ? positionNodes("borrowing_repaid", { ended })
          : positionNodes("borrowing_none", { ended });
  const said: NoteLine[] = [
    ["ended", how],
    ...(listed ? endedLines(v, past) : earlierLines(past)),
    ...(peaks ? [["peak", peaks] satisfies NoteLine] : []),
  ];
  if (externalActivity && externalActivity.external > 0)
    said.push(["operators", operatorsLine(externalActivity, leadName)]);
  said.push(["supply-events", positionNodes("supply_events")]);
  return <OverviewNote said={said} />;
}

/** What the overview's figures do not say: the loan-to-value, what a
 *  liquidation takes or took, what a debt figure counts, who else ran the position, and its supply. */
export function MorphoOverviewNote({
  v,
  chain,
  liveFailed,
  liveEmpty,
  past,
  externalActivity,
  debtBasis,
  supply,
}: {
  v: MorphoPositionView;
  /** The live market read; null while it is out. */
  chain: MorphoChainPositionResponse | null;
  /** The live read ended with nothing. */
  liveFailed: boolean;
  /** The live read, from the newest listed event on, finds nothing left
   *  (`morphoLiveEmpty`). */
  liveEmpty?: boolean;
  past: MorphoPast;
  externalActivity?: ExternalActorSummary;
  /** The card's line on what the debt's interest is counted to. */
  debtBasis?: ReactNode;
  /** The live supply and its rate, where the account supplies too. */
  supply: { amount: ReactNode; rate: ReactNode } | null;
}) {
  const leadName = useEnsName(externalActivity?.actors[0]?.address ?? null);
  const ended = v.status === "closed" || v.status === "liquidated";
  const said: NoteLine[] = [];
  const ltv = chain && !ended ? ltvLine(chain) : null;
  if (ended) {
    said.push(...endedLines(v, past));
    if (v.peakDebtOwed != null && v.peakDebtOwed > 0) said.push(["peak", positionNodes("peak_owed")]);
    else if (v.peakBorrowed > 0 && !v.peaksPartial) said.push(["peak", positionNodes("peak_principal")]);
  } else if (morphoViewEmpty(v)) {
    if (liveEmpty) said.push(["live-empty", positionNodes("live_empty")]);
  } else if (chain && chain.currentDebt > 0) {
    const behind = morphoLiquidationSaid(chain);
    const copied = behind && <PastLineCopied {...behind} />;
    if (pastLiquidationLine(chain.healthFactor)) {
      said.push([
        "health",
        <>
          {positionNodes("health_below", { hf: healthFactorProse(chain.healthFactor) })}
          {copied}
        </>,
      ]);
      if (ltv) said.push(["ltv", ltv]);
    } else if (ltv)
      said.push([
        "ltv",
        <>
          {ltv}
          {copied}
        </>,
      ]);
    else said.push(["penalty", penaltyText(chain)]);
  } else if (chain && chain.collateral > 0) said.push(["no-debt", positionNodes("no_debt")]);
  if (!ended) {
    const last = ofLastLife(v, past);
    if ((last.count ?? 0) > 0 || last.v.everLiquidated)
      said.push([
        "liquidated",
        positionNodes("liquidated_count", {
          seizures: timesOnText(last.count ?? null, past.life?.seizedAt ?? null),
        }),
      ]);
    said.push(...earlierLines(past));
  }
  if (externalActivity && externalActivity.external > 0)
    said.push(["operators", operatorsLine(externalActivity, leadName)]);
  if (supply)
    said.push(
      ["supply", positionNodes("supplies_too", { supply: supply.amount, loan_symbol: v.loanSymbol, apr: supply.rate })],
      ["supply-events", positionNodes("supply_events")],
    );
  // A supply is on the live read alone.
  if ((ended || morphoViewEmpty(v)) && liveFailed) said.push(["live-unread", positionNodes("live_unread")]);
  return <OverviewNote said={said} debtBasis={debtBasis} />;
}

/** The overview's summary where the position only supplies. */
export const morphoSupplyLine = (o: { supply: ReactNode; loanSymbol: string; market: string; rate: ReactNode }) =>
  positionNodes("supplies_only", { supply: o.supply, loan_symbol: o.loanSymbol, market: o.market, apr: o.rate });

/** The empty timeline's line where the live read finds a supply. */
export const morphoSupplyEventsLine = (): ReactNode => positionNodes("supply_events");

/** The empty timeline's line where the live read, the one source for a
 *  supply, did not answer. */
export const morphoLiveUnreadLine = (): ReactNode => positionNodes("live_unread");
