"use client";

// One timeline row of a Polaris Earn Pool deposit or Floor Loan, on
// the shared event-card shell (components/shared/event-card.tsx): T1 the label
// with the moved amounts on the spine, T2 the balance sheet
// (polaris-sp-loan-sheet.ts; a transfer keeps its cells) and the price row
// (the holder's gas), T3 the row in words (lib/polaris/sp-event-prose.ts,
// lib/polaris/loan-event-prose.ts).

import type { ReceiptNote } from "@/components/shared/provenance";
import { POLARIS_DEPOSIT_EVENT_NOTES, POLARIS_LOAN_EVENT_NOTES } from "@/lib/polaris/receipt-notes";
import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCellSpec } from "@/components/shared/event-cells";
import type { SpineColumnProps, SpineTokenRow } from "@/components/shared/spine-column";
import { txCell } from "@/components/shared/event-tx-cell";
import { formatCompact } from "@/lib/shared/format-compact";
import { FPETH, PETH, POLARIS_CHAIN_ID, POLARIS_MARKET_CONFIG, POLARIS_WETH } from "@/lib/polaris/asset-catalog";
import { spineLink, spineTiny } from "@/lib/polaris/figure-format";
import { big, exactUnits, feeAtTouch, units } from "@/lib/polaris/sp-loan-math";
import { touchProv, loanIndexProv } from "@/lib/polaris/sp-loan-provenance";
import { spEventLabel, spEventSentences } from "@/lib/polaris/sp-event-prose";
import { loanEventLabel, loanEventSentences } from "@/lib/polaris/loan-event-prose";
import type { PolarisDepositEventRow, PolarisLoanEventRow } from "@/lib/sources/api/polaris-sp-loans";
import type { Provenance } from "@/components/shared/provenance";
import type { EventGas } from "@/components/shared/event-price-row";
import { polarisDepositSheet, polarisLoanSheet } from "./polaris-sp-loan-sheet";
import { usePethAccountPath, walletOwner } from "./polaris-peth-path";

const ZERO = BigInt(0);

function amountCell(
  key: string,
  label: string,
  raw: bigint,
  symbol: string,
  address: string,
  info: Provenance,
  changed = true,
): EventCellSpec {
  return {
    kind: "stat",
    key,
    label,
    changed,
    figure: `polaris-${key}`,
    value: {
      after: { text: `${formatCompact(units(raw))} ${symbol}`, info, value: exactUnits(raw) },
      icon: symbol,
      iconAddress: address,
    },
  };
}

/** The transaction's gas, where the position's holder sent it: the receipt's
 *  gas used times its gas price, in ETH (the rows carry no ETH price). */
function holderGas(
  r: { tx_from: string | null; tx_gas_used: string | null; tx_gas_price: string | null },
  holder: string | null,
): EventGas | undefined {
  if (!holder || !r.tx_from || r.tx_from.toLowerCase() !== holder.toLowerCase()) return undefined;
  if (!r.tx_gas_used || !r.tx_gas_price) return undefined;
  const eth = units(big(r.tx_gas_used) * big(r.tx_gas_price));
  return eth > 0 ? { eth, usd: 0, gasUsed: Number(r.tx_gas_used), gasPriceWei: r.tx_gas_price } : undefined;
}

const bullets = (lines: string[]) => (
  <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
    {lines.map((l) => (
      <li key={l}>{l}</li>
    ))}
  </ul>
);

export function PolarisDepositEventCard({
  row,
  isLast,
  eventNumber,
  holder,
  vaultHeld,
}: {
  row: PolarisDepositEventRow;
  isLast: boolean;
  /** The timeline's number: the pill links the event's page (P4). */
  eventNumber?: number;
  holder: string | null;
  vaultHeld: boolean;
}) {
  const deployment = usePolarisDeployment();
  const cfg = POLARIS_MARKET_CONFIG[row.market];
  const s = cfg.stable.symbol;
  const coord = (summary: string, words?: ReceiptNote) =>
    touchProv(deployment, summary, row.tx_hash, row.block_number, "pool", row.market, words);
  const change = big(row.top_up_or_withdrawal);
  const bcClaimed = big(row.bc_gain_claimed);
  const gainClaimed = big(row.stable_gain_claimed);
  // The pETH gain paid to the holder's wallet links the holder's pETH account
  // (ui-jobs 872); the stablecoin's moves are not pETH, and a deposit the
  // vault holds pays the vault.
  const pethPath = usePethAccountPath(vaultHeld ? null : walletOwner(holder, row.tx_from), row.tx_hash, false);

  const tokens: SpineTokenRow[] = [];
  if (change !== ZERO)
    tokens.push({
      symbol: s,
      address: deployment.contracts.markets[row.market].stable,
      direction: change > ZERO ? "right" : "left",
      popover: true,
      value: units(change > ZERO ? change : -change),
      verb: change > ZERO ? "deposited" : "withdrawn",
      side: "collateral",
    });
  if (bcClaimed > ZERO)
    tokens.push({
      symbol: PETH.symbol,
      address: deployment.contracts.tokens.peth,
      direction: "left",
      popover: true,
      value: units(bcClaimed),
      verb: "claimed",
      side: "paid-in",
      ...spineTiny(units(bcClaimed)),
      ...spineLink(pethPath, -units(bcClaimed)),
    });
  if (gainClaimed > ZERO)
    tokens.push({
      symbol: s,
      address: deployment.contracts.markets[row.market].stable,
      direction: "left",
      popover: true,
      value: units(gainClaimed),
      verb: "claimed",
    });
  if (tokens.length === 0) tokens.push({ symbol: s, address: deployment.contracts.markets[row.market].stable });
  const spine: SpineColumnProps = { tokens, isLast };

  const cells: EventCellSpec[] =
    row.event_type === "transfer"
      ? [
          txCell({
            txHash: row.tx_hash,
            block: row.block_number,
            info: coord(
              "Block — the block the deposit NFT's Transfer was logged in.",
              POLARIS_DEPOSIT_EVENT_NOTES.block,
            ),
            chainId: POLARIS_CHAIN_ID,
          }),
        ]
      : [
          amountCell(
            "deposit-after",
            "Deposit after",
            big(row.new_deposit),
            s,
            deployment.contracts.markets[row.market].stable,
            coord(
              "Deposit after — the DepositUpdated's newDeposit, logged after this operation.",
              POLARIS_DEPOSIT_EVENT_NOTES.after,
            ),
          ),
          ...(big(row.deposit_loss) > ZERO
            ? [
                amountCell(
                  "burned",
                  "Burned since previous event",
                  big(row.deposit_loss),
                  s,
                  deployment.contracts.markets[row.market].stable,
                  coord(
                    "Burned since previous event — the DepositOperation's depositLossSinceLastOperation.",
                    POLARIS_DEPOSIT_EVENT_NOTES.used,
                  ),
                ),
              ]
            : []),
          ...(big(row.stable_gain_since) > ZERO
            ? [
                {
                  ...amountCell(
                    "stable-gain",
                    `${s} gain paid`,
                    big(row.stable_gain_since),
                    s,
                    deployment.contracts.markets[row.market].stable,
                    coord(
                      `${s} gain paid — the DepositOperation's stableTokenGainSinceLastOperation.`,
                      POLARIS_DEPOSIT_EVENT_NOTES.yield,
                    ),
                  ),
                  sub: [{ content: `${formatCompact(units(gainClaimed))} claimed` }],
                },
              ]
            : []),
          ...(big(row.bc_gain_since) > ZERO
            ? [
                {
                  ...amountCell(
                    "peth-gain",
                    "pETH paid",
                    big(row.bc_gain_since),
                    PETH.symbol,
                    deployment.contracts.tokens.peth,
                    coord(
                      "pETH paid — the DepositOperation's bcTokenGainSinceLastOperation.",
                      POLARIS_DEPOSIT_EVENT_NOTES.pethPaid,
                    ),
                  ),
                  sub: [{ content: `${formatCompact(units(bcClaimed))} claimed` }],
                },
              ]
            : []),
          txCell({
            txHash: row.tx_hash,
            block: row.block_number,
            info: coord("Block — the block this DepositOperation was logged in.", POLARIS_DEPOSIT_EVENT_NOTES.block),
            chainId: POLARIS_CHAIN_ID,
          }),
        ];

  const label = spEventLabel(row);
  const slots: EventCardSlots = {
    event: {
      id: row.event_key,
      family: "polaris",
      txHash: row.tx_hash,
      blockNumber: Number(row.block_number),
      timestamp: Number(row.block_timestamp),
      number: eventNumber,
    },
    spine,
    head: {
      sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
      label,
      deltas: [],
    },
    caption: label,
    cells,
    sheet: polarisDepositSheet(deployment, row),
    ledgers: { off: "A deposit's balance is the Deposit side's total.", standard: "S129" },
    price: { gas: row.event_type === "transfer" ? undefined : holderGas(row, holder), prices: [] },
    explainer: { body: bullets(spEventSentences(row, s, holder, vaultHeld ? cfg.vault.symbol : null)) },
    learnMore: { off: "No learn-more modal is written for Polaris's deposit and loan events yet.", standard: "S132" },
  };
  return <EventCard slots={slots} avatar={null} />;
}

export function PolarisLoanEventCard({
  row,
  previous,
  isLast,
  eventNumber,
  holder,
}: {
  row: PolarisLoanEventRow;
  previous: PolarisLoanEventRow | null;
  isLast: boolean;
  /** The timeline's number: the pill links the event's page (P4). */
  eventNumber?: number;
  holder: string | null;
}) {
  const deployment = usePolarisDeployment();
  const coord = (summary: string, words?: ReceiptNote) =>
    touchProv(deployment, summary, row.tx_hash, row.block_number, "loans", undefined, words);
  const c = big(row.coll_change);
  const d = big(row.debt_change);
  // The fpETH collateral's move with the borrower's wallet links the
  // borrower's pETH account (ui-jobs 872).
  const pethPath = usePethAccountPath(walletOwner(row.borrower, row.tx_from), row.tx_hash, c > ZERO);
  const tokens: SpineTokenRow[] = [];
  if (c !== ZERO)
    tokens.push({
      symbol: FPETH.symbol,
      address: deployment.contracts.tokens.fpeth,
      direction: c > ZERO ? "right" : "left",
      popover: true,
      value: units(c > ZERO ? c : -c),
      verb: c > ZERO ? "deposited" : "returned",
      side: "collateral",
      ...spineTiny(units(c)),
      ...spineLink(pethPath, units(c)),
    });
  if (d !== ZERO)
    tokens.push({
      symbol: POLARIS_WETH.symbol,
      address: deployment.contracts.tokens.weth,
      direction: d > ZERO ? "left" : "right",
      popover: true,
      value: units(d > ZERO ? d : -d),
      verb: d > ZERO ? "borrowed" : "repaid",
      side: "debt",
    });
  if (tokens.length === 0) tokens.push({ symbol: FPETH.symbol, address: deployment.contracts.tokens.fpeth });

  const fee = feeAtTouch(row, previous);
  const dps = row.debt_per_share;
  const cells: EventCellSpec[] =
    row.event_type === "transfer"
      ? [
          txCell({
            txHash: row.tx_hash,
            block: row.block_number,
            info: coord("Block — the block the loan NFT's Transfer was logged in.", POLARIS_LOAN_EVENT_NOTES.block),
            chainId: POLARIS_CHAIN_ID,
          }),
        ]
      : [
          amountCell(
            "coll-after",
            "Collateral after",
            big(row.coll_after),
            FPETH.symbol,
            deployment.contracts.tokens.fpeth,
            coord(
              "Collateral after — the collateral before this event plus its signed fpETH change.",
              POLARIS_LOAN_EVENT_NOTES.heldAfter,
            ),
            c !== ZERO,
          ),
          amountCell(
            "debt-after",
            "Debt after",
            big(row.debt_after),
            POLARIS_WETH.symbol,
            deployment.contracts.tokens.weth,
            coord(
              "Debt after — the loan's shares after this event at the debt per share in force, rounded up.",
              POLARIS_LOAN_EVENT_NOTES.owedAfter,
            ),
          ),
          ...(fee != null && fee > ZERO
            ? [
                amountCell(
                  "fee",
                  "Fees since previous event",
                  fee,
                  POLARIS_WETH.symbol,
                  deployment.contracts.tokens.weth,
                  coord(
                    "Fees since previous event — the shares before this event at its index, less the debt after the previous event.",
                    POLARIS_LOAN_EVENT_NOTES.fees,
                  ),
                ),
              ]
            : []),
          ...(dps
            ? [
                {
                  kind: "stat" as const,
                  key: "index",
                  label: "Debt per share",
                  changed: false,
                  value: {
                    after: {
                      text: (Number(big(dps)) / 1e27).toFixed(9),
                      info: loanIndexProv(deployment, row.debt_per_share_tx_hash, row.debt_per_share_block),
                      value: dps,
                    },
                  },
                  sub: row.floor_price
                    ? [{ content: `Floor ${units(big(row.floor_price)).toFixed(4)} WETH per fpETH` }]
                    : undefined,
                },
              ]
            : []),
          txCell({
            txHash: row.tx_hash,
            block: row.block_number,
            info: coord("Block — the block this event was logged in.", POLARIS_LOAN_EVENT_NOTES.block),
            chainId: POLARIS_CHAIN_ID,
          }),
        ];

  const label = loanEventLabel(row);
  const slots: EventCardSlots = {
    event: {
      id: row.event_key,
      family: "polaris",
      txHash: row.tx_hash,
      blockNumber: Number(row.block_number),
      timestamp: Number(row.block_timestamp),
      number: eventNumber,
    },
    spine: { tokens, isLast },
    head: {
      sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
      label,
      deltas: [],
    },
    caption: label,
    cells,
    sheet: polarisLoanSheet(deployment, row, previous),
    ledgers: { off: "A loan's balances are the Collateral and Debt totals.", standard: "S129" },
    price: { gas: row.event_type === "transfer" ? undefined : holderGas(row, holder), prices: [] },
    explainer: { body: bullets(loanEventSentences(row, previous, holder)) },
    learnMore: { off: "No learn-more modal is written for Polaris's deposit and loan events yet.", standard: "S132" },
  };
  return <EventCard slots={slots} avatar={null} />;
}
