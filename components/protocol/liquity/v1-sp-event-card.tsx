"use client";

// One timeline row of a Liquity V1 stability-pool deposit, on the shared
// event-card shell (components/shared/event-card.tsx), as Liquity V2's
// deposit row draws it (sp-event-card.tsx): T1 the label with the moved
// amounts on the spine, T2 the balance sheet (v1-sp-sheet.ts), T3 the row in
// words (lib/liquity-v1/sp-event-prose.ts). The rows carry no sender or gas.

import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCellSpec } from "@/components/shared/event-cells";
import type { SpineTokenRow } from "@/components/shared/spine-column";
import { txCell } from "@/components/shared/event-tx-cell";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { formatCompact } from "@/lib/shared/format-compact";
import { TOKEN_ADDRESSES } from "@/lib/shared/token-addresses";
import { NATIVE } from "@/lib/shared/asset-roster";
import { big, exactUnits, units } from "@/lib/liquity-v1/sp-math";
import { V1_DEPOSIT_NOTES as NOTES } from "@/lib/liquity-v1/receipt-notes";
import { spTouchProv } from "@/lib/liquity-v1/sp-provenance";
import { DEPOSIT_TOUCH_TIP } from "@/lib/liquity-v2/touch-words";
import { spEventLabel, spEventSentences } from "@/lib/liquity-v1/sp-event-prose";
import type { LiquityV1DepositEventRow } from "@/lib/sources/api/liquity-v1-sp";
import { spDepositSheet } from "./v1-sp-sheet";

const ZERO = BigInt(0);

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
    figure: `liquity-v1-sp-${key}`,
    value: {
      after: { text: `${formatCompact(units(raw))} ${symbol}`, info, value: exactUnits(raw) },
      icon: symbol,
      iconAddress: address,
    },
  };
}

export function LiquityV1DepositEventCard({
  row,
  isLast,
  eventNumber,
}: {
  row: LiquityV1DepositEventRow;
  isLast: boolean;
  /** The timeline's number: the pill links the event's page (P4). */
  eventNumber?: number;
}) {
  const coord = (summary: string, words?: ReceiptNote) => spTouchProv(summary, words, row.tx_hash, row.block_number);
  const change = big(row.top_up_or_withdrawal);
  const eth = big(row.eth_gain);
  const lqty = big(row.lqty_gain);
  const label = spEventLabel(row);

  const tokens: SpineTokenRow[] = [];
  if (change !== ZERO)
    tokens.push({
      symbol: "LUSD",
      address: TOKEN_ADDRESSES.LUSD,
      direction: change > ZERO ? "right" : "left",
      popover: true,
      value: units(change > ZERO ? change : -change),
      verb: change > ZERO ? "deposited" : "withdrawn",
      side: "collateral",
    });
  if (eth > ZERO)
    tokens.push({
      symbol: "ETH",
      address: NATIVE,
      direction: "left",
      popover: true,
      value: units(eth),
      verb: row.operation === "withdrawETHGainToTrove" ? "to Trove" : "claimed",
      side: "paid-in",
    });
  if (lqty > ZERO)
    tokens.push({
      symbol: "LQTY",
      address: TOKEN_ADDRESSES.LQTY,
      direction: "left",
      popover: true,
      value: units(lqty),
      verb: "claimed",
    });
  if (tokens.length === 0) tokens.push({ symbol: "LUSD", address: TOKEN_ADDRESSES.LUSD });

  const cells: EventCellSpec[] = [
    amountCell(
      "deposit-after",
      "Deposit after",
      big(row.deposit_after),
      "LUSD",
      TOKEN_ADDRESSES.LUSD,
      coord("Deposit after — the event's UserDepositChanged _newDeposit.", NOTES.depositAfter),
    ),
    ...(big(row.deposit_loss) > ZERO
      ? [
          amountCell(
            "burned",
            "Burned since last event",
            big(row.deposit_loss),
            "LUSD",
            TOKEN_ADDRESSES.LUSD,
            coord("Burned since last event — the event's ETHGainWithdrawn _LUSDLoss.", NOTES.usedBefore),
          ),
        ]
      : []),
    txCell({
      txHash: row.tx_hash,
      block: row.block_number,
      info: coord("Block — the block this event's logs were emitted in."),
      chainId: MAINNET_CHAIN_ID,
    }),
  ];

  const slots: EventCardSlots = {
    event: {
      id: row.event_key,
      family: "liquity-v1-sp",
      txHash: row.tx_hash,
      blockNumber: Number(row.block_number),
      timestamp: Number(row.block_timestamp),
      number: eventNumber,
    },
    spine: { tokens, isLast },
    head: {
      sameBlock: {
        off: "No same-block place is stated for this family's events yet.",
        standard: "S104",
      },
      label,
      labelTip: label === "No change" ? DEPOSIT_TOUCH_TIP : undefined,
      deltas: [],
    },
    caption: label,
    cells,
    sheet: spDepositSheet(row),
    ledgers: { none: "A deposit's balance is the Deposit side's total.", standard: "S129" },
    price: { prices: [] },
    explainer: {
      body: (
        <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
          {spEventSentences(row).map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ),
    },
    learnMore: { off: "No learn-more modal is written for a Stability Pool deposit's events yet.", standard: "S132" },
  };
  return <EventCard slots={slots} avatar={null} />;
}
