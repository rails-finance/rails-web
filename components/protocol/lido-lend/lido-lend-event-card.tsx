"use client";

// One Lido Lend event on the timeline. The disclosure ladder
// (rails-ops standards/detail-page-anatomy.md):
//   T1 — the head: the past-participle kind on the timeline (decision 0045),
//        the verb and the amounts on the event page; the spine carries the
//        amounts.
//   T2 — the cells: collateral after (the core's slot), debt and supply
//        after; on an activation step, the activating
//        and dust balances its log states.
//   T3 — the explanation (lib/lido-lend/words.ts).
//   T4 — the lesson for the kind (lib/lido-lend/learn-more.ts).
//
// Spine: the account on the left and the market on the right. Collateral
// added and WETH supplied go right; WETH borrowed and anything withdrawn come
// left. A settlement on a borrower and a liquidation are acts of another
// account (the warning node, its legs). The market's controls and a guardian
// ban are the protocol's rows (the protocol-change node); an activation step
// moves no token (the hourglass).

import { useContext } from "react";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCells } from "@/components/shared/event-cells";
import { EventLedgerContext, ROW_CELLS } from "@/components/shared/event-ledger-context";
import type { SpineColumnProps, SpineTokenRow } from "@/components/shared/spine-column";
import type { ChainTruthDelta, ChainTruthRowSpec, ChainTruthStat } from "@/components/shared/chain-truth-event";
import { useStatCells } from "@/components/shared/chain-truth-cells";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { EventPageContext } from "@/components/shared/event-page-aside";
import type { BaseActivityEvent, LidoLendTimelineRow } from "@/lib/shared/types/event-shape";
import { WETH_WSTETH_MARKET } from "@/lib/lido-lend/deployment";
import { lidoLendView } from "@/lib/lido-lend/view";
import {
  ACTIVATION_KINDS,
  CONTROL_KINDS,
  LIDO_LEND_EVENT_LABEL,
  lidoLendExplanation,
  lidoLendT1Kind,
} from "@/lib/lido-lend/words";
import { lidoLendEventContent } from "@/lib/lido-lend/learn-more";
import {
  collateralAfterProv,
  debtProv,
  emittedProv,
  splitProv,
  suppliedProv,
  type LidoLendCoords,
} from "@/lib/lido-lend/provenance";

export type LidoLendEvent = BaseActivityEvent & { context: { protocol: "lido-lend"; data: LidoLendTimelineRow } };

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

const num = (v: string | undefined) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);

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
  const toCells = useStatCells(true);
  const page = useContext(EventPageContext) != null;
  const coords: LidoLendCoords = {
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    marketId: market.id,
    account: event.wallet,
  };
  const control = CONTROL_KINDS.has(kind);
  const activation = ACTIVATION_KINDS.has(kind);
  const log = LOG[kind];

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
    tokens.push({
      symbol: token.symbol,
      address: token.address,
      direction: into ? "right" : "left",
      value: f.amountFormatted,
    });
  }
  const third =
    kind === "liquidation" || (kind === "settle" && c.settle?.role === "borrower") ? (c.caller ?? null) : null;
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
    ? { label: LIDO_LEND_EVENT_LABEL[kind], deltas, critical: kind === "liquidation" }
    : { label: lidoLendT1Kind(kind), deltas: [], critical: kind === "liquidation" };

  // ── T2 ────────────────────────────────────────────────────────────────────
  const stats: (ChainTruthStat & { key: string })[] = [];
  const C = market.collateral;
  const L = market.loan;
  if (c.collateralAfter != null && (c.moves === "collateral" || num(c.collateralAfter)))
    stats.push({
      key: "collateral",
      label: "Collateral",
      value: c.collateralAfter,
      symbol: C.symbol,
      address: C.address,
      prov: collateralAfterProv(C.symbol, coords),
      changed: c.moves === "collateral",
    });
  if (c.activation && log) {
    if (c.activation.activating != null)
      stats.push({
        key: "activating",
        label: "Activating",
        value: c.activation.activating,
        symbol: C.symbol,
        address: C.address,
        prov: splitProv("activating", C.symbol, market, log.log, coords),
        changed: kind === "collateral_activating" || kind === "collateral_activated",
      });
    if (num(c.activation.dust))
      stats.push({
        key: "dust",
        label: "Dust",
        value: c.activation.dust!,
        symbol: C.symbol,
        address: C.address,
        prov: splitProv("dust", C.symbol, market, log.log, coords),
        changed: kind === "collateral_dusted",
      });
  }
  if (c.debtAfter != null && (num(c.debtAfter) || num(c.debtBefore)))
    stats.push({
      key: "debt",
      label: "Debt",
      value: c.debtAfter,
      symbol: L.symbol,
      address: L.address,
      prov: debtProv(L.symbol, coords, {}),
      changed: c.debtChange != null && num(c.debtChange) !== 0,
    });
  if (c.suppliedAfter != null && (num(c.suppliedAfter) || num(c.supplyBefore)))
    stats.push({
      key: "supplied",
      label: "Supplied",
      value: c.suppliedAfter,
      symbol: L.symbol,
      address: L.address,
      prov: suppliedProv(L.symbol, coords, {}),
      changed: c.supplyChange != null && num(c.supplyChange) !== 0,
    });
  const cells: EventCells = control
    ? { none: "A change to the market: it moves none of the position's figures" }
    : stats.length
      ? toCells(stats)
      : { none: "No figure of the position moved" };

  const sentences = lidoLendExplanation(c);
  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: "lido-lend",
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    spine,
    head,
    caption: page ? LIDO_LEND_EVENT_LABEL[kind] : lidoLendT1Kind(kind),
    actor: control ? { byOwner: false } : third ? { by: third } : undefined,
    cells,
    ledgers: { none: "no flows panel on Lido Lend" },
    explainer: {
      body: sentences.length > 1 ? <ProseExplainer items={sentences.slice(1)} /> : null,
      first: sentences[0],
    },
    learnMore: <LearnMore inline content={lidoLendEventContent(kind)} />,
  };

  return (
    <EventLedgerContext.Provider value={ROW_CELLS}>
      <EventCard slots={slots} avatar={null} />
    </EventLedgerContext.Provider>
  );
}
