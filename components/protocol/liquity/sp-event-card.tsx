"use client";

// One timeline row of a Liquity V2 (or fork) stability-pool deposit, on the shared
// event-card shell (components/shared/event-card.tsx), as Polaris's deposit
// row draws it: T1 the label with the moved amounts on the spine, T2 the
// balance sheet (sp-sheet.ts) and the price row (the depositor's gas), T3 the
// row in words (lib/liquity-v2/sp-event-prose.ts), then the Troves its
// transaction acted on (sp-tx-troves.tsx, ui-jobs 751).

import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCellSpec } from "@/components/shared/event-cells";
import type { SpineTokenRow } from "@/components/shared/spine-column";
import type { EventGas } from "@/components/shared/event-price-row";
import { txCell } from "@/components/shared/event-tx-cell";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { formatCompact } from "@/lib/shared/format-compact";
import { fmtGain, fmtKept } from "@/lib/liquity/figure-format";
import { LIQUITY_V2_SP, spPoolOf, type SpDeployment } from "@/lib/liquity-v2/sp-deployment";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { big, exactUnits, units } from "@/lib/liquity-v2/sp-math";
import { depositNotesOf, spCompoundProv, spLiqProvFor, spTouchProv } from "@/lib/liquity-v2/sp-provenance";
import type { ChainTruthDelta } from "@/components/shared/chain-truth-event";
import { DEPOSIT_TOUCH_TIP } from "@/lib/liquity-v2/touch-words";
import { spEventLabel, spEventSentences, spSenderSentence } from "@/lib/liquity-v2/sp-event-prose";
import { LinkedAddress } from "@/components/shared/linked-address";
import type { LiquityV2DepositEventRow } from "@/lib/sources/api/liquity-v2-sp";
import { spDepositAfterProv, spDepositSheet } from "./sp-sheet";
import { SpTxTroves } from "./sp-tx-troves";
import { heldTxTroves, useTxTroves } from "@/lib/liquity-v2/tx-troves";
import { txTrovesLine, txTrovesText } from "@/lib/liquity-v2/tx-troves-words";
import { shortPositionId } from "@/lib/shared/position-name";
import { liquityV2RedeemerHref, sentRedemption } from "@/lib/liquity-v2/redeemer-routes";

const ZERO = BigInt(0);
/** A kept amount and a collateral gain as the row states them (the rail
 *  map writes the same, lib/liquity/figure-format.ts). */
const keptText = (raw: bigint): string => fmtKept(units(raw));
const collText = (raw: bigint): string => fmtGain(units(raw));

function amountCell(
  key: string,
  label: string,
  raw: bigint,
  symbol: string,
  address: string,
  info: Provenance,
): EventCellSpec {
  return {
    kind: "stat",
    key,
    label,
    changed: true,
    figure: `liquity-v2-sp-${key}`,
    value: {
      after: { text: `${formatCompact(units(raw))} ${symbol}`, info, value: exactUnits(raw) },
      icon: symbol,
      iconAddress: address,
    },
  };
}

/** The transaction's gas, where the depositor sent it: the receipt's gas used
 *  times its effective gas price, in ETH (the rows carry no ETH price). */
function depositorGas(r: LiquityV2DepositEventRow<string>): EventGas | undefined {
  if (!r.tx_from || r.tx_from.toLowerCase() !== r.depositor.toLowerCase()) return undefined;
  if (!r.gas_used || !r.effective_gas_price) return undefined;
  const eth = units(big(r.gas_used) * big(r.effective_gas_price));
  return eth > 0 ? { eth, usd: 0, gasUsed: Number(r.gas_used), gasPriceWei: r.effective_gas_price } : undefined;
}

/** The row's sentences, the sender's linked to its wallet page, or to its
 *  redeemer page where the transaction holds a redemption it sent, then the
 *  Troves its transaction acted on (ui-jobs 751). The redeemer pages and the
 *  transaction's Troves are Liquity V2's; a fork's row states its sentences. */
function Bullets({ row, coll, dep }: { row: LiquityV2DepositEventRow<string>; coll: string; dep: SpDeployment }) {
  const sender = row.tx_from ? spSenderSentence(row.tx_from) : null;
  const v2 = dep.id === "liquity-v2";
  const txTroves = useTxTroves(v2 ? row.tx_hash : "");
  const redeemerHref =
    row.tx_from && txTroves && sentRedemption(txTroves.rows, row.tx_from) ? liquityV2RedeemerHref(row.tx_from) : null;
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
      {spEventSentences(row, coll, dep.stable.symbol).map((l) =>
        l === sender && row.tx_from ? (
          <li key={l}>
            <LinkedAddress address={row.tx_from} holderOf={dep.session as SessionProtocol} href={redeemerHref} /> sent
            the transaction.
          </li>
        ) : (
          <li key={l}>{l}</li>
        ),
      )}
      {v2 && <SpTxTroves txHash={row.tx_hash} />}
    </ul>
  );
}

export function LiquityV2DepositEventCard({
  row,
  isLast,
  eventNumber,
  dep = LIQUITY_V2_SP,
}: {
  row: LiquityV2DepositEventRow<string>;
  /** The deployment: Liquity V2, or a fork (lib/liquity-v2/sp-deployment.ts). */
  dep?: SpDeployment;
  isLast: boolean;
  /** The timeline's number: the pill links the event's page (P4). */
  eventNumber?: number;
}) {
  const branch = spPoolOf(dep, row.collateral_type);
  const c = branch.symbol;
  const S = dep.stable.symbol;
  const SA = dep.stable.address;
  const coord = (summary: string, note?: ReceiptNote) =>
    spTouchProv(summary, row.tx_hash, row.block_number, row.collateral_type, dep, note);
  const change = big(row.top_up_or_withdrawal);
  const collClaimed = big(row.coll_gain_claimed);
  const yieldClaimed = big(row.yield_gain_claimed);

  const tokens: SpineTokenRow[] = [];
  if (change !== ZERO)
    tokens.push({
      symbol: S,
      address: SA,
      direction: change > ZERO ? "right" : "left",
      popover: true,
      value: units(change > ZERO ? change : -change),
      verb: change > ZERO ? "deposited" : "withdrawn",
      side: "collateral",
    });
  if (collClaimed > ZERO)
    tokens.push({
      symbol: c,
      address: branch.collateralAddr,
      direction: "left",
      popover: true,
      value: units(collClaimed),
      verb: "claimed",
      side: "paid-in",
    });
  if (yieldClaimed > ZERO)
    tokens.push({
      symbol: S,
      address: SA,
      direction: "left",
      popover: true,
      value: units(yieldClaimed),
      verb: "claimed",
    });
  // A compound (withdrawFromSP(0), no claim) moves no token: the yield it
  // kept joins the deposit, and the collateral it did not claim is stashed in
  // the pool. Where a loss since the last touch landed with it, the head and
  // spine state the deposit's change instead (after − before, with its sign),
  // and the yield and the loss stay in the sheet.
  const label = spEventLabel(row);
  const deltas: ChainTruthDelta[] = [];
  if (label === "Compounded") {
    const yieldAdded = big(row.yield_gain_since) - yieldClaimed;
    const stashed = big(row.coll_gain_since) - collClaimed;
    const lossToo = big(row.deposit_loss) > ZERO;
    const sinceAndClaimed = (since: string, claimed: string) => ({
      since: exactUnits(big(since)),
      claimed: exactUnits(big(claimed)),
    });
    const bold = lossToo ? big(row.deposit_after) - big(row.deposit_before) : yieldAdded;
    if (bold !== ZERO) {
      const mag = bold < ZERO ? -bold : bold;
      tokens.push({
        symbol: S,
        address: SA,
        // A fall points out of the deposit, so the arrow reads with the "−".
        direction: bold < ZERO ? "left" : "right",
        popover: true,
        value: units(mag),
        display: lossToo ? `${bold < ZERO ? "−" : "+"}${keptText(mag)}` : keptText(mag),
        verb: lossToo ? "deposit change" : "added to the deposit",
        side: "collateral",
      });
      deltas.push({
        value: units(bold),
        symbol: S,
        address: SA,
        exact: exactUnits(bold),
        display: keptText(mag),
        prov: lossToo
          ? spLiqProvFor(dep).depositChange(
              row.collateral_type,
              row.tx_hash,
              row.block_number,
              exactUnits(big(row.deposit_before)),
              exactUnits(big(row.deposit_after)),
            )
          : spCompoundProv(
              "yield",
              row.tx_hash,
              row.block_number,
              row.collateral_type,
              sinceAndClaimed(row.yield_gain_since, row.yield_gain_claimed),
              dep,
            ),
      });
    }
    if (stashed > ZERO) {
      tokens.push({
        symbol: c,
        address: branch.collateralAddr,
        direction: "right",
        popover: true,
        value: units(stashed),
        display: collText(stashed),
        verb: "stashed",
      });
      deltas.push({
        label: "Stashed",
        value: units(stashed),
        symbol: c,
        address: branch.collateralAddr,
        exact: exactUnits(stashed),
        display: collText(stashed),
        prov: spCompoundProv(
          "stash",
          row.tx_hash,
          row.block_number,
          row.collateral_type,
          sinceAndClaimed(row.coll_gain_since, row.coll_gain_claimed),
          dep,
        ),
      });
    }
  }
  if (tokens.length === 0) tokens.push({ symbol: S, address: SA });

  const cells: EventCellSpec[] = [
    amountCell(
      "deposit-after",
      "Deposit after",
      big(row.deposit_after),
      S,
      SA,
      spDepositAfterProv(
        row,
        "Deposit after — the deposit after this operation, replayed from the operations: the deposit before it, less the loss, plus the change and the yield, less the yield claimed.",
        dep,
      ),
    ),
    ...(big(row.coll_gain_since) > ZERO
      ? [
          {
            ...amountCell(
              "coll-gain",
              `${c} paid in`,
              big(row.coll_gain_since),
              c,
              branch.collateralAddr,
              coord(`${c} paid in — the DepositOperation's ethGainSinceLastOperation.`, depositNotesOf(dep, c).collIn),
            ),
            sub: [{ content: `${formatCompact(units(collClaimed))} claimed` }],
          },
        ]
      : []),
    txCell({
      txHash: row.tx_hash,
      block: row.block_number,
      info: coord("Block — the block this DepositOperation was logged in."),
      chainId: dep.chainId,
    }),
  ];

  const slots: EventCardSlots = {
    event: {
      id: row.event_key,
      family: `${dep.id}-sp`,
      txHash: row.tx_hash,
      blockNumber: Number(row.block_number),
      timestamp: Number(row.block_timestamp),
      number: eventNumber,
    },
    spine: { tokens, isLast },
    head: {
      sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
      label,
      labelTip: label === "No change" ? DEPOSIT_TOUCH_TIP : undefined,
      deltas,
    },
    caption: label,
    cells,
    sheet: spDepositSheet(row, dep),
    ledgers: { none: "A deposit's balance is the Deposit side's total.", standard: "S129" },
    price: { gas: depositorGas(row), prices: [] },
    explainer: { body: <Bullets row={row} coll={c} dep={dep} /> },
    tell: () => {
      const held = dep.id === "liquity-v2" ? heldTxTroves(row.tx_hash) : null;
      const line = held && txTrovesLine(held);
      return {
        title: label,
        sentences: [
          ...spEventSentences(row, c, S),
          ...(line ? [txTrovesText(line, (t) => `Trove ${shortPositionId(t.troveId)} (${t.collateralType})`)] : []),
        ],
      };
    },
    learnMore: { off: "No learn-more modal is written for a Stability Pool deposit's events yet.", standard: "S132" },
  };
  return <EventCard slots={slots} avatar={null} />;
}
