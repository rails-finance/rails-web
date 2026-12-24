"use client";

// One Lido Lend event on the timeline. The disclosure ladder
// (rails-ops standards/detail-page-anatomy.md):
//   T1 — the head: the past-participle kind on the timeline (decision 0045),
//        the verb and the amounts on the event page; the spine carries the
//        amounts.
//   T2 — the cells: collateral after (the core's slot), debt and supply
//        after; on an activation step, the activating
//        and dust balances its log states. Opened, a borrower's row reads
//        the oracle's price at the event's block (one read, kept): the price
//        row's chip, and the LTV after the event.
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
import { factorText } from "@/lib/shared/format-compact";
import { useContext } from "react";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCells, EventCellSpec } from "@/components/shared/event-cells";
import type { EventCardOpened } from "@/components/shared/event-card";
import { PendingBar } from "@/components/shared/event-ledger";
import { useLidoLendAtBlock } from "@/lib/lido-lend/use-at-block";
import { ltvAt, oraclePlaces } from "@/lib/lido-lend/head";
import { EventLedgerContext, ROW_CELLS } from "@/components/shared/event-ledger-context";
import type { SpineColumnProps, SpineTokenRow } from "@/components/shared/spine-column";
import type { ChainTruthDelta, ChainTruthRowSpec, ChainTruthStat } from "@/components/shared/chain-truth-event";
import { useStatCells } from "@/components/shared/chain-truth-cells";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { EventPageContext } from "@/components/shared/event-page-aside";
import type { BaseActivityEvent, LidoLendRider, LidoLendTimelineRow } from "@/lib/shared/types/event-shape";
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
import {
  atBlockPriceProv,
  ltvAtEventProv,
  collateralAfterProv,
  debtProv,
  emittedProv,
  splitProv,
  suppliedProv,
  type LidoLendCoords,
} from "@/lib/lido-lend/provenance";

export type LidoLendEvent = BaseActivityEvent & {
  context: { protocol: "lido-lend"; data: LidoLendTimelineRow; riders?: LidoLendRider[] };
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

/** The opened card of a borrower's row: the oracle price the event met, as
 *  the price row's chip, and the LTV after the event at that price. A cell
 *  holds its place while the read is out; a failed read draws none. */
export function useLidoLendOpened(
  c: LidoLendEventView,
  m: LidoLendMarket,
  coords: LidoLendCoords,
  cells: EventCells,
): EventCardOpened {
  const read = useLidoLendAtBlock(m.id, coords.blockNumber!);
  const base = Array.isArray(cells) ? cells : [];
  const debt = num(c.debtAfter);
  const coll = num(c.collateralAfter);
  const risk = debt != null && debt > 0 && coll != null && coll > 0;
  if (read.status === "loading")
    return risk
      ? {
          cells: [
            ...base,
            { kind: "stat", key: "ltv", label: "LTV", changed: false, value: { after: { text: <PendingBar /> } } },
          ],
        }
      : {};
  if (read.status !== "ok") return {};
  const ltv = ltvAt(debt, coll, read.price);
  const extra: EventCellSpec[] =
    risk && ltv != null
      ? [
          {
            kind: "stat",
            key: "ltv",
            label: "LTV",
            changed: false,
            value: {
              after: {
                text: `${(ltv * 100).toFixed(1)}%`,
                info: ltvAtEventProv(m, coords, {
                  debt: c.debtAfter!,
                  collateral: c.collateralAfter!,
                  price: formatUnitsExact(read.priceRaw, oraclePlaces(m)),
                  priceBlock: read.priceBlock,
                }),
              },
            },
            sub: [
              { content: `liquidation at ${factorText(m.lltv)}` },
              {
                content: <span data-anatomy="T12·lido-lend">after the event, at the oracle&rsquo;s price then</span>,
              },
            ],
          },
        ]
      : [];
  return {
    ...(extra.length ? { cells: [...base, ...extra] } : {}),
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
  const extBy = lidoLendActor(c, event.wallet);
  const activation = ACTIVATION_KINDS.has(kind);
  const log = LOG[kind];
  // The controller's activation steps logged in this action's transaction, in
  // log order (lib/lido-lend/same-tx.ts): each draws as a line on this card
  // and adds its split to the cells.
  const riders = event.context.riders ?? [];
  const riderViews = riders.map((r) => lidoLendView(r.data, market));
  // The split the cells state: the card's own log's, else the last step's
  // (the controller's position struct after the transaction's last step).
  const lastRider = riderViews[riderViews.length - 1];
  const split = c.activation
    ? { a: c.activation, log }
    : lastRider?.activation
      ? { a: lastRider.activation, log: LOG[lastRider.eventType] }
      : null;
  const riderKinds = new Set(riderViews.map((r) => r.eventType));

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
  if (split?.log) {
    const moved = (k: string) => kind === k || riderKinds.has(k as typeof kind);
    if (split.a.activating != null)
      stats.push({
        key: "activating",
        label: "Activating",
        value: split.a.activating,
        symbol: C.symbol,
        address: C.address,
        prov: splitProv("activating", C.symbol, market, split.log.log, coords),
        changed: moved("collateral_activating") || moved("collateral_activated"),
      });
    if (num(split.a.dust))
      stats.push({
        key: "dust",
        label: "Dust",
        value: split.a.dust!,
        symbol: C.symbol,
        address: C.address,
        prov: splitProv("dust", C.symbol, market, split.log.log, coords),
        changed: moved("collateral_dusted"),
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
    cells,
    ledgers: { off: "Lido Lend's cells draw no ledger: no ledger provider is built for them yet.", standard: "S129" },
    explainer: {
      body: sentences.length > 1 ? <ProseExplainer items={sentences.slice(1)} /> : null,
      first: sentences[0],
    },
    learnMore: <LearnMore inline content={lidoLendEventContent(kind)} />,
    ...(PRICED(c) && !control && !activation ? { useOpened: () => useLidoLendOpened(c, market, coords, cells) } : {}),
  };

  return (
    <EventLedgerContext.Provider value={ROW_CELLS}>
      <EventCard slots={slots} avatar={null} />
    </EventLedgerContext.Provider>
  );
}
