"use client";

// One timeline row of a Liquity V1 LQTY stake, on the shared event-card shell
// (components/shared/event-card.tsx), as the deposit's row draws it
// (v1-sp-event-card.tsx): T1 the label with the moved amounts on the spine,
// T2 the balance sheet (v1-staking-sheet.ts), T3 the row in words
// (lib/liquity-v1/staking-event-prose.ts). The rows carry no sender or gas.

import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCellSpec } from "@/components/shared/event-cells";
import type { SpineTokenRow } from "@/components/shared/spine-column";
import { txCell } from "@/components/shared/event-tx-cell";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { formatCompact } from "@/lib/shared/format-compact";
import { TOKEN_ADDRESSES } from "@/lib/shared/token-addresses";
import { NATIVE } from "@/lib/shared/asset-roster";
import { big, exactUnits, units } from "@/lib/liquity-v1/staking-math";
import { V1_STAKE_NOTES as NOTES } from "@/lib/liquity-v1/receipt-notes";
import { stReplayedProv, stTouchProv } from "@/lib/liquity-v1/staking-provenance";
import { stEventLabel, stEventSentences } from "@/lib/liquity-v1/staking-event-prose";
import type { LiquityV1StakeEventRow } from "@/lib/sources/api/liquity-v1-staking";
import { stStakeSheet } from "./v1-staking-sheet";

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
    figure: `liquity-v1-st-${key}`,
    value: {
      after: { text: `${formatCompact(units(raw))} ${symbol}`, info, value: exactUnits(raw) },
      icon: symbol,
      iconAddress: address,
    },
  };
}

export function LiquityV1StakeEventCard({
  row,
  isLast,
  eventNumber,
}: {
  row: LiquityV1StakeEventRow;
  isLast: boolean;
  /** The timeline's number: the pill links the event's page (P4). */
  eventNumber?: number;
}) {
  const coord = (summary: string, words?: ReceiptNote) => stTouchProv(summary, words, row.tx_hash, row.block_number);
  const change = big(row.stake_change);
  const lusd = big(row.lusd_gain);
  const eth = big(row.eth_gain);
  const label = stEventLabel(row);

  const tokens: SpineTokenRow[] = [];
  if (change !== ZERO)
    tokens.push({
      symbol: "LQTY",
      address: TOKEN_ADDRESSES.LQTY,
      direction: change > ZERO ? "right" : "left",
      popover: true,
      value: units(change > ZERO ? change : -change),
      verb: change > ZERO ? "staked" : "unstaked",
      side: "collateral",
    });
  if (lusd > ZERO)
    tokens.push({
      symbol: "LUSD",
      address: TOKEN_ADDRESSES.LUSD,
      direction: "left",
      popover: true,
      value: units(lusd),
      verb: "claimed",
    });
  if (eth > ZERO)
    tokens.push({
      symbol: "ETH",
      address: NATIVE,
      direction: "left",
      popover: true,
      value: units(eth),
      verb: "claimed",
    });
  if (tokens.length === 0) tokens.push({ symbol: "LQTY", address: TOKEN_ADDRESSES.LQTY });

  const cells: EventCellSpec[] = [
    amountCell(
      "stake-after",
      "Stake after",
      big(row.stake_after),
      "LQTY",
      TOKEN_ADDRESSES.LQTY,
      // A claim (unstake(0)) emits no StakeChanged: its stake is carried over,
      // as the sheet's total says.
      row.operation === "claim"
        ? stReplayedProv(
            "Stake after — the stake before this claim, carried over: unstake(0) emits no StakeChanged.",
            NOTES.stakeAfter,
          )
        : coord("Stake after — the event's StakeChanged _newStake.", NOTES.stakeAfter),
    ),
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
      family: "liquity-v1-st",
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
      deltas: [],
    },
    caption: label,
    cells,
    sheet: stStakeSheet(row),
    ledgers: { none: "A stake's balance is the Stake side's total.", standard: "S129" },
    price: { prices: [] },
    explainer: {
      body: (
        <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
          {stEventSentences(row).map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ),
    },
    learnMore: { off: "No learn-more modal is written for a LQTY stake's events yet.", standard: "S132" },
  };
  return <EventCard slots={slots} avatar={null} />;
}
