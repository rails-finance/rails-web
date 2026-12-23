"use client";

// Plain-language, data-driven explanation of an f(x) position — narration of
// the same figures the card asserts, under the explanation-copy charter: what
// each number MEANS, never how it was read. f(x) sets the pane's three moods:
// the pool's own current figures are present (collateral, fxUSD debt, debt
// ratio), still pending — the card shows dashes, the mode pill decides from
// the event-implied debt (commit dbe0868), and this pane must describe the
// position from what IS present without asserting figures the pool hasn't
// stated — or the position is closed, where the settled zeros and the
// reconciliation footnote carry the ending's story (the socialized clears
// and, on a liquidated position, the bad-debt write-off). Debt stays fxUSD
// throughout — it is never equated to dollars.
//
// Bold figures are the card-chrome twins (the collateral/debt headlines, the
// debt ratio, the collateral's USD footnote, the implied/socialized figures on
// the debt footnote, the meta counts) — byte-identical format calls, so the
// reader can walk each one back to the card (charter §3 reverse-completeness).

import type { FxPositionView } from "@/components/protocol/fx/fx-position-card";
import { formatUsd } from "@/lib/shared/format-event";
import { fxAnchorOf, fxPositionCollUsd, fxSeizedUsd } from "@/lib/fx/usd-receipt";
import { centsOf, priceText, shownUsd } from "@/lib/shared/shown-usd";
import { H, ProseExplainer } from "@/lib/shared/explainer-prose";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { operatorLead, type ExternalActorSummary } from "@/lib/shared/external-actor";
import { AmountText } from "@/components/shared/amount-text";
import { Prov } from "@/components/shared/provenance";
import { useFxPoolTerms, useFxPricesAt } from "@/lib/fx/use-event-state";
import { formatNumber } from "@/lib/utils/format";
import type { FxNoTxParts } from "@/lib/fx/no-tx-parts";
import { formatDate } from "@/lib/date";
import { fxEndedLiquidated } from "@/lib/fx/loans";
import { FX_LIQUIDATION_RULE } from "@/lib/fx/row-figures";
import { fxBountyWords, fxPastLineWords } from "@/lib/fx/statement-words";
import { liquidationNext, sayKey } from "@/lib/shared/liquidation-next";

/** "5,568.943 fxUSD by rebalances, 355.055 by redemptions and …": each part
 *  of the debt the pool moved, where it is there. */
function partsWords(p: FxNoTxParts): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const f = (n: number) => <AmountText value={n} />;
  if (p.rebalances && p.rebalances.debt > 0.0005) out.push(<>rebalances cleared {f(p.rebalances.debt)} fxUSD</>);
  if (p.redemptions && p.redemptions.debt > 0.0005) out.push(<>redemptions {f(p.redemptions.debt)}</>);
  if (p.poolLiquidations && p.poolLiquidations.debt > 0.0005)
    out.push(
      <>
        a pool-wide liquidation {f(p.poolLiquidations.debt)}, of which its keeper repaid at most{" "}
        {f(p.poolLiquidations.poolRepaid ?? 0)} across the pool and the rest was written off
      </>,
    );
  if (p.leftUnpaid > 0.0005) out.push(<>{f(p.leftUnpaid)} was written off at its liquidation</>);
  if (p.badDebt > 0.0005) out.push(<>other positions&rsquo; bad debt added {f(p.badDebt)}</>);
  return out;
}

const joinParts = (items: React.ReactNode[]) =>
  items.map((it, i) => (
    <span key={i}>
      {i > 0 ? (i === items.length - 1 ? " and " : ", ") : ""}
      {it}
    </span>
  ));

export interface FxRowKinds {
  rebalances: number;
  redemptions: number;
  poolLiquidations: number;
  transfers: number;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "17 transactions, 1 ownership transfer and 2 rebalances": the rows by kind. */
function timelineKinds(rows: number, k: FxRowKinds | undefined, emptyLiquidations: number): string {
  const kinds = [
    k?.transfers ? plural(k.transfers, "ownership transfer") : null,
    k?.rebalances ? plural(k.rebalances, "rebalance") : null,
    k?.redemptions ? plural(k.redemptions, "redemption") : null,
    k?.poolLiquidations ? plural(k.poolLiquidations, "pool-wide liquidation") : null,
    emptyLiquidations > 0 ? plural(emptyLiquidations, "liquidation call") + " that found nothing left to take" : null,
  ].filter((x): x is string => x != null);
  const base =
    rows -
    (k ? k.transfers + k.rebalances + k.redemptions + k.poolLiquidations : 0) -
    (emptyLiquidations > 0 ? emptyLiquidations : 0);
  const all = [plural(base, "transaction"), ...kinds];
  return all.length === 1 ? all[0] : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`;
}

export function FxPositionExplanation({
  v,
  parts,
  emptyLiquidations = 0,
  externalActivity,
  timelineRows,
  rowKinds,
}: {
  v: FxPositionView;
  /** What moved the debt without a transaction, part by part. */
  parts?: FxNoTxParts | null;
  /** Liquidation rows that took nothing (not in the card's count). */
  emptyLiquidations?: number;
  /** Who executed the position's events, reduced over its whole history with
   *  the same predicate the event cards render (summariseFxExternalActors).
   *  Omit to skip the operator bullet. */
  externalActivity?: ExternalActorSummary;
  /** Rows on the rendered timeline. It carries MORE than the position's own
   *  emitted events (derived tick rebalances, ownership handovers), so the
   *  events bullet names both counts instead of letting them contradict. */
  timelineRows?: number;
  /** The timeline's rows that are not the position's own transactions, by kind. */
  rowKinds?: FxRowKinds;
}) {
  // Hooks first — the pane has several early returns below.
  const leadName = useEnsName(externalActivity?.actors[0]?.address ?? null);
  const secondName = useEnsName(externalActivity?.actors[1]?.address ?? null);
  const terms = useFxPoolTerms(v.status === "open" ? v.pool : null);
  const pxRead = useFxPricesAt(v.pool, v.positionId, v.status === "open" ? v.settled.block : null, true);
  const px =
    pxRead?.anchorPrice != null && pxRead.minPrice != null
      ? { anchor: Number(pxRead.anchorPrice) / 1e18, min: Number(pxRead.minPrice) / 1e18 }
      : null;
  // The collateral's dollars as the card draws them: the shown product at the
  // anchor leg of the settled block (ui-jobs 743).
  const collUsd = fxPositionCollUsd(v, fxAnchorOf(pxRead, v.settled.block));

  const isClosed = v.status === "closed";
  const hasEvents = v.activity.eventCount > 0;
  const pending = v.settled.debts == null;
  const implied = v.impliedDebt.amount;

  // The last loan's liquidations where the rows know it, else the whole record's.
  const liquidations = v.lastLoan?.liquidations ?? v.liquidationCount;
  const earlier = v.lastLoan?.before ?? null;

  const bullets: React.ReactNode[] = [];
  let lead: React.ReactNode;

  if (isClosed) {
    // ── the closed mood: the settled read carries zeros on both sides ───────
    // The outcome pill's claim (liquidated when its last loan was, closed
    // otherwise) is narrated here; the reconciliation
    // footnote's figures get their story — on a liquidated position the gap
    // IS the crash: socialized clears and the final bad-debt write-off.
    lead = fxEndedLiquidated(v) ? (
      <>
        This position is closed after <H>{liquidations}</H> liquidation
        {liquidations === 1 ? "" : "s"}. The pool&rsquo;s figures stand at zero collateral and zero fxUSD debt.
      </>
    ) : (
      <>This position is closed. The pool&rsquo;s figures stand at zero collateral and zero fxUSD debt.</>
    );

    if (hasEvents) {
      const diff = v.socializedDebt ?? implied - (v.settled.debts ?? 0);
      if (implied < 0) {
        bullets.push(
          <span key="socialized">
            Its own events net to{" "}
            <H>
              <AmountText value={implied} /> fxUSD
            </H>
            : more debt left through its transactions than arrived, because other positions&rsquo; bad debt, which the
            pool adds to every position, raised its debt with no transaction of its own and its repayments and
            liquidation cleared that too. The <AmountText value={Math.abs(diff)} /> fxUSD difference is that debt.
          </span>,
        );
      } else if (Math.abs(diff) > 1e-9 && parts && partsWords(parts).length > 0) {
        bullets.push(
          <span key="socialized">
            Its transactions add up to{" "}
            <H>
              <AmountText value={implied} /> fxUSD
            </H>{" "}
            of debt, and all of it left without the owner&rsquo;s transaction: {joinParts(partsWords(parts))}.
          </span>,
        );
      } else if (Math.abs(diff) > 1e-9) {
        bullets.push(
          <span key="socialized">
            Its transactions add up to{" "}
            <H>
              <AmountText value={implied} /> fxUSD
            </H>{" "}
            of debt, and all of it left without the owner&rsquo;s transaction
            {v.everLiquidated
              ? ": rebalances cleared it, and at liquidation the debt the collateral could not cover was added to the other positions"
              : ", cleared by rebalances"}
            .
          </span>,
        );
      }
    } else {
      bullets.push(
        <span key="no-events">
          It has no recorded events: it was created by a path that logs nothing, so the pool&rsquo;s settled figures are
          its whole record.
        </span>,
      );
    }
  } else if (pending && !hasEvents) {
    // The empty floor: nothing recorded, nothing stated by the pool — a
    // verdict that narrates nothing else keeps its period (charter §4).
    return (
      <ProseExplainer
        paragraph={
          <>
            This position has no recorded events and the pool&rsquo;s figures have not arrived yet, so there is nothing
            to describe until they do.
          </>
        }
      />
    );
  } else if (pending) {
    // ── the pending mood: the pool's own figure hasn't arrived ──────────────
    lead =
      implied > 0 ? (
        <>This position is borrowing fxUSD, with the pool&rsquo;s current figures still to arrive.</>
      ) : (
        <>
          This position&rsquo;s events show no outstanding fxUSD debt, and the pool&rsquo;s current figures are still to
          arrive.
        </>
      );

    if (implied > 0) {
      bullets.push(
        <span key="implied">
          Its own events add up to{" "}
          <H>
            <AmountText value={implied} /> fxUSD
          </H>{" "}
          of debt: a running total of what it borrowed and repaid, not the exact amount owed now.
        </span>,
      );
    }
    bullets.push(
      <span key="dashes">
        Collateral, debt and the LTV show dashes until the pool&rsquo;s figure arrives. f(x) moves every position with
        pool-wide funding charged on its collateral, tick rebalances and write-offs that leave no event of the
        position&rsquo;s own, so only the pool&rsquo;s figure can say what it holds now.
      </span>,
    );
  } else {
    // ── the settled mood: the pool's own figures are on the card ────────────
    const colls = v.settled.colls;
    const debts = v.settled.debts as number;
    const hasDebt = debts > 0;

    lead =
      colls != null && hasDebt ? (
        <>
          This position holds{" "}
          <H>
            <AmountText value={colls} format="compact" /> {v.normalizedSymbol}
          </H>{" "}
          of collateral against{" "}
          <H>
            <AmountText value={debts} format="compact" /> fxUSD
          </H>{" "}
          of debt.
        </>
      ) : colls != null ? (
        <>
          This position holds{" "}
          <H>
            <AmountText value={colls} format="compact" /> {v.normalizedSymbol}
          </H>{" "}
          of collateral and owes nothing.
        </>
      ) : (
        <>
          This position owes{" "}
          <H>
            <AmountText value={debts} format="compact" /> fxUSD
          </H>
          .
        </>
      );

    const anchorAt =
      px?.anchor ?? (hasDebt && v.settled.debtRatio && colls ? debts / (colls * v.settled.debtRatio) : null);
    if (collUsd) {
      bullets.push(
        <span key="usd">
          At the oracle&rsquo;s anchor price, {priceText(collUsd.price)} per {v.normalizedSymbol}, that collateral is
          worth{" "}
          <Prov info={collUsd.prov}>
            <H>{formatUsd(collUsd.usd)}</H>
          </Prov>
          .
        </span>,
      );
    }

    if (hasDebt && v.settled.debtRatio != null && colls != null && colls > 0 && anchorAt != null) {
      const ratio = v.settled.debtRatio;
      const line = (r: number) => `${(r * 100).toFixed(1).replace(/\.0$/, "")}%`;
      bullets.push(
        <span key="ratio">
          The pool puts the LTV at <H>{(ratio * 100).toFixed(1)}%</H>: the debt as a share of the collateral&rsquo;s
          value at the anchor price,{" "}
          {px?.anchor != null ? (
            <>
              {priceText(anchorAt)} per {v.normalizedSymbol}.
            </>
          ) : (
            <>
              {priceText(anchorAt)} per {v.normalizedSymbol}, derived from the pool&rsquo;s figures as debts ÷
              (collateral × LTV).
            </>
          )}
          {px ? (
            <>
              {" "}
              The pool judges its lines at the oracle&rsquo;s min price, {priceText(px.min)}, where the ratio is{" "}
              {((debts / (colls * px.min)) * 100).toFixed(1)}%. The ratios on the timeline rows are read at the anchor
              price, so a rebalanced row can show a little under the rebalance line.
            </>
          ) : null}
        </span>,
      );
      if (terms && px && debts / (colls * px.min) < terms.rebalanceRatio) {
        const p88 = debts / (colls * terms.rebalanceRatio);
        const p95 = debts / (colls * terms.liquidateRatio);
        bullets.push(
          <span key="lines">
            Rebalancing starts at <H>{line(terms.rebalanceRatio)}</H> and liquidation at{" "}
            <H>{line(terms.liquidateRatio)}</H>. With today&rsquo;s collateral and debt the position reaches{" "}
            {line(terms.rebalanceRatio)} if the min price falls to <H>{priceText(p88)}</H>,{" "}
            {((1 - p88 / px.min) * 100).toFixed(1)}% below now, and {line(terms.liquidateRatio)} at{" "}
            <H>{priceText(p95)}</H>, {((1 - p95 / px.min) * 100).toFixed(1)}% below; funding keeps taking collateral,
            which moves both prices up slowly. A rebalance takes part of the collateral and leaves the position open; a
            liquidation repays the debt and takes collateral worth it plus the bounty.
          </span>,
        );
      } else if (terms && px) {
        // Past the rebalance line (ui-jobs 908): who can act and the bounty.
        const ltv = debts / (colls * px.min);
        const liquidating = ltv >= terms.liquidateRatio;
        const next = liquidationNext({
          who: "anyone",
          repay: liquidating ? "all" : "to_threshold",
          bonus: { kind: "figure", value: liquidating ? terms.liquidateBonus : terms.rebalanceBonus },
          pause: null,
        });
        fxPastLineWords(sayKey(next.key, ["next_anyone_to_threshold_figure", "next_anyone_all_figure"]), {
          rebalance: terms.rebalanceRatio,
          liquidate: terms.liquidateRatio,
          bonus: next.vars.bonus,
        }).forEach((line, i) => bullets.push(<span key={`past-line-${i}`}>{line}</span>));
      }
      if (terms) {
        bullets.push(
          <span key="exit">
            Collateral can be withdrawn while the LTV afterwards stays at or under {line(terms.maxBorrowRatio)} at the
            min price; past that, debt has to be repaid first. Closing repays the whole debt in fxUSD and returns all
            the collateral.
          </span>,
        );
      }
    }

    if (colls != null && colls > 0 && terms && terms.fundingRatio > 0) {
      bullets.push(
        <span key="funding">
          Funding, at {(terms.fundingRatio * 100).toFixed(2).replace(/\.?0+$/, "")}% a year today, takes about{" "}
          {formatNumber(colls * terms.fundingRatio)} {v.normalizedSymbol} a year from this collateral, with no
          transaction.
        </span>,
      );
    }

    if (!hasDebt && colls != null) {
      bullets.push(
        <span key="no-debt">
          With no fxUSD debt there is no LTV, and nothing here can be rebalanced or liquidated.
        </span>,
      );
    }

    if (hasEvents && implied < 0) {
      // The implied Σ has run below zero: presenting it as "debt" reads as
      // nonsense (the markdown export's negative branch tells the story; the
      // pane matches it). Bold twins stay byte-identical to the card footnote.
      const diff = v.socializedDebt ?? implied - debts;
      bullets.push(
        <span key="socialized">
          The position&rsquo;s own events net to{" "}
          <H>
            <AmountText value={implied} /> fxUSD
          </H>
          : more debt left through its transactions than arrived, because other positions&rsquo; bad debt, which the
          pool adds to every position, raised its debt with no transaction of its own and its repayments and liquidation
          cleared that too. The <AmountText value={Math.abs(diff)} /> fxUSD difference is that debt.
        </span>,
      );
    } else if (hasEvents) {
      const diff = v.socializedDebt ?? implied - debts;
      bullets.push(
        <span key="socialized">
          The position&rsquo;s transactions add up to{" "}
          <H>
            <AmountText value={implied} /> fxUSD
          </H>{" "}
          of debt.
          {parts && Math.abs(diff) > 1e-9 && partsWords(parts).length > 0 ? (
            <>
              {" "}
              It owes <AmountText value={Math.abs(diff)} /> fxUSD {diff > 0 ? "less" : "more"}, moved by the pool
              without the owner&rsquo;s transaction: {joinParts(partsWords(parts))}.
            </>
          ) : diff > 0 ? (
            <>
              {" "}
              It owes <AmountText value={diff} /> fxUSD less, because debt left without the owner&rsquo;s transaction:
              rebalances cleared it, net of other positions&rsquo; bad debt, which the pool adds to every position.
            </>
          ) : diff < 0 ? (
            <>
              {" "}
              It owes <AmountText value={-diff} /> fxUSD more, because other positions&rsquo; bad debt, which the pool
              adds to every position, raised it without the owner&rsquo;s transaction.
            </>
          ) : null}
        </span>,
      );
    } else {
      bullets.push(
        <span key="no-events">
          It has no recorded events: it was created by a path that logs nothing, so the pool&rsquo;s figures above are
          its whole description.
        </span>,
      );
    }
  }

  const bonus = parts?.bonus;
  if (bonus && bonus.debt > 0.0005) {
    const who = parts?.redemptions && parts.redemptions.debt > 0.0005 ? "Rebalances and redemptions" : "Rebalances";
    // The collateral's dollars: each block's take × the min leg of the block
    // before it, the sum of the shown products (ui-jobs 743); the debt at $1.
    const seized = fxSeizedUsd({
      what: `The ${v.normalizedSymbol} rebalances and redemptions took, in USD`,
      pool: v.pool,
      legs: bonus.legs,
    });
    // The difference of two shown products, to the cent; none where a
    // block's price is missing (ui-jobs 743).
    const paid = seized ? centsOf(seized.usd - shownUsd(bonus.debt, 1)) : null;
    const bountyWords =
      paid != null
        ? fxBountyWords(
            {
              paid,
              bounty: bonus.bounty,
              bountyRatio: bonus.bountyRatio,
              redemptions: who !== "Rebalances",
            },
            formatUsd,
          )
        : null;
    bullets.push(
      <span key="bounty">
        {who} took {formatNumber(bonus.coll)} {v.normalizedSymbol} of collateral for <AmountText value={bonus.debt} />{" "}
        fxUSD of debt.{" "}
        {seized && paid != null ? (
          <>
            At the oracle&rsquo;s min price at the block before each, that collateral was worth{" "}
            <Prov info={seized.prov}>{formatUsd(seized.usd)}</Prov>: {formatUsd(Math.abs(paid))}{" "}
            {paid >= 0 ? "more" : "less"} than the debt it cleared, which the pool counts at $1 per fxUSD.
          </>
        ) : (
          <>
            The oracle&rsquo;s min price is not read for every block before them, so that collateral has no dollar
            figure.
          </>
        )}
        {bountyWords ? <> {bountyWords.replace(/'/g, "’")}</> : null}
      </span>,
    );
  }

  if (liquidations > 0 && !isClosed) {
    bullets.push(
      <span key="liq">
        The position has been liquidated <H>{liquidations}</H> time{liquidations === 1 ? "" : "s"} and remains open.{" "}
        {FX_LIQUIDATION_RULE}
      </span>,
    );
  }
  if (earlier) {
    bullets.push(
      <span key="liq-earlier">
        {earlier.loans === 1 ? "An earlier loan on this NFT was" : "Earlier loans on this NFT were"} liquidated
        {earlier.liquidations > 1 ? (
          <>
            {" "}
            <H>{earlier.liquidations}</H> times{earlier.last != null ? `, last on ${formatDate(earlier.last)}` : ""}
          </>
        ) : earlier.last != null ? (
          ` on ${formatDate(earlier.last)}`
        ) : null}
        . The NFT has been funded again since.
      </span>,
    );
  }

  if (hasEvents) {
    // The count the meta pill shows (its chrome twin): the position's own
    // transactions, liquidations counted by their own badge. The timeline
    // renders more rows than the position emitted — derived tick rebalances
    // and ownership handovers ride it — so where the two differ, both are
    // named (the markdown export's rule).
    const ownTx = v.activity.eventCount - v.liquidationCount;
    const extras = timelineRows != null ? timelineRows - v.activity.eventCount : 0;
    bullets.push(
      <span key="events">
        The position has recorded <H>{ownTx}</H> transaction{ownTx === 1 ? "" : "s"} of its own
        {v.liquidationCount > 0
          ? `, alongside the ${v.liquidationCount} liquidation${v.liquidationCount === 1 ? "" : "s"}`
          : ""}
        .
        {extras > 0 && timelineRows != null ? (
          <>
            {" "}
            The timeline below carries {timelineRows} rows: {timelineKinds(timelineRows, rowKinds, emptyLiquidations)}.
          </>
        ) : null}
      </span>,
    );
  }

  // Who has been operating the position, across its whole history — the same
  // verdict each event card renders on its spine, reduced once so the pane can
  // state the PATTERN rather than one row of it. On a position run by a bot or
  // a keeper this is the single most important thing about it (charter §5
  // item 7), and the event clause alone can never say it.
  //
  // Count-first and plurality-safe (an "operated by <name>" template is false
  // wherever several addresses share the work), and an address is never spoken
  // in place of a name — the fact holds whether or not anything resolves. The
  // identity stays unbolded: it has no chrome twin on the card, so bolding it
  // would break reverse-completeness (charter §3).
  const ext = externalActivity;
  if (ext && ext.external > 0) {
    const others = ext.external - (ext.actors[0]?.count ?? 0);
    bullets.push(
      <span key="operators">
        {/* Self-anchored (null): the count bullet above states TRANSACTIONS
            (own emitted, liquidations apart) while this summary reduces over
            every timeline row — equal numbers would not be the same quantity,
            so the lead names its own denominator (the dolomite shape). */}
        {operatorLead(ext, null, "recorded on this position")}
        {ext.external.toLocaleString("en-US")} {ext.external === 1 ? "was" : "were"} executed by an address other than
        the owner&rsquo;s. Another address may add collateral to any position or repay its debt without asking. To
        withdraw or borrow, the manager&rsquo;s caller must hold the NFT at that moment: a contract the holder has
        approved, such as f(x)&rsquo;s router or its limit-order manager, can take the NFT for one transaction and
        return it, and each such row names who did.
        {ext.actors.length === 1
          ? leadName
            ? ` All of it ran through ${leadName}.`
            : " A single address accounts for all of it."
          : leadName
            ? ` Most of it, ${ext.actors[0].count.toLocaleString("en-US")} events, ran through ${leadName}, with the remaining ${others.toLocaleString("en-US")} spread across ${ext.actors.length - 1} other address${ext.actors.length === 2 ? "" : "es"}${secondName ? `, one of them ${secondName}` : ""}.`
            : ` The work is spread across ${ext.actors.length} addresses, the most active of them accounting for ${ext.actors[0].count.toLocaleString("en-US")}.`}
      </span>,
    );
  }

  return <ProseExplainer paragraph={lead} items={bullets} />;
}
