"use client";

// One Lido Lend event on the timeline. The disclosure ladder
// (rails-ops standards/detail-page-anatomy.md):
//   T1 — the head: the past-participle kind on the timeline (decision 0045),
//        the verb and the amounts on the event page; the spine carries the
//        amounts.
//   T2 — the sheet (lido-lend-sheet.ts). Opened, a borrower's row reads the
//        oracle's price at the event's block (one read, kept): the price row's
//        chip, and the LTV after the event.
//   T3 — the explanation (lib/lido-lend/words.ts).
//   T4 — the lesson for the kind (lib/lido-lend/learn-more.ts).
//
// Spine: the account on the left and the market on the right. Collateral
// added and WETH supplied go right; WETH borrowed and anything withdrawn come
// left. A settlement on a borrower and a liquidation are acts of another
// account (the warning node, its legs). The market's controls and a guardian
// ban are the protocol's rows (the protocol-change node); an activation step
// moves no token (the hourglass).

import { formatUnitsExact } from "@/lib/utils/format";
import { useContext } from "react";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventSheet } from "@/components/shared/event-sheet";
import { lidoLendSheet, lidoLendUnloaded } from "@/components/protocol/lido-lend/lido-lend-sheet";
import type { EventCardOpened } from "@/components/shared/event-card";
import { useLidoLendAtBlock, type LidoLendAtBlock } from "@/lib/lido-lend/use-at-block";
import { oraclePlaces } from "@/lib/lido-lend/head";
import type { SpineColumnProps, SpineTokenRow } from "@/components/shared/spine-column";
import { usePreviousEvent, type ChainTruthDelta, type ChainTruthRowSpec } from "@/components/shared/chain-truth-event";
import { isLidoLendEvent } from "@/lib/shared/types/event-shape";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { EventPageContext } from "@/components/shared/event-page-aside";
import type {
  BaseActivityEvent,
  LidoLendHeld,
  LidoLendRider,
  LidoLendTimelineRow,
} from "@/lib/shared/types/event-shape";
import { WETH_WSTETH_MARKET, type LidoLendMarket } from "@/lib/lido-lend/deployment";
import { lidoLendActor, lidoLendView, type LidoLendEventView } from "@/lib/lido-lend/view";
import {
  ACTIVATION_KINDS,
  CONTROL_KINDS,
  LIDO_LEND_EVENT_LABEL,
  lidoLendExplanation,
  lidoLendRiderLine,
  lidoLendT1Kind,
} from "@/lib/lido-lend/words";
import { lidoLendEventContent } from "@/lib/lido-lend/learn-more";
import { atBlockPriceProv, emittedProv, type LidoLendCoords } from "@/lib/lido-lend/provenance";

export type LidoLendEvent = BaseActivityEvent & {
  context: { protocol: "lido-lend"; data: LidoLendTimelineRow; riders?: LidoLendRider[]; held?: LidoLendHeld };
};

/** The log each kind is decoded from, and the field its amount is. */
const LOG: Partial<Record<LidoLendTimelineRow["src"], { log: string; field: string }>> = {
  supply: { log: "Supply", field: "assets" },
  withdraw: { log: "Withdraw", field: "assets" },
  borrow: { log: "Borrow", field: "assets" },
  repay: { log: "Repay", field: "assets" },
  supply_collateral: { log: "SupplyCollateral", field: "assets" },
  withdraw_collateral: { log: "WithdrawCollateral", field: "assets" },
  liquidation: { log: "Liquidate", field: "seizedAssets" },
  settle: { log: "Settle", field: "seizedAssets" },
  fallback_exit: { log: "FallbackExit", field: "collateralSeized" },
  vault_settle: { log: "Settled", field: "collateralSeized" },
  vault_deposit: { log: "Deposit", field: "assets" },
  vault_withdraw: { log: "Withdraw", field: "assets" },
  collateral_activating: { log: "CollateralActivating", field: "amount" },
  collateral_activated: { log: "CollateralActivated", field: "amount" },
  collateral_dusted: { log: "CollateralDusted", field: "amount" },
  collateral_drained: { log: "CollateralDrained", field: "amount" },
};

/** The opened card of a row that reads the oracle: the price the event met, as
 *  the price row's chip, and the sheet at that price. */
export function useLidoLendOpened(
  m: LidoLendMarket,
  coords: LidoLendCoords,
  sheetAt: (read: LidoLendAtBlock) => EventSheet | undefined,
): EventCardOpened {
  const read = useLidoLendAtBlock(m.id, coords.blockNumber!);
  const sheet = sheetAt(read);
  if (read.status !== "ok") return { sheet };
  return {
    sheet,
    price: {
      prices: [
        {
          symbol: m.collateral.symbol,
          address: m.collateral.address,
          usd: read.price,
          unit: { format: (n) => `${n.toFixed(4)} ${m.loan.symbol}` },
          named: { note: `market oracle at block ${read.priceBlock.toLocaleString("en-US")}` },
          info: atBlockPriceProv(m, coords, read.priceBlock, read.priceRaw),
          value: formatUnitsExact(read.priceRaw, oraclePlaces(m)),
          figure: "lido-lend-oracle",
        },
      ],
    },
  };
}

/** The rows whose card reads the oracle when opened: the borrower's, and a
 *  lender's settlement (paid in collateral at that price). */
const PRICED = (c: LidoLendEventView) =>
  c.positionSide === "borrow" || (c.eventType === "settle" && c.settle?.role === "lender");

/** The event's last row on the borrow side, its riders' included. */
const lastBorrowRow = (e: BaseActivityEvent): LidoLendTimelineRow | null =>
  isLidoLendEvent(e)
    ? [e.context.data, ...(e.context.riders ?? []).map((r) => r.data)]
        .filter((r) => r.side === "borrow")
        .reduce<LidoLendTimelineRow | null>((a, r) => (a && a.log_index > r.log_index ? a : r), null)
    : null;
const borrowSide = (e: BaseActivityEvent) => lastBorrowRow(e) != null;

export function LidoLendEventCard({
  event,
  isLast,
  eventNumber,
}: {
  event: LidoLendEvent;
  isLast?: boolean;
  eventNumber?: number;
}) {
  // One market is deployed; its tokens price every row.
  const market = WETH_WSTETH_MARKET;
  const c = lidoLendView(event.context.data, market);
  const kind = c.eventType;
  const page = useContext(EventPageContext) != null;
  // The debt after the account's last borrow-side row before this one, an
  // activation step in that row's transaction included.
  const previous = usePreviousEvent(event.id, borrowSide);
  const last = previous ? lastBorrowRow(previous) : null;
  const coords: LidoLendCoords = {
    ...(last?.debt_after != null ? { previous: { debtAfter: last.debt_after, block: Number(last.block_number) } } : {}),
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    marketId: market.id,
    account: event.wallet,
  };
  const control = CONTROL_KINDS.has(kind);
  const extBy = lidoLendActor(c, event.wallet);
  const activation = ACTIVATION_KINDS.has(kind);
  const log = LOG[kind];
  // The controller's activation steps logged in this action's transaction, in
  // log order (lib/lido-lend/same-tx.ts): each draws as a line on this card.
  const riders = event.context.riders ?? [];
  const riderViews = riders.map((r) => lidoLendView(r.data, market));

  // ── T1 and the spine ──────────────────────────────────────────────────────
  const deltas: ChainTruthDelta[] = [];
  const tokens: SpineTokenRow[] = [];
  for (const f of event.flows) {
    const token = f.token === market.collateral.address ? market.collateral : market.loan;
    const into = f.direction === "in";
    deltas.push({
      value: into ? f.amountFormatted : -f.amountFormatted,
      symbol: token.symbol,
      address: token.address,
      prov: emittedProv(`${token.symbol} moved`, log?.log ?? kind, log?.field ?? "assets", coords),
      suffix: token.symbol,
    });
    // The position side (rails-ops decision 0075, point 7): the market's
    // collateral is collateral; its loan token is debt on a borrow or repay
    // and a deposit on a supply, a withdrawal or a vault's move. A
    // settlement or a fallback exit names no side.
    const side =
      token === market.collateral
        ? ("collateral" as const)
        : kind === "borrow" || kind === "repay"
          ? ("debt" as const)
          : kind === "supply" || kind === "withdraw" || kind.startsWith("vault_")
            ? ("collateral" as const)
            : undefined;
    tokens.push({
      symbol: token.symbol,
      address: token.address,
      direction: into ? "right" : "left",
      value: f.amountFormatted,
      side,
    });
  }
  const spine: SpineColumnProps = control
    ? { icon: "protocol-change", isLast: !!isLast }
    : activation
      ? {
          icon: kind === "collateral_activating" || kind === "collateral_dusted" ? "extend" : "no-change",
          isLast: !!isLast,
        }
      : kind === "liquidation" || (kind === "settle" && c.settle?.role === "borrower")
        ? {
            icon: "warning",
            warningLegs: event.flows.map((f) => ({
              value: f.amountFormatted,
              symbol: f.tokenSymbol,
              address: f.token,
              direction: "left" as const,
            })),
            isLast: !!isLast,
          }
        : tokens.length
          ? { tokens, isLast: !!isLast }
          : { icon: "no-change", isLast: !!isLast };
  const head: ChainTruthRowSpec = page
    ? {
        sameBlock: {
          off: "No same-block place is stated for this family's events yet.",
          standard: "S104",
        },
        label: LIDO_LEND_EVENT_LABEL[kind],
        deltas,
        critical: kind === "liquidation",
      }
    : {
        sameBlock: {
          off: "No same-block place is stated for this family's events yet.",
          standard: "S104",
        },
        label: lidoLendT1Kind(kind),
        deltas: [],
        critical: kind === "liquidation",
      };

  // ── T2 ────────────────────────────────────────────────────────────────────
  const priced = PRICED(c) && !control && !activation;
  const sheetAt = (read: LidoLendAtBlock | null) =>
    lidoLendSheet(
      {
        row: event.context.data,
        steps: riders.map((r) => r.data),
        held: event.context.held,
        m: market,
        coords,
        label: event.actionLabel,
        log,
      },
      read,
    );

  const sentences = [...lidoLendExplanation(c), ...riderViews.flatMap((r) => lidoLendExplanation(r))];
  // The steps' lines, under the head: visible on the closed card.
  const band =
    riderViews.length > 0 ? (
      <div
        className="px-5 pb-3 space-y-0.5"
        data-anatomy="T13·lido-lend T14·lido-lend"
        data-lido-lend-riders={riderViews.length}
      >
        {riderViews.map((r, i) => (
          <p key={riders[i].id} className="text-xs leading-relaxed text-rb-500" data-lido-lend-rider={r.eventType}>
            {lidoLendRiderLine(r, kind)}
          </p>
        ))}
      </div>
    ) : undefined;
  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: "lido-lend",
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    ...(band ? { band } : {}),
    spine,
    head,
    caption: page ? LIDO_LEND_EVENT_LABEL[kind] : lidoLendT1Kind(kind),
    actor: control ? { byOwner: false } : extBy ? { by: extBy } : undefined,
    cells: {
      none: !control
        ? "No figure of the position moved"
        : event.context.held?.unloaded
          ? lidoLendUnloaded(event.context.held.unloaded)
          : "A change to the market: the account held nothing in it then",
    },
    sheet: sheetAt(priced ? { status: "loading" } : null),
    ledgers: { off: "Lido Lend's card draws no ledger: no ledger provider is built for it yet.", standard: "S129" },
    explainer: {
      body: sentences.length > 1 ? <ProseExplainer items={sentences.slice(1)} /> : null,
      first: sentences[0],
    },
    learnMore: <LearnMore inline content={lidoLendEventContent(kind)} />,
    ...(priced ? { useOpened: () => useLidoLendOpened(market, coords, sheetAt) } : {}),
  };

  return <EventCard slots={slots} avatar={null} />;
}
