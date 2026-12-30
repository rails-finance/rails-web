// LlamaLend plain-English authoring — the variant table for the prose explainer.
// ----------------------------------------------------------------------------
// Every clause is keyed on the event's RESULTING STATE (what the loan looks
// like AFTER this event) where the event carries an after-image, never on the
// event type alone: a repay that closes the loan, a repay that leaves debt
// standing, and a partial liquidation that records no end balances all read
// differently though two of them share a kind. The state-blind morals the old
// bullets carried ("keeps it clear of the liquidation bands") are gone —
// replaced by facts about THIS event's own figures, plus the band-direction
// mechanic that IS true of the single lever each operate moves.
//
// Figures render through <Prov echo>: the emitted deltas twin the header row,
// the after-balances twin the detail grid — same prov vocabulary + coords, so
// the same entry key. Only chrome-mirrored figures are bold (the highlight
// rule, charter §5.6); the already-converted crvUSD a hard liquidation seizes
// (convertedTaken) has no on-card twin, so it stays muted, unwrapped.
//
// ── The seized-crvUSD trap (kept) ────────────────────────────────────────────
// On a hard liquidation, the debt delta is the debt written off (captioned
// "cleared"); `convertedTaken` is a SEPARATE figure — the borrowed token the
// AMM had already converted out of the collateral (soft-liquidation), seized as
// the other leg of the AMM holding. It is NEVER the debt cleared, and no clause
// here captions it as such.
//
// ── Fill-standard notes (charter §5) ─────────────────────────────────────────
// Checklist items LlamaLend cannot fill on the event stream, each a data fact:
//   • §5.1 (risk consequence with FIGURES per event): the captured event carries
//     no oracle price and no band-price bounds, so a numeric health / distance-
//     to-line at event time cannot be computed. The band DIRECTION each single-
//     lever operate moves is stated (verified LLAMMA math), but without a figure.
//   • §5.2 (mechanic-why on fees): operates charge no per-event fee (interest
//     accrues per second, no upfront fee). The only fee-like figure is the
//     liquidation discount, named but not numbered — the discount rate is not in
//     the event.
//   • §5.4 (derived net-outcome): a liquidation's premium against the discount
//     would need the oracle price at the event, which the stream does not carry —
//     so no valued net-outcome figure is derived (unlike Fluid, whose liquidation
//     rows embed the oracle price).
// Filled: forward paths (§5.3) on the partial-liquidation and soft-liquidation
// states; act context (§5.5) on the liquidator row; the highlight rule (§5.6).

import { priceFallText } from "@/lib/shared/price-fall";
import type { ReactNode } from "react";
import type { LlamalendContext } from "@/lib/shared/types/event-shape";
import type { Provenance } from "@/components/shared/provenance";
import { Prov } from "@/components/shared/provenance";
import {
  clause,
  cont,
  eventClauses,
  splitLead,
  type ClauseInput,
  type EventProseSlots,
} from "@/lib/shared/explainer-prose";
import {
  collateralDeltaProv,
  debtDeltaProv,
  afterImageProv,
  liquidationProv,
  type LlamalendCoords,
} from "@/lib/llamalend/event-provenance";
import { decimalSub, exactAbs, formatNumber, numberText } from "@/lib/utils/format";
import {
  convertedAgainstDebt,
  convertedTakenOf,
  fmtColl,
  fmtHealth,
  fmtPrice,
  llamalendEventFigures,
  type LlamalendBlockPlace,
  type LlamalendEventFigures,
  type LlamalendLoanMark,
  type LlamalendNextRow,
} from "@/lib/llamalend/event-figures";
import type { LlamalendEventState } from "@/lib/llamalend/use-event-state";
import { formatDate } from "@/lib/date";
import { LinkedAddress } from "@/components/shared/linked-address";

/** A delta's receipt value, as the shared row keys it (chainTruthDeltaValue in
 *  chain-truth-event.tsx, a client module): the event page's server-side title
 *  reads this file's first sentence (lib/llamalend/explorer.ts). The digits are
 *  the field's decimal string (`exactAbs`), as the sheet keys the same figure. */
const deltaValue = (field: string | null | undefined, labeled: boolean): string => {
  const value = Number(field ?? 0);
  return `${labeled ? "" : value < 0 ? "−" : "+"}${exactAbs(field)}`;
};

/** A balance below this is arithmetic dust, not a real leg. Mirrors economics.ts. */
const DUST = 1e-12;

// ── resulting state ──────────────────────────────────────────────────────────

export interface LlamalendResultingState {
  colAfter: number | null;
  debtAfter: number | null;
  hasColAfter: boolean;
  hasDebtAfter: boolean;
  /** Debt stated and cleared to zero — the loan closed. */
  closedLoan: boolean;
  /** Debt stated and still standing. */
  debtStanding: boolean;
  /** No after-image at all — the partial-liquidation path emits none. */
  unstated: boolean;
}

const num = (h?: string | null): number | null => {
  if (h == null || h === "") return null;
  const n = Number(h);
  return Number.isFinite(n) ? n : null;
};

export function resultingState(ctx: LlamalendContext): LlamalendResultingState {
  const colAfter = num(ctx.collateralAfter);
  const debtAfter = num(ctx.debtAfter);
  return {
    colAfter,
    debtAfter,
    hasColAfter: colAfter != null,
    hasDebtAfter: debtAfter != null,
    closedLoan: debtAfter != null && Math.abs(debtAfter) <= DUST,
    debtStanding: debtAfter != null && debtAfter > DUST,
    unstated: colAfter == null && debtAfter == null,
  };
}

// ── figure rendering ─────────────────────────────────────────────────────────

function Fig({
  info,
  value,
  symbol,
  echo,
  children,
}: {
  info: Provenance;
  value?: string;
  symbol?: string;
  echo?: boolean;
  children: ReactNode;
}) {
  return (
    <Prov info={info} value={value} symbol={symbol} echo={echo}>
      <strong className="font-semibold text-foreground">{children}</strong>
    </Prov>
  );
}

const fmtAbs = (h?: string | null): string => formatNumber(Math.abs(Number(h)));
const present = (h?: string | null): boolean => h != null && h !== "" && Number(h) !== 0;

// ── the variant table ────────────────────────────────────────────────────────

export function llamalendEventSlots(
  ctx: LlamalendContext,
  coords: LlamalendCoords,
  /** The position read at block − 1 and at this block, once it landed. */
  f?: LlamalendEventFigures | null,
  /** Where the event sits among the page's loans (llamalendLoanMarks). */
  mark?: LlamalendLoanMark | null,
  /** A liquidation row's context beyond its own reads: the market's current
   *  liquidation discount, and the loan's next row with the health before it. */
  liq?: LlamalendLiquidationContext | null,
  /** Set where the block holds another of the position's events. */
  place?: LlamalendBlockPlace | null,
): EventProseSlots {
  const collSym = ctx.collateralSymbol;
  const debtSym = ctx.borrowedSymbol;
  const rs = resultingState(ctx);
  // The reads are of blocks. In one that holds several of the position's events
  // they say what the block did, on an event that leaves a loan, and what the
  // event left is its log's.
  const shared = place != null;
  const over = shared && closesByLog(ctx) ? null : f;
  const own = shared ? null : f;
  // A health across two loans is no move of either.
  const health = shared && opensByLog(ctx) ? null : healthMoveClause(over, shared);
  const bands = bandMoveClause(ctx, over, shared);
  const inBand = inBandRepayClause(ctx, own);
  const distance = distanceClause(ctx, over);

  // Emitted-delta figures echo the header row (the bare magnitude its verb
  // label carries, same prov vocabulary + coords → same entry key). Only the
  // operate kinds use these; a liquidation re-keys onto liquidationProv.
  const collDeltaFig = () => (
    <Fig
      echo
      info={collateralDeltaProv(collSym, ctx.eventType, coords, ctx.raw?.collateralDelta)}
      value={deltaValue(ctx.collateralDelta, true)}
      symbol={collSym}
    >
      {fmtAbs(ctx.collateralDelta)} {collSym}
    </Fig>
  );
  const debtDeltaFig = () => (
    <Fig
      echo
      info={debtDeltaProv(debtSym, ctx.eventType, coords, ctx.raw?.debtDelta)}
      value={deltaValue(ctx.debtDelta, true)}
      symbol={debtSym}
    >
      {fmtAbs(ctx.debtDelta)} {debtSym}
    </Fig>
  );
  // After-balance figures echo the detail grid's after-value receipt.
  const colAfterFig = () => (
    <Fig
      echo
      info={afterImageProv(collSym, "collateral", coords, ctx.raw?.collateralAfter)}
      value={exactAbs(ctx.collateralAfter)}
      symbol={collSym}
    >
      {fmtAbs(ctx.collateralAfter)} {collSym}
    </Fig>
  );
  const debtAfterFig = () => (
    <Fig
      echo
      info={afterImageProv(debtSym, "debt", coords, ctx.raw?.debtAfter)}
      value={exactAbs(ctx.debtAfter)}
      symbol={debtSym}
    >
      {fmtAbs(ctx.debtAfter)} {debtSym}
    </Fig>
  );

  // The general band mechanic (collateral sits as liquidity across price
  // bands, which is what makes soft-liquidation possible) is Layer-2 material —
  // the "?" modal (llamalendBorrowContent's "Collateral lives in an AMM")
  // closes on the identical sentence, so the pane no longer repeats it.

  switch (ctx.eventType) {
    case "borrow": {
      const collMoved = present(ctx.collateralDelta);
      // The first row of each loan opens it; a page holding several loans
      // names which one.
      const opens = mark ? mark.opens : !!ctx.isOpen;
      const what = mark && mark.loans > 1 ? `loan ${mark.loan}` : "the position";
      const happened = opens ? (
        collMoved ? (
          <>
            Opened {what}, depositing {collDeltaFig()} of collateral and drawing {debtDeltaFig()}.
          </>
        ) : (
          <>
            Opened {what}, drawing {debtDeltaFig()}.
          </>
        )
      ) : collMoved ? (
        <>
          Borrowed another {debtDeltaFig()} and added {collDeltaFig()} of collateral.
        </>
      ) : (
        <>Borrowed another {debtDeltaFig()} against the position&rsquo;s collateral.</>
      );
      // On open the totals equal the deltas just stated — skip the echo; on a
      // later borrow the running totals are worth stating.
      const changed: ClauseInput =
        !opens && rs.hasDebtAfter && rs.hasColAfter
          ? clause(
              <>
                That takes the debt to {debtAfterFig()} against {colAfterFig()} of collateral.
              </>,
            )
          : null;
      return {
        happened: [clause(happened)],
        changed: [changed, health, bands, distance],
        meansNow: [],
      };
    }

    case "add_collateral": {
      const changed: ClauseInput =
        rs.hasColAfter && rs.hasDebtAfter
          ? clause(
              <>
                The position now holds {colAfterFig()} of collateral against {debtAfterFig()} of debt.
              </>,
            )
          : null;
      return {
        happened: [clause(<>Added {collDeltaFig()} of collateral without changing the debt.</>)],
        changed: [changed, health, bands, distance],
        meansNow: [],
      };
    }

    case "repay": {
      const ending: ClauseInput = rs.closedLoan
        ? cont(
            present(ctx.collateralDelta) ? (
              <>, clearing it in full and closing the loan; {collDeltaFig()} of collateral left the AMM with it.</>
            ) : (
              <>, clearing it in full and closing the loan.</>
            ),
          )
        : rs.debtStanding
          ? cont(
              <>
                , leaving {debtAfterFig()} outstanding
                {rs.hasColAfter ? <> against {colAfterFig()} of collateral</> : null}.
              </>,
            )
          : cont(<>.</>);
      return {
        happened: [clause(<>Repaid {debtDeltaFig()} of the position&rsquo;s debt</>), ending],
        changed: [inBand, health, bands, distance],
        meansNow: [],
      };
    }

    case "remove_collateral": {
      const changed: ClauseInput =
        rs.hasColAfter && rs.hasDebtAfter
          ? clause(
              <>
                The position now holds {colAfterFig()} of collateral against {debtAfterFig()} of debt.
              </>,
            )
          : null;
      return {
        happened: [clause(<>Withdrew {collDeltaFig()} of collateral from the position&rsquo;s bands.</>)],
        changed: [changed, health, bands, distance],
        meansNow: [],
      };
    }

    case "liquidation":
      return liquidationSlots(ctx, coords, collSym, debtSym, rs, f, liq, place);

    default:
      return { happened: [] };
  }
}

/** What paid a self-liquidation's debt, from the event's own amounts. What was
 *  paid beside the converted token comes from the caller or a callback, which
 *  the log does not tell apart. Muted: no on-card twin, so no Fig, no bold. */
function selfSettlementClause(ctx: LlamalendContext): ClauseInput {
  const paid = convertedAgainstDebt(ctx);
  if (!paid) return null;
  const sym = ctx.borrowedSymbol;
  const cleared = formatNumber(paid.debt);
  if (paid.taken === 0)
    return clause(
      <>
        No converted {sym} went into the settlement: all {cleared} {sym} of the debt cleared was paid in.
      </>,
    );
  const conv = formatNumber(paid.taken);
  if (paid.short > 0)
    return clause(
      <>
        The {conv} {sym} the AMM had already converted went toward the {cleared} {sym} of debt cleared; the other{" "}
        {formatNumber(paid.short)} {sym} was paid in.
      </>,
    );
  return clause(
    <>
      The {conv} {sym} the AMM had already converted covered the {cleared} {sym} of debt cleared
      {paid.left > 0 ? (
        <>
          ; the {formatNumber(paid.left)} {sym} left over went to the borrower
        </>
      ) : null}
      .
    </>,
  );
}

/** What a third party paid and received, on the borrower's row and on the
 *  liquidator's. Controller _liquidate: the converted token goes toward the
 *  debt, the liquidator pays any rest and receives the collateral, and
 *  converted token above the debt; nothing goes back to the owner. Null where
 *  the row is missing one of the three amounts. */
function liquidatorSplit(ctx: LlamalendContext): ReactNode {
  const paid = convertedAgainstDebt(ctx);
  if (!paid || ctx.collateralDelta == null) return null;
  const debtSym = ctx.borrowedSymbol;
  const collN = Math.abs(Number(ctx.collateralDelta));
  const coll =
    collN > 0 ? (
      <>
        the {fmtColl(collN)} {ctx.collateralSymbol}
      </>
    ) : null;
  if (paid.taken === 0) return <>The liquidator paid the debt{coll && <> and received {coll}</>}.</>;
  if (paid.short > 0)
    return (
      <>
        The {formatNumber(paid.taken)} {debtSym} converted went toward the debt; the liquidator paid the other{" "}
        {formatNumber(paid.short)} {debtSym}
        {coll && <> and received {coll}</>}.
      </>
    );
  const above =
    paid.left > 0 ? (
      <>
        the {formatNumber(paid.left)} {debtSym} above it
      </>
    ) : null;
  return (
    <>
      The converted {debtSym} covered the debt; the liquidator paid nothing toward it
      {(coll || above) && (
        <>
          {" "}
          and received {coll}
          {coll && above && " and "}
          {above}
        </>
      )}
      .
    </>
  );
}

function liquidationSlots(
  ctx: LlamalendContext,
  coords: LlamalendCoords,
  collSym: string,
  debtSym: string,
  rs: LlamalendResultingState,
  f?: LlamalendEventFigures | null,
  liq?: LlamalendLiquidationContext | null,
  place?: LlamalendBlockPlace | null,
): EventProseSlots {
  // What the event left: the reads', where the block holds no other event.
  const own = place == null ? f : null;
  // Match the header's echo role exactly (`ctx.role ?? "borrower"`), so the
  // liquidation figures twin the header's liquidationProv primary.
  const role = ctx.role ?? "borrower";
  const isSelf = ctx.role === "self" || !!ctx.selfLiquidation;
  const collMoved = present(ctx.collateralDelta);
  const debtMoved = present(ctx.debtDelta);
  const taken = convertedTakenOf(ctx);
  const conv = taken > 0 ? formatNumber(taken) : null;

  // The liquidation figures re-key onto liquidationProv (the header's primary
  // for a Liquidate row), not the operate delta provs.
  const liqDebtFig = () => (
    <Fig
      echo
      info={liquidationProv("debt", debtSym, role, coords, ctx.raw?.debtDelta)}
      value={deltaValue(ctx.debtDelta, false)}
      symbol={debtSym}
    >
      {fmtAbs(ctx.debtDelta)} {debtSym}
    </Fig>
  );
  const liqCollFig = () => (
    <Fig
      echo
      info={liquidationProv("collateral", collSym, role, coords, ctx.raw?.collateralDelta)}
      value={deltaValue(ctx.collateralDelta, false)}
      symbol={collSym}
    >
      {fmtAbs(ctx.collateralDelta)} {collSym}
    </Fig>
  );

  if (role === "liquidator") {
    const happened = (
      <>
        Acted as the liquidator of another position
        {ctx.positionUser ? (
          <>
            {" "}
            (borrower <LinkedAddress address={ctx.positionUser} />)
          </>
        ) : null}
        {debtMoved ? <>: {liqDebtFig()} of its debt cleared</> : null}
        {collMoved ? <> and {liqCollFig()} taken</> : null}.
      </>
    );
    const split = liquidatorSplit(ctx);
    return {
      happened: [clause(happened)],
      changed: [split ? clause(split) : null],
      meansNow: [clause(<>This row narrates the act, not this address&rsquo;s own position in the market.</>)],
    };
  }

  if (isSelf) {
    // The AMM held converted tokens: what the log took of them, or the read before.
    const soft = taken > 0 || (own?.convBefore ?? 0) > 0;
    // A part of the debt can be cleared this way too (liquidate_extended). The
    // lead is drawn without the read, so it says closed and soft-liquidation on
    // the log's word alone; what the read at the block adds is a sentence of its own.
    const from = taken > 0 ? " from soft-liquidation" : "";
    const closed = rs.closedLoan || (own != null && !own.hasLoan);
    const debtLeft = closed ? null : own?.hasLoan ? own.debtAfter : rs.debtAfter;
    const happened = rs.closedLoan ? (
      <>The borrower closed the position{from}, settling the debt themselves.</>
    ) : (
      <>
        The borrower liquidated their own position{from}, clearing {debtMoved ? liqDebtFig() : "debt"} themselves.
      </>
    );
    const after: ClauseInput =
      debtLeft != null
        ? clause(
            <>
              It cleared part of the debt: {formatNumber(debtLeft)} {debtSym} was left.
            </>,
          )
        : closed && !rs.closedLoan
          ? clause(<>The debt is cleared and the loan closed.</>)
          : null;
    // Of a loan that goes on: a closed one's last sentence names it.
    const wasSoft =
      soft && !from && !closed ? (
        <>
          The position was in soft-liquidation: the AMM held {formatNumber(own!.convBefore)} {debtSym} from sold
          collateral.
        </>
      ) : null;
    return {
      happened: [clause(happened)],
      changed: [wasSoft ? clause(wasSoft) : null, selfSettlementClause(ctx), after],
      meansNow: [
        clause(
          !closed ? (
            collMoved ? (
              <>
                The {fmtAbs(ctx.collateralDelta)} {collSym} taken out with it went to the borrower. No third party took
                any.
              </>
            ) : (
              <>No third party took any collateral.</>
            )
          ) : soft ? (
            <>
              Whatever collateral remained came back — a normal close from soft-liquidation, not a loss to a third
              party.
            </>
          ) : (
            <>Whatever collateral remained came back to the borrower. No third party took any.</>
          ),
        ),
      ],
    };
  }

  // Third-party hard liquidation, the borrower's row.
  const opener = (
    <>
      A liquidator
      {ctx.liquidator ? (
        <>
          {" "}
          (<LinkedAddress address={ctx.liquidator} />)
        </>
      ) : null}{" "}
      settled this position: {debtMoved ? <>{liqDebtFig()} of debt cleared</> : <>the debt cleared</>}
    </>
  );
  const seizeTail: ClauseInput = collMoved
    ? conv
      ? cont(
          <>
            {" "}
            and {liqCollFig()} taken, along with {conv} {debtSym} the AMM had converted.
          </>,
        )
      : cont(<> and {liqCollFig()} taken.</>)
    : conv
      ? cont(
          <>
            , along with {conv} {debtSym} the AMM had converted.
          </>,
        )
      : cont(<>.</>);

  // Why a third party could liquidate it: health at the end of the block
  // before, and where that was still positive, at the start of this block
  // (the oracle price moves with time).
  const hb = f?.healthBefore;
  const hs = f?.healthStart;
  const eligibility: ClauseInput =
    hb == null
      ? clause(<>Once health is below 0 anyone may liquidate a position.</>)
      : hb < 0
        ? clause(<>Health was {fmtHealth(hb)} in the block before: below 0, where anyone may liquidate.</>)
        : hs != null && hs < 0
          ? clause(
              <>
                Health was {fmtHealth(hb)} at the end of the block before. By this block&rsquo;s time the oracle price
                had moved
                {f?.priceBefore != null && f.priceStart != null ? (
                  <>
                    {" "}
                    from {fmtPrice(f.priceBefore)} to {fmtPrice(f.priceStart)} {debtSym}
                  </>
                ) : null}
                , and health stood at {fmtHealth(hs)} before the block&rsquo;s transactions ran: below 0, where anyone
                may liquidate.
              </>,
            )
          : clause(
              <>
                Health was {fmtHealth(hb)} in the block before
                {hs != null ? <> and {fmtHealth(hs)} at the start of this block</> : null}, and the liquidator was not
                the owner.
              </>,
            );
  // The position's discount is copied from the market's when the owner opens
  // or adds to the loan (Controller _create_loan, _add_collateral_borrow).
  const mkt = liq?.marketDiscount;
  const discountVsPremium: ClauseInput =
    f?.discountBefore != null && (place == null || place.first)
      ? clause(
          <>
            The liquidation discount on this position was {pct(f.discountBefore)}, copied from the market&rsquo;s when
            the owner opened or added to the loan
            {mkt != null && Math.abs(mkt - f.discountBefore) > 1e-9 ? (
              <>; the market&rsquo;s is {pct(mkt)} now</>
            ) : null}
            . It is taken off the collateral&rsquo;s value inside health, so it sets how early health reaches 0. The
            realized premium is what this liquidator received above the debt it cleared.
          </>,
        )
      : null;
  const split = liquidatorSplit(ctx);
  const ownerOutcome = clause(
    <>
      {split}
      {split ? " " : null}The owner receives nothing from a hard liquidation and keeps the {debtSym} they borrowed.
    </>,
  );
  // A liquidation can take a fraction of the loan (liquidate_extended); the
  // Controller then logs no after-state, and the read at this block states it.
  const next = liq?.next ?? null;
  const partialPath: ClauseInput =
    own && own.hasLoan
      ? clause(
          <>
            It took part of the loan: {formatNumber(own.debtAfter)} {debtSym} of debt stayed, against{" "}
            {fmtColl(own.collAfter)} {collSym}
            {own.convAfter > 0 ? (
              <>
                {" "}
                and {formatNumber(own.convAfter)} {debtSym} converted
              </>
            ) : null}
            .{" "}
            {next == null ? (
              <>That remainder is still open.</>
            ) : next.eventType === "liquidation" ? (
              <>
                The remainder stayed open until {formatDate(next.timestamp)}, when
                {next.healthBefore != null ? (
                  <> its health had fallen to {fmtHealth(next.healthBefore)} and</>
                ) : null}{" "}
                {next.closes ? "a second liquidation cleared it" : "a second liquidation took more of it"}.
              </>
            ) : (
              <>The remainder stayed open; the next event on it is on {formatDate(next.timestamp)}.</>
            )}
          </>,
        )
      : rs.closedLoan
        ? clause(<>The debt is cleared and the loan closed.</>)
        : rs.unstated
          ? clause(
              <>
                A partial liquidation doesn&rsquo;t record the position&rsquo;s end balances, so its remaining
                collateral and debt aren&rsquo;t shown here; they settle on its next event, and the loan may still be
                open.
              </>,
            )
          : null;

  return {
    happened: [clause(opener), seizeTail],
    changed: [eligibility, discountVsPremium],
    meansNow: [ownerOutcome, partialPath],
  };
}

const pct = (fraction: number): string => `${numberText(fraction * 100, { maximumFractionDigits: 2 })}%`;

/** What a liquidation row states beyond its own reads. */
export interface LlamalendLiquidationContext {
  /** The market's liquidation discount now (fraction), from the live read. */
  marketDiscount?: number | null;
  /** The loan's next row, with the health at the end of the block before it. */
  next?: (LlamalendNextRow & { healthBefore: number | null }) | null;
}

/** How far the oracle price stood above the bands after the event, from the
 *  read at its block. */
function distanceClause(ctx: LlamalendContext, f?: LlamalendEventFigures | null): ClauseInput {
  if (!f || !f.hasLoan || f.pUpAfter == null || f.priceAfter == null || f.pUpAfter <= 0) return null;
  if (f.convAfter > 0) return null;
  if (f.priceAfter <= f.pUpAfter) return clause(<>At this block the oracle price sat inside the bands.</>);
  const fall = priceFallText(f.priceAfter, f.pUpAfter);
  return clause(
    <>
      At this block the oracle price was {fmtPrice(f.priceAfter)} {ctx.borrowedSymbol}, so the price could fall {fall}{" "}
      before the bands.
    </>,
  );
}

/** Where the event placed the bands, from the ticks at block − 1 and after:
 *  how many bands, and which way in price (a higher band number is a lower
 *  price, so the direction is always said in price). */
function bandMoveClause(ctx: LlamalendContext, f?: LlamalendEventFigures | null, shared = false): ClauseInput {
  if (!f || !f.hasLoan || f.n1After == null) return null;
  if (shared) return blockBandClause(ctx, f);
  if (!f.hadLoan) {
    return clause(
      <>
        The loan opened in bands {f.n1After}…{f.n2After}; a higher band number is a lower price.
      </>,
    );
  }
  if (f.n1Before == null || f.n1Before === f.n1After) return null;
  const k = f.n1After - f.n1Before;
  const n = Math.abs(k);
  const coll = Number(ctx.collateralDelta ?? 0);
  const who =
    ctx.eventType === "add_collateral"
      ? "Adding collateral with the same debt"
      : ctx.eventType === "borrow"
        ? coll > 0
          ? "Borrowing with the added collateral"
          : "Borrowing more"
        : ctx.eventType === "repay"
          ? "Repaying"
          : ctx.eventType === "remove_collateral"
            ? "Removing collateral"
            : null;
  if (!who) return null;
  return clause(
    <>
      {who} moved the bands {n} {k > 0 ? "down" : "up"} in price, to {f.n1After}…{f.n2After}.
    </>,
  );
}

/** The same where the block holds several of the position's events: the loan's
 *  opening on the event whose log starts from no debt, else the block's move. */
function blockBandClause(ctx: LlamalendContext, f: LlamalendEventFigures): ClauseInput {
  if (opensByLog(ctx) && ctx.n1 != null && ctx.n2 != null)
    return clause(
      <>
        The loan opened in bands {ctx.n1}…{ctx.n2}; a higher band number is a lower price.
      </>,
    );
  if (!f.hadLoan || f.n1Before == null || f.n1After == null || f.n1Before === f.n1After) return null;
  const k = f.n1After - f.n1Before;
  return clause(
    <>
      The bands moved {Math.abs(k)} {k > 0 ? "down" : "up"} in price over this block, to {f.n1After}…{f.n2After}.
    </>,
  );
}

/** Whether the debt the event's log states is what it borrowed: it opened the loan. */
const opensByLog = (ctx: LlamalendContext): boolean =>
  ctx.debtAfter != null && Number(ctx.debtDelta ?? 0) > 0 && decimalSub(ctx.debtAfter, ctx.debtDelta!) === "0";

/** Whether the event's log leaves no debt. */
const closesByLog = (ctx: LlamalendContext): boolean =>
  ctx.debtAfter != null && Math.abs(Number(ctx.debtAfter)) <= DUST;

/** Health before and after, in words: the grid's tile shows the pair as
 *  before → after with the before muted, and the sentence says which way it
 *  went. */
function healthMoveClause(f?: LlamalendEventFigures | null, shared = false): ClauseInput {
  if (!f || !f.hadLoan || !f.hasLoan || f.healthBefore == null || f.healthAfter == null) return null;
  if (Math.abs(f.healthAfter - f.healthBefore) < 5e-5) return null;
  const fell = f.healthAfter < f.healthBefore;
  return clause(
    <>
      Health {fell ? "fell" : "rose"} from {fmtHealth(f.healthBefore)} to {fmtHealth(f.healthAfter)}
      {shared ? " over this block" : null}.
    </>,
  );
}

/** A repay while the AMM held converted collateral. */
function inBandRepayClause(ctx: LlamalendContext, f?: LlamalendEventFigures | null): ClauseInput {
  if (!f || ctx.eventType !== "repay" || !f.hadLoan || f.convBefore <= 0 || !f.hasLoan) return null;
  return clause(
    <>
      The position was in soft-liquidation: the AMM held {formatNumber(f.convBefore)} {ctx.borrowedSymbol} from sold
      collateral. A repay then lowers the debt and raises health; the bands stay where they are.
    </>,
  );
}

/** The teaser = the lead of the composed arc (the first sentence plus its
 *  trailing continuations). */
export function llamalendExplainerTeaser(
  ctx: LlamalendContext,
  coords: LlamalendCoords,
  mark?: LlamalendLoanMark | null,
): ReactNode | null {
  return splitLead(eventClauses(llamalendEventSlots(ctx, coords, null, mark, null))).lead;
}

/** What an event's explanation is worded from beside its own amounts. */
export interface LlamalendExplained {
  ctx: LlamalendContext;
  coords: LlamalendCoords;
  /** The read at block − 1 and at its block; null where it is not in. */
  state: LlamalendEventState | null;
  loanMark?: LlamalendLoanMark | null;
  /** The market's liquidation discount now, from the page's live read. */
  marketDiscount?: number | null;
  next?: LlamalendNextRow | null;
  /** The next row's read (`nextRowToRead`). */
  nextState: LlamalendEventState | null;
  /** Set where the block holds another of the position's events. */
  place?: LlamalendBlockPlace | null;
}

/** The next row, where a partial liquidation states the health its remainder had fallen to by then. */
export const nextRowToRead = ({
  ctx,
  state,
  next,
  place,
}: Pick<LlamalendExplained, "ctx" | "state" | "next" | "place">): LlamalendNextRow | null =>
  place == null && ctx.eventType === "liquidation" && next && state && llamalendEventFigures(ctx, state).hasLoan
    ? next
    : null;

/** The explanation's clauses, as the card draws them and the page's copy words them. */
export function llamalendClauses(p: LlamalendExplained): ClauseInput[] {
  const { ctx, state, next, nextState } = p;
  const f = state ? llamalendEventFigures(ctx, state) : null;
  const nextF = nextState && next ? llamalendEventFigures(next.ctx, nextState) : null;
  const liq =
    ctx.eventType === "liquidation"
      ? {
          marketDiscount: p.marketDiscount ?? null,
          next: next ? { ...next, healthBefore: nextF?.healthBefore ?? null } : null,
        }
      : null;
  return eventClauses(llamalendEventSlots(ctx, p.coords, f, p.loanMark, liq, p.place));
}
