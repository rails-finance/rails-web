"use client";

// f(x)'s event card on the shared shell's slots (ui-jobs 309 step 8): the head
// from fx-event-header.tsx, T2 from fx-cells.tsx (read when the card opens),
// the explanation and the Learn More from fx-event-explainer.tsx.
//
// Gas, the owner-paid rule: the price row states the transaction's gas only
// on the owner's transactions — an operate or an ownership transfer the
// owner in force at the block signed. A rebalance, a redemption or a
// liquidation is a keeper's or a redeemer's transaction, and an operate a
// third party sent is theirs: none states gas.
//
// Collateral on the spine chips is the TOKEN as transferred (wstETH / WBTC);
// the detail grid adds the pool's stETH-equivalent. A socialized row's change
// is the pool's rate-adjusted unit, as the sheet states it.
//
// Third-party marking is TWO-fact here, like the actor protocols but with a
// different second fact: f(x)'s Operate carries no caller param, so the
// verdict is tx sender ≠ owner-IN-FORCE-at-block (transfer-lane era walk)
// AND that owner is a known EOA (fx_owner_kind eth_getCode) — a contract
// owner's differing signer is SELF-action (Safe, manager) and never marks.
// Liquidations stay critical (never marked); transfers are owner-initiated
// by construction.

import type { BaseActivityEvent, FxContext } from "@/lib/shared/types/event-shape";
import { useCallback, useState } from "react";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import { ownerPaidGas } from "@/components/shared/event-price-row";
import type { SpineColumnProps, SpineWarningLeg } from "@/components/shared/spine-column";
import { FX_HEAD_WORDS, fxT1Caption, fxT1Words } from "@/lib/fx/head-words";

import { fxExternalActor } from "@/lib/fx/external-actor";
import { soleFlowAddress } from "@/lib/shared/format-event";
import { type FxCoords } from "@/lib/fx/event-provenance";
import { fxExplainerTeaser } from "@/lib/fx/explainer-clauses";
import { FX_POOLS, isFxPoolKey } from "@/lib/fx/asset-catalog";
import { fxLiquidationMoved } from "@/lib/fx/row-figures";
import { useFxHeadSpec, useFxRowChange } from "./fx-event-header";
import { FX_HEADS, useFxOpened } from "./fx-cells";
import type { FxBefore } from "@/lib/fx/event-before";
import { fxSheet, useFxSheet } from "./fx-sheet";
import { FxEventExplainer, fxLearnMoreContent } from "./fx-event-explainer";
import { useFxHeldReads, useFxPoolTerms } from "@/lib/fx/use-event-state";
import { useEventPane } from "@/components/shared/event-pane";
import { EventMarkdownContext } from "@/components/shared/event-page-aside";
import { useEventShareHref } from "@/components/shared/event-share-context";
import { fxEventClauses } from "@/lib/fx/event-sentences";
import { fxEventTitle } from "@/lib/fx/explorer";
import { useFxSocializedReads } from "@/lib/fx/socialized-reads";
import { eventCopyMarkdown, eventCount } from "@/lib/shared/event-copy";
import { eventTitleWords } from "@/lib/shared/event-title";
import { positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { clauseWords } from "@/lib/shared/sentence-words";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { FxLedgerProvider } from "./fx-ledger";

export interface FxEventCardProps {
  event: BaseActivityEvent & { context: { protocol: "fx"; data: FxContext } };
  isLast?: boolean;
  eventNumber?: number;
  /** tickRebalance rows only — how many of the position's rebalance rows share
   *  this block (the row's getPosition read then covers them together). */
  blockPeers?: number;
  /** What the position held at the event before this one: the sheet's Last
   *  event, Market move and changes read it. */
  before?: FxBefore | "reading";
}

// The two-fact f(x) external-actor verdict now lives in lib/fx/external-actor.ts
// (see the header comment above for the rule): the position page reduces the
// SAME predicate over the whole history for the Explanation's operator bullet,
// so it cannot stay a file-local helper here.

export function FxEventCard({ event, isLast, eventNumber, blockPeers, before }: FxEventCardProps) {
  const ctx = event.context.data;
  const isLiq = ctx.eventType === "liquidation";
  const isTransfer = ctx.eventType === "transfer";
  const meta = isFxPoolKey(ctx.pool) ? FX_POOLS[ctx.pool] : undefined;
  const extBy = fxExternalActor(ctx);
  // The pool's terms at the latest read: the Learn more names the manager's
  // share of a bonus from it (one read per pool, shared by every row).
  const terms = useFxPoolTerms(ctx.eventType === "liquidation" || ctx.eventType === "tickRebalance" ? ctx.pool : null);

  const collDelta = Number(ctx.collDelta ?? "0") || 0;
  const debtDelta = Number(ctx.debtDelta ?? "0") || 0;

  // Echo: these token rows only render for a plain operate (isLiq/tickRebalance/
  // transfer/extBy all branch to a different iconSlot below), where the header
  // registers collDeltaProv/debtDeltaProv bare on open/adjust and signed once
  // the touch empties the position (fx-event-header.tsx's `perAxis`).
  const coords: FxCoords = {
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    pool: meta?.address,
    poolLabel: ctx.poolSymbol,
    positionId: ctx.positionId,
  };

  // Token chips: collateral (TOKEN units) + fxUSD. direction "right" = toward
  // the protocol (deposit / repay), "left" = toward the wallet (withdraw /
  // borrow) — the Maker dink/dart grammar.
  //
  // Both chips get the token's address alongside its symbol, taken from the
  // event's flows. f(x) runs a handful of pools, so the symbol route already
  // resolves them, and the gain is that the chip stops depending on a list
  // being updated when a pool is added. The flow lookup answers only on an
  // unambiguous single match: a symbol on two flows names two contracts, and
  // choosing one of them would be a guess dressed up as a fact.
  const tokens = isLiq
    ? undefined
    : [
        ...(collDelta !== 0
          ? [
              {
                symbol: ctx.poolSymbol,
                address: soleFlowAddress(event.flows, ctx.poolSymbol),
                direction: (collDelta > 0 ? "right" : "left") as "right" | "left",
                value: Math.abs(collDelta),
                side: "collateral" as const,
              },
            ]
          : []),
        ...(debtDelta !== 0
          ? [
              {
                symbol: "fxUSD",
                address: soleFlowAddress(event.flows, "fxUSD"),
                direction: (debtDelta > 0 ? "left" : "right") as "right" | "left",
                value: Math.abs(debtDelta),
                side: "debt" as const,
              },
            ]
          : []),
      ];

  // The warning node's flank: a liquidation's collateral seized below the debt
  // cleared; a rebalance's, a redemption's or a pool-wide liquidation's change
  // to this position, on its block's lead row once the reads land.
  const tokenSym = meta?.tokenSymbol ?? ctx.poolSymbol;
  const normSym = meta?.normalizedSymbol ?? tokenSym;
  const fxusdAddr = soleFlowAddress(event.flows, "fxUSD");
  const { change } = useFxRowChange(ctx, event.blockNumber, event.id);
  const warningLegs: SpineWarningLeg[] = [];
  const moved = fxLiquidationMoved(ctx);
  // A call that reached the position with nothing left to take draws none:
  // the head's clause says so.
  if (isLiq && !ctx.poolWide) {
    const seized = Number(ctx.liqColls ?? "0") || 0;
    if (moved && seized !== 0)
      warningLegs.push({
        label: FX_HEAD_WORDS.legSeized,
        direction: "left",
        value: Math.abs(seized),
        symbol: tokenSym,
        address: meta?.tokenAddress ?? soleFlowAddress(event.flows, tokenSym),
      });
    if (moved && debtDelta !== 0)
      warningLegs.push({
        label: FX_HEAD_WORDS.legCleared,
        value: Math.abs(debtDelta),
        symbol: "fxUSD",
        address: fxusdAddr,
      });
  } else if (change) {
    if (Math.abs(change.coll) > 1e-12)
      warningLegs.push({
        label: FX_HEAD_WORDS.legCollateral,
        direction: change.coll < 0 ? "left" : "right",
        value: Math.abs(change.coll),
        symbol: normSym,
        address: normSym === tokenSym ? meta?.tokenAddress : undefined,
      });
    if (Math.abs(change.debt) > 1e-12)
      warningLegs.push({
        label: FX_HEAD_WORDS.legDebt,
        value: Math.abs(change.debt),
        symbol: "fxUSD",
        address: fxusdAddr,
      });
  }
  const legs = warningLegs.length > 0 ? warningLegs : undefined;
  // The head's words in one line: the phone caption and the accessible name.
  const writtenOff =
    isLiq &&
    ctx.poolWide === true &&
    change != null &&
    -change.debt - (Number(ctx.tickRebFxusdDebts ?? "0") || 0) > 0.001;
  const caption = fxT1Caption(
    fxT1Words(ctx, { writtenOff }),
    isTransfer && ctx.transferTo ? `to ${ctx.transferTo.slice(0, 6)}…${ctx.transferTo.slice(-4)}` : undefined,
  );

  const spine: SpineColumnProps = isLiq
    ? {
        icon: "warning",
        warningTone: "critical",
        warningLegs: legs,
        warningTip: ctx.poolWide
          ? "A keeper liquidated the pool from its top tick down, reaching this position's tick. The owner did not act."
          : "A keeper liquidated this position: it repaid the debt and took the collateral plus the bounty. The owner did not act.",
        isLast: !!isLast,
      }
    : ctx.eventType === "tickRebalance" && ctx.redemption
      ? {
          icon: "warning",
          warningTone: "caution",
          warningLegs: legs,
          warningTip:
            "Someone redeemed fxUSD for collateral from the pool's highest-ratio ticks, including this position's. The position gave up collateral and debt of equal value and stays open; the owner did not act.",
          isLast: !!isLast,
        }
      : ctx.eventType === "tickRebalance"
        ? // Derived socialized row — routine adverse, so caution:
          // the pool trimmed the position's whole tick; no action by the owner.
          {
            icon: "warning",
            warningTone: "caution",
            warningLegs: legs,
            warningTip:
              "A keeper rebalanced the tick this position sat in: it repaid part of the debt and took collateral plus the bounty. The position stays open; the owner did not act.",
            isLast: !!isLast,
          }
        : isTransfer
          ? // An ownership handover moves no token: the key. The glyph is the event's
            // meaning, so it wins over the third-party fallback.
            { icon: "handover", isLast: !!isLast }
          : // Third-party operate badges the flow pink (color-grammar §4)
            // rather than replacing it — see spine-column's `externalParty`.
            { tokens, externalParty: !!extBy, isLast: !!isLast };

  const head = useFxHeadSpec({
    ctx,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    externalBy: extBy ?? undefined,
    eventId: event.id,
  });
  // The owner-paid rule (above): an operate or a transfer the owner in force
  // signed.
  const ownTx = ctx.eventType === "operate" || isTransfer;
  const gas = ownTx ? ownerPaidGas({ wallet: ctx.ownerAt ?? event.wallet, gas: event.gas }, ctx.txFrom) : undefined;
  const price = gas ? { gas, prices: [] } : undefined;
  const normalizedSymbol = meta?.normalizedSymbol ?? ctx.poolSymbol;
  // The position's read, and with it the sheet, starts when the card first opens.
  const [active, setActive] = useState(false);
  const onOpen = useCallback(() => setActive(true), []);
  const row = { ctx, txHash: event.txHash, blockNumber: event.blockNumber, blockPeers };
  const sheet = useFxSheet({ ...row, normalizedSymbol, active, before });

  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: "fx",
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    spine,
    head,
    caption,
    // The transaction-sender test (ui-jobs 304), judged where the owner in
    // force is a known EOA, as f(x)'s verdict is.
    actor: {
      by: extBy ?? undefined,
      sent:
        ctx.ownerAtIsContract === false ? { txFrom: ctx.txFrom, owner: ctx.ownerAt, ownerIsAccount: true } : undefined,
    },
    cells: isTransfer ? { none: "An ownership transfer moves no balance" } : { pending: FX_HEADS },
    // The Collateral and Debt cells open into their ledgers where the page
    // ties its timeline to the Lifetime flows panel.
    ledgers: {
      provider: (children) => (
        <FxLedgerProvider eventId={event.id} eventTs={event.timestamp}>
          {children}
        </FxLedgerProvider>
      ),
    },
    price,
    // A sheet whose read is on its way keeps the cells' placeholders; a row the
    // sheet cannot state (undefined) draws the cells.
    sheet,
    onOpen,
    useOpened: () => {
      const opened = useFxOpened({
        ctx,
        txHash: event.txHash,
        blockNumber: event.blockNumber,
        normalizedSymbol,
        blockPeers,
        before,
        price,
      });
      return sheet === null ? { ...opened, cells: { pending: FX_HEADS } } : opened;
    },
    explainer: {
      body: (
        <FxEventExplainer
          ctx={ctx}
          txHash={event.txHash}
          blockNumber={event.blockNumber}
          blockPeers={blockPeers}
          skipLead
        />
      ),
      first: fxExplainerTeaser(ctx, coords),
    },
    learnMore: <LearnMore inline content={fxLearnMoreContent(ctx, terms?.expenseRatio)} />,
  };
  const held = useFxHeldReads(useFxSocializedReads()?.reads ?? null);
  const shareHref = useEventShareHref();
  const pane = useEventPane();
  const copyOnly = () => {
    const notes = new Set<string>();
    const read = held(ctx, event.blockNumber, event.txHash);
    return eventCopyMarkdown({
      title: eventTitleWords(fxEventTitle(event)),
      position: positionTitle("f(x)", { market: tokenSym, noun: POSITION_NOUN.fx, id: ctx.positionId }),
      n: eventNumber,
      of: eventCount(pane?.get()),
      timestamp: event.timestamp,
      txHash: event.txHash,
      block: event.blockNumber,
      url: `${window.location.origin}${shareHref ?? window.location.pathname}`,
      sentences: clauseWords(fxEventClauses(row, read), notes),
      notes,
      // The card's, or before it opens the same sheet over what the page holds.
      sheet: sheet === null ? fxSheet({ ...row, normalizedSymbol, before }, read) : sheet,
      learnMore: fxLearnMoreContent(ctx, terms?.expenseRatio),
    });
  };
  return (
    <EventMarkdownContext.Provider value={{ copyOnly }}>
      <EventCard slots={slots} avatar={null} />
    </EventMarkdownContext.Provider>
  );
}
