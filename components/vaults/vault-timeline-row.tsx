"use client";

// One row in a holder's vault timeline — the shape both chains draw.
// ----------------------------------------------------------------------------
// A row is one log the vault emitted about this address. What it says is the
// same on Ethereum and on Base because the event is the same event: the action,
// the amounts with their glyphs, the date in en-GB UTC, and behind the chevron
// the three figures a `Transfer` supports — the replayed balance after it, the
// share price at its own block, and the shares it moved.
//
// Each chain keeps its OWN receipt builders: what a share price MEANS differs
// by family, and a receipt that spoke about both chains at once would be true
// about neither. So the row takes a `VaultTimelineProvKit` and the copy inside
// each receipt stays where the mechanic it describes lives. Everything else —
// the card, the spine, the grid, the day-leading date rule — is one
// implementation, because a second one would be a second grammar for one thing.
//
// WHAT A ROW REFUSES TO DRAW, on either chain:
//  1. NO LINE, NO CURVE, NO SERIES. Each row's share price is a read at a block
//     the HOLDER chose by transacting. Two of them are two receipted reads;
//     joining them would be a curve through blocks nobody chose, which is the
//     sampled series decision `0017` §6 refuses. There is no chart here and no
//     field in the row shape to draw one from.
//  2. NO USD, NO APY, NO RATE OF RETURN, NO INTEREST EARNED. Every figure is a
//     quantity of one named token.
//  3. NO NAMES. A counterparty is an address and a link to the explorer.
//  4. NO OPINIONATED COLOUR. A deposit and a withdrawal are the same KIND of
//     fact, so neither is tinted; the sign and the label carry the direction.
//
// A ZERO IS A READING. A self-transfer moves nothing and still draws a row; a
// share price the archive call did not answer is stated as unread, never as a
// dash and never as the head price.
//
// THE BALANCE IS A TRANSITION, NOT AN AFTER-STATE. Every other Rails row states
// where a figure came FROM as well as where it went, and this row can: the
// replayed balance after the log minus the log's own signed value IS the balance
// before it, exactly, with no second read and nothing modelled. So the detail
// draws `before → after`, and a row that moved nothing — a self-transfer, a
// cooldown — draws the same figure both sides, which is the reading.
//
// The BEFORE side carries its own receipt, supplied by the chain through the
// prov kit's optional `balanceBefore`. It is optional because it is a
// SUBTRACTION and what that subtraction means is the family's own: a chain
// whose kit does not carry one draws the after-state alone, exactly as this row
// did before, rather than borrowing another family's words for it.

import { HOLDER_EVENT_NOTES } from "@/lib/vaults/receipt-notes";
import type { ReactNode } from "react";

import { PartyChip, type ChainTruthRowSpec } from "@/components/shared/chain-truth-event";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCellSpec } from "@/components/shared/event-cells";
import { EventLedgerContext, ROW_CELLS } from "@/components/shared/event-ledger-context";
import { LearnMore, type LearnMoreContent } from "@/components/shared/learn-more-modal";
import { Prov, type Provenance } from "@/components/shared/provenance";
import type { SpineTokenRow } from "@/components/shared/spine-column";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { assetText, shareText, shortAddress } from "@/components/protocol/morpho-base/vault-exposure-parts";
import { sharePriceText } from "@/lib/shared/vault-amount-text";
import type { ChainId } from "@/lib/shared/chains";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import { TINY_AMOUNT_FLOOR_TEXT } from "@/lib/utils/format";
import { formatDate } from "@/lib/date";
import { LinkedValue } from "@/components/shared/linked-value";
import type { VaultHolderEvent, VaultTimelineCoords } from "@/lib/shared/vault-holder-timeline";
import { VAULT_HEAD_WORDS, vaultT1Kind } from "@/lib/vaults/head-words";
import { NotLoaded } from "@/components/shared/not-loaded";
import type { SheetRow } from "@/components/shared/event-sheet";
import { vaultSheet } from "@/components/vaults/vault-sheet";
import type { NearSharePrice } from "@/lib/vaults/vault-flows";
import { withScaleNote } from "@/lib/vaults/asset-scale-words";

/** A raw integer and the number a formatter wants, from one string. Scaled here
 *  at the render edge and nowhere earlier — the row data is wei-exact. */
export const rawAmount = (s: string, decimals: number) => ({ raw: s, value: Number(s) / Math.pow(10, decimals) });

/** The four receipts every row carries, whichever chain drew it. Each chain
 *  supplies its own: the calls are the same calls, but what they MEAN is the
 *  family's own mechanic and belongs beside it. */
export interface VaultTimelineProvKit {
  shares: (coords: VaultTimelineCoords, kind: VaultHolderEvent["kind"]) => Provenance;
  balanceAfter: (coords: VaultTimelineCoords) => Provenance;
  /** The balance BEFORE this log — `balanceAfter` less the log's own signed
   *  value. Supply it and the row states the transition; omit it and the row
   *  states the after-state alone. See the file header on why it is optional. */
  balanceBefore?: (coords: VaultTimelineCoords, event: VaultHolderEvent) => Provenance;
  assets: (coords: VaultTimelineCoords, kind: "deposit" | "withdrawal") => Provenance;
  sharePrice: (coords: VaultTimelineCoords, shareDecimals: number) => Provenance;
}

export interface VaultTimelineRowProps {
  event: VaultHolderEvent;
  /** The PAGE's coordinates. The row narrows them to its own block and
   *  transaction before any receipt is built. */
  coords: VaultTimelineCoords;
  chainId: ChainId;
  shareUnit: string;
  assetSymbol: string;
  vaultAddress: string;
  isLast: boolean;
  /** This row's 1-based place in the position's WHOLE history, chronological
   *  and stable across a sort flip — the badge the display menu's "Event
   *  numbers" reveals. Omitted, no badge is drawn. */
  eventNumber?: number;
  prov: VaultTimelineProvKit;
  /** A family's own full-width instrument under the header, inside the header
   *  panel — the `EventCard` slot whose grid lines up with the detail grid.
   *  Ethereum's families have none; MetaMorpho draws its allocation band here. */
  band?: ReactNode;
  /** Where a family's figure joins the row's cells. */
  extraCells?: (rowCoords: VaultTimelineCoords) => EventCellSpec[];
  /** The same figure as a row of the sheet's breakdown. */
  extraRows?: (rowCoords: VaultTimelineCoords) => SheetRow[];
  /** The row before this one in time, where the list holds it: the sheet's
   *  carry rows read its share price. */
  earlier?: VaultHolderEvent | null;
  /** Where the row's share price was not read and the chart values its shares:
   *  the price it takes, or null where it leaves the row out. */
  near?: NearSharePrice | null;
  /** Where a family's own sentence joins the row's detail panel, under the
   *  standard paragraphs. */
  detailNotes?: (rowCoords: VaultTimelineCoords) => ReactNode;
  /** The spine glyph where the row moves no shares and there is no flow to
   *  draw. Left undefined, the spine draws the token rows. */
  icon?: "extend" | "no-change";
  /** Namespaces the open/closed memory of a card so two chains' rows cannot
   *  collide on one reader's machine. */
  persistPrefix: string;
  /** The family's "?" (`vaultEventContent`). */
  learnMore: LearnMoreContent;
  /** Why no amount in the asset is printed (its decimals disagree, ui-jobs
   *  664): the asset leg leaves the spine, the share price and every amount
   *  in the asset read "—", and each receipt keeps its read with the reason. */
  withheld?: string;
}

export function VaultTimelineRow({
  event,
  coords,
  chainId,
  shareUnit,
  assetSymbol,
  vaultAddress,
  isLast,
  eventNumber,
  prov,
  band,
  extraCells,
  extraRows,
  earlier,
  near,
  detailNotes,
  icon,
  persistPrefix,
  learnMore,
  withheld,
}: VaultTimelineRowProps) {
  // Each row's receipts name THAT row's block and transaction, not the page's.
  const rowCoords: VaultTimelineCoords = { ...coords, blockNumber: event.blockNumber, txHash: event.txHash };
  const sd = event.shareDecimals;
  const ad = event.assetDecimals;
  const deltaValue = Number(event.sharesDelta) / Math.pow(10, sd);
  const isDeposit = event.kind === "deposit";
  const isWithdrawal = event.kind === "withdrawal";
  // A share transfer to or from another address is a custody move: the share
  // row wears the paper-plane badge, its amount on the flank the holder's
  // balance moved by, and the head's clause names the counterparty (decision
  // 0045). A self-transfer moved nothing and keeps its "no change" glyph.
  const isTransfer = event.kind === "transfer-in" || event.kind === "transfer-out";
  const movesShares = event.kind !== "cooldown";

  const tokens: SpineTokenRow[] = [];

  // The asset leg leads, where the contract emitted one: it is what the holder
  // actually put in or took out, in the token they think in.
  if (event.assets && (isDeposit || isWithdrawal) && !withheld) {
    const value = Number(event.assets) / Math.pow(10, ad);
    tokens.push({ symbol: assetSymbol, direction: isDeposit ? "right" : "left", value, side: "collateral" });
  }

  if (movesShares)
    tokens.push({
      symbol: shareUnit,
      address: vaultAddress,
      direction: deltaValue < 0 ? "right" : "left",
      value: Math.abs(deltaValue),
      side: "collateral",
      ...(isTransfer
        ? {
            badge: "send" as const,
            verb: event.kind === "transfer-out" ? VAULT_HEAD_WORDS.legSent : VAULT_HEAD_WORDS.legReceived,
          }
        : {}),
    });

  // The counterparty of a transfer, as the address alone (rule 3 above: no
  // names here). Its receipt is the log's own — the same Transfer the shares
  // figure is read from. The chip prefixes are literals, which check:parties
  // maps to their roles.
  const party =
    isTransfer && event.counterparty
      ? {
          prefix: event.kind === "transfer-out" ? "to" : "from",
          address: event.counterparty,
          prov: prov.shares(rowCoords, event.kind),
        }
      : undefined;

  const kind = vaultT1Kind(event.kind);
  const spec: ChainTruthRowSpec = {
    sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
    label: kind,
    deltas: [],
    clauses: party ? [<PartyChip key="party" party={party} />] : undefined,
  };
  const lines = explainerLines(event, shareUnit, assetSymbol);
  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: `${persistPrefix}:${vaultAddress}`,
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    spine: { tokens: tokens.length ? tokens : undefined, icon, isLast },
    head: spec,
    caption: party
      ? `${kind} ${VAULT_HEAD_WORDS.sep} ${party.prefix} ${party.address.slice(0, 6)}…${party.address.slice(-4)}`
      : kind,
    cells: rowCells(event, rowCoords, shareUnit, assetSymbol, prov, extraCells, withheld),
    sheet: vaultSheet({
      event,
      earlier,
      coords: rowCoords,
      shareUnit,
      assetSymbol,
      vaultAddress,
      prov,
      extraRows: extraRows?.(rowCoords),
      withheld,
    }),
    ledgers: {
      off: "A vault row's cells draw no ledger: the row states one share token, with no Lifetime flows panel to tie it to.",
      standard: "S129",
    },
    notes: (
      <RowNotes
        event={event}
        coords={rowCoords}
        chainId={chainId}
        assetSymbol={assetSymbol}
        prov={prov}
        near={near}
        detailNotes={detailNotes}
        withheld={withheld}
      />
    ),
    explainer: { body: <ProseExplainer items={lines.slice(1)} />, first: lines[0] },
    learnMore: <LearnMore inline content={learnMore} />,
    band,
  };
  return (
    <EventLedgerContext.Provider value={ROW_CELLS}>
      <EventCard slots={slots} avatar={null} />
    </EventLedgerContext.Provider>
  );
}

/** The row's cells: the balance before → after, the share price at the row's
 *  block, the shares the row moved, and any the family adds. Each cell's tip
 *  says what kind of reading it is. */
function rowCells(
  event: VaultHolderEvent,
  coords: VaultTimelineCoords,
  shareUnit: string,
  assetSymbol: string,
  prov: VaultTimelineProvKit,
  extraCells?: (rowCoords: VaultTimelineCoords) => EventCellSpec[],
  withheld?: string,
): EventCellSpec[] {
  const sd = event.shareDecimals;
  const ad = event.assetDecimals;
  const moved = event.sharesDelta !== "0";
  // The before side: the replay position after this log less the
  // log's signed value. Integer arithmetic on two figures the row already
  // carries — no second read, and nothing inferred.
  const balanceBeforeRaw = (BigInt(event.balanceAfter) - BigInt(event.sharesDelta)).toString();
  const shares = (r: string) => shareText(rawAmount(r, sd), sd);
  return [
    {
      kind: "stat",
      key: "balance",
      label: `Balance · ${shareUnit}`,
      figure: "row-balance-after",
      tip: "Replayed from this address's transfers up to and including this log, with no call at this block. The figure before the arrow is the same replay one log earlier.",
      changed: moved,
      value: {
        // No delta: the arrow stays a plain glyph. The change this row made is
        // the "Shares moved" cell beside this one, with its receipt.
        before: prov.balanceBefore
          ? { text: shares(balanceBeforeRaw), info: prov.balanceBefore(coords, event) }
          : undefined,
        after: { text: shares(event.balanceAfter), info: prov.balanceAfter(coords) },
      },
    },
    {
      kind: "stat",
      key: "share-price",
      label: `Share price at this block · ${assetSymbol}`,
      figure: "row-share-price",
      tip: withheld
        ? withheld
        : event.sharePriceReverted
          ? `convertToAssets(10^${sd}) reverted at block ${event.blockNumber.toLocaleString("en-US")}, so the vault states no share price there. Asking again at that block returns the same revert.`
          : `convertToAssets(10^${sd}) at block ${event.blockNumber.toLocaleString("en-US")}, the block this address's transaction landed in.`,
      // A reading at the row's block: the row did not move it.
      changed: false,
      value: withheld
        ? { none: "—" }
        : event.sharePriceAtBlock
          ? {
              after: {
                text: sharePriceText(rawAmount(event.sharePriceAtBlock, ad), ad),
                info: prov.sharePrice(coords, sd),
              },
            }
          : event.sharePriceReverted
            ? { none: "Reverted" }
            : { after: { text: <NotLoaded className="text-sm font-semibold text-rb-500" /> } },
    },
    {
      kind: "stat",
      key: "shares-moved",
      label: `Shares moved · ${shareUnit}`,
      figure: "row-shares-delta",
      tip:
        event.kind === "cooldown"
          ? "This transaction carried no transfer of this address's shares: starting a cooldown moves none. The balance beside it is unchanged by it."
          : event.kind === "transfer-self"
            ? "Both ends of the transfer are this same address, so the balance did not move. The action still happened."
            : "The value word of this row's Transfer log, in the share token's units.",
      changed: moved,
      value:
        event.kind === "cooldown"
          ? { none: "none" }
          : { after: { text: shares(event.sharesDelta), info: prov.shares(coords, event.kind) } },
    },
    ...(extraCells?.(coords) ?? []),
  ];
}

/** Under the cells: the asset leg the vault stated, the transfer's other
 *  address, and the family's notes. The raw figures ride the wrapper's
 *  attributes, so a verifier reads the row wei-exact. */
function RowNotes({
  event,
  coords,
  chainId,
  assetSymbol,
  prov,
  near,
  detailNotes,
  withheld,
}: {
  event: VaultHolderEvent;
  coords: VaultTimelineCoords;
  chainId: ChainId;
  assetSymbol: string;
  prov: VaultTimelineProvKit;
  near?: NearSharePrice | null;
  detailNotes?: (rowCoords: VaultTimelineCoords) => ReactNode;
  withheld?: string;
}) {
  const ad = event.assetDecimals;
  const balanceBeforeRaw = (BigInt(event.balanceAfter) - BigInt(event.sharesDelta)).toString();
  return (
    <div
      className="px-5 pb-2 empty:hidden"
      data-row-kind={event.kind}
      data-row-block={event.blockNumber}
      data-row-balance-before={balanceBeforeRaw}
      data-row-balance-after={event.balanceAfter}
      data-row-shares-delta={event.sharesDelta}
      // RAW, so a verifier checks this row wei-exact rather than checking a
      // formatted figure — the rule every vault verifier holds to. The empty
      // string is the UNREAD marker and is distinct from "0": an archive call
      // that did not answer and a price of nothing are different facts, and the
      // cell says so in words too.
      data-row-share-price={event.sharePriceAtBlock ?? ""}
      // Set only where `convertToAssets` reverted at this block: the empty
      // price beside it is then the chain's answer at that block.
      data-row-share-price-reverted={event.sharePriceReverted ? "true" : undefined}
      data-row-assets={event.assets ?? ""}
    >
      {(event.kind === "deposit" || event.kind === "withdrawal") && (
        <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-rb-500" data-figure="row-asset-leg">
          {event.assets && withheld ? (
            <span data-asset-scale-withheld="">
              The vault stated{" "}
              <Prov
                info={withScaleNote(prov.assets(coords, event.kind === "deposit" ? "deposit" : "withdrawal"), withheld)}
              >
                the other leg
              </Prov>{" "}
              in the ERC-4626 <code>{event.kind === "deposit" ? "Deposit" : "Withdraw"}</code> event of this same
              transaction. {withheld}
            </span>
          ) : event.assets ? (
            <>
              The vault stated the other leg:{" "}
              <Prov info={prov.assets(coords, event.kind === "deposit" ? "deposit" : "withdrawal")}>
                {assetText(rawAmount(event.assets, ad), ad)} {assetSymbol}
              </Prov>{" "}
              in the ERC-4626 <code>{event.kind === "deposit" ? "Deposit" : "Withdraw"}</code> event of this same
              transaction. It is the contract&rsquo;s figure. This address&rsquo;s leg is what is stated here; the
              transaction may have moved other shares too.
            </>
          ) : (
            <>
              The vault emitted no ERC-4626 <code>{event.kind === "deposit" ? "Deposit" : "Withdraw"}</code> event for
              this address in this transaction, so no asset leg is stated. The shares above are the reading; a figure
              divided out of them would not be the contract&rsquo;s word for what moved.
            </>
          )}
        </p>
      )}

      {near !== undefined && !withheld && event.sharesDelta !== "0" && (
        <NearPriceLine event={event} assetSymbol={assetSymbol} near={near} />
      )}

      {event.counterparty && <VaultCounterpartyLine address={event.counterparty} chainId={chainId} />}

      {detailNotes?.(coords)}
    </div>
  );
}

/** A share transfer's other end, an address on the chain's explorer: a
 *  LinkedValue (anatomy L14) whose tooltip reads "Address 0x12…34", then
 *  "View on Etherscan ↗". */
export function VaultCounterpartyLine({ address, chainId }: { address: string; chainId: ChainId }) {
  const short = shortAddress(address);
  return (
    <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-rb-500" data-figure="row-counterparty">
      The other end of the transfer was{" "}
      <LinkedValue
        explorer={{ chainId, kind: "address", value: address }}
        context={`Address ${short}`}
        label={short}
        className="link-muted font-mono"
      >
        {short}
      </LinkedValue>
      . An address, and nothing more: this page does not say who it is.
    </p>
  );
}

/** The house explanation, and it is chain-neutral on purpose: what a mint IS
 *  on a share token does not change with the chain it happened on. Two
 *  bullets: what the row is, then the rule its share price keeps. */
function explainerLines(event: VaultHolderEvent, shareUnit: string, assetSymbol: string): string[] {
  const line = (() => {
    switch (event.kind) {
      case "deposit":
        return `The vault minted ${shareUnit} to this address. A mint is what a deposit looks like on the share token: the shares did not come from another holder, they came into existence, and the ${assetSymbol} leg went the other way in the same transaction.`;
      case "withdrawal":
        return `The vault burned this address's ${shareUnit}. A burn is what a withdrawal looks like on the share token: the shares left existence rather than passing to anyone, and the ${assetSymbol} leg came back in the same transaction.`;
      case "transfer-in":
        return `Another address sent this one ${shareUnit}. Nothing was deposited: the shares already existed and changed hands, so the vault's total supply did not move and no asset leg was emitted.`;
      case "transfer-out":
        return `This address sent ${shareUnit} to another. Nothing was withdrawn: the shares changed hands rather than being redeemed, so the vault's total supply did not move and no asset leg was emitted.`;
      case "transfer-self":
        return `A transfer whose two ends are the same address. The balance is the same after it as before, and the row is here because the action is on the chain: a zero is a reading.`;
      case "cooldown":
        return `This address started a cooldown on the stake token, in a transaction that moved no shares. A stake token keeps one cooldown record per address at a time: starting a new one replaces the old, and an outgoing transfer decays it.`;
    }
  })();
  return [
    line,
    `The share price on this row was read at block ${event.blockNumber.toLocaleString("en-US")}, the block this transaction landed in. It says nothing about the blocks before or after it.`,
  ];
}

/** What the chart counts a row's shares as, where the share price at its block
 *  was not read: at the nearest one read within 7 days, or nothing. */
export function NearPriceLine({
  event,
  assetSymbol,
  near,
}: {
  event: VaultHolderEvent;
  assetSymbol: string;
  near: NearSharePrice | null;
}) {
  const moved = event.sharesDelta.replace("-", "");
  const shares = shareText(rawAmount(moved, event.shareDecimals), event.shareDecimals);
  const className = "mt-1 max-w-3xl text-[12px] leading-relaxed text-rb-500";
  if (near == null)
    return (
      <p className={className} data-figure="row-near-price">
        In {assetSymbol}: —. No share price was read within {NEAR_DAYS} days of this event, so the chart leaves its{" "}
        {shares} shares out.
      </p>
    );
  const day = formatDate(near.day * 86_400);
  const value = (Number(moved) / 10 ** event.shareDecimals) * near.price;
  // In the asset's whole units; under one of them there is no exact figure to print.
  const units = BigInt(Math.round(value * 10 ** event.assetDecimals)).toString();
  const text = units === "0" ? TINY_AMOUNT_FLOOR_TEXT : assetText({ raw: units, value }, event.assetDecimals);
  const info: Provenance = {
    kind: "chain-derived",
    words: HOLDER_EVENT_NOTES.nearPrice,
    pclass: "state",
    source: { block: near.block },
    summary: `The shares this event moved, in ${assetSymbol}, at the share price read on ${day}, block ${near.block.toLocaleString("en-US")}. The price at the event's block was not read, and this is the nearest one read within ${NEAR_DAYS} days.`,
    via: "the Transfer log's shares × the vault's convertToAssets of one share, read near the event",
    formula: "shares moved ÷ 10^share decimals × share price",
    inputs: [
      { label: "Shares moved", value: moved, kind: "chain", pclass: "emitted" },
      { label: `Share price on ${day}`, value: String(near.price), kind: "chain", pclass: "state" },
      { label: "Share decimals", value: String(event.shareDecimals), kind: "chain", pclass: "state" },
    ],
  };
  return (
    <p className={className} data-figure="row-near-price">
      The chart counts these shares as{" "}
      <Prov info={info}>
        {text} {assetSymbol}
      </Prov>
      , at the share price read on {day}.
    </p>
  );
}
