"use client";

// One CoW trade on the shared event-card shell (components/shared/event-card.tsx):
// T1 the trade in words, the spine's token rows (sold into the settlement,
// bought for the order; the Trade log names no receiver) with the amounts on their flanks; every token
// icon on the card opens the asset's panel (AssetPopover); T2 Sold, Bought, the
// executed price, the fee where the log carries one, the Aave position a served swap belongs to, the
// settlement transaction and its block; once the card opens and its settlement is read,
// the surplus and fee lines (T2.3) and, on a settlement with other trades, the
// settlement panel (T2.2; both cow-settlement-panel.tsx); T3 the trade in words, and where the
// trade served an Aave position swap, a sentence whose phrase opens that swap's event. No USD: phase 1 reads no
// oracle at a trade's block, so the slot stays empty (rails-ops chain-truth
// charter §3).

import { LinkedValue } from "@/components/shared/linked-value";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCellSpec } from "@/components/shared/event-cells";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import type { SpineColumnProps } from "@/components/shared/spine-column";
import { txCell } from "@/components/shared/event-tx-cell";
import { AssetPopover } from "@/components/shared/asset-popover";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { UnknownTokenSvg } from "@/components/shared/unknown-token-svg";
import type { CowTrade } from "@/lib/cow/types";
import {
  COW_CHAIN_ID,
  amountNumber,
  amountText,
  executedPrice,
  executedPriceProv,
  exactAmount,
  settlementBlockProv,
  cowPhoneCaption,
  settlementTag,
  settlementWords,
  shortAddress,
  tokenText,
  tradeAmountProv,
  type CowTokenLabel,
} from "@/lib/cow/trade";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import {
  COW_AAVE_SWAP_WORDS,
  COW_ADAPTER_WORDS,
  COW_ETHFLOW_WORDS,
  COW_TERMS,
  cowTradeCaption,
  cowFeeSentence,
  cowTradeHeadWords,
} from "@/lib/cow/terms";
import { cowSwapEventHref } from "@/lib/cow/aave-totals";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { executedPriceNone } from "@/lib/cow/price";
import { useCowSettlementOpened } from "@/components/protocol/cow/cow-settlement-panel";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { COW_TRADE_CONTENT } from "@/lib/cow/learn-more";

/** A token's icon that opens its panel (AssetPopover): the contract, and the
 *  asset page's row and link where Rails has a page for it. */
function TokenIconPopover({ token }: { token: CowTokenLabel }) {
  return (
    <AssetPopover symbol={tokenText(token)} address={token.address}>
      {token.symbol ? (
        <TokenChipIcon symbol={token.symbol} address={token.address} size={16} filterable={false} untitled />
      ) : (
        <UnknownTokenSvg size={16} untitled />
      )}
    </AssetPopover>
  );
}

export function CowTradeCard({
  trade,
  sell,
  buy,
  isLast,
  eventNumber,
}: {
  trade: CowTrade;
  sell: CowTokenLabel;
  buy: CowTokenLabel;
  isLast: boolean;
  eventNumber?: number;
}) {
  const sold = amountNumber(trade.sellAmount, sell.decimals);
  const bought = amountNumber(trade.buyAmount, buy.decimals);
  // The amounts as decimal strings: the head states their every digit, and Sold and Bought key on the head's
  // figure (chainTruthDeltaValue), so each amount is one receipt.
  const soldExact = exactAmount(trade.sellAmount, sell.decimals);
  const boughtExact = exactAmount(trade.buyAmount, buy.decimals);
  const sellProv = tradeAmountProv(trade, "sell", sell);
  const buyProv = tradeAmountProv(trade, "buy", buy);
  const price = executedPrice(trade, sell, buy);
  const fee = trade.feeAmount !== "0" ? trade.feeAmount : null;
  const aave = trade.aave ?? null;

  const spine: SpineColumnProps = {
    tokens: [
      {
        symbol: sell.symbol ?? "",
        address: sell.address,
        direction: "right",
        popover: true,
        value: sold ?? undefined,
        verb: "sold",
      },
      {
        symbol: buy.symbol ?? "",
        address: buy.address,
        direction: "left",
        popover: true,
        value: bought ?? undefined,
        verb: "bought",
      },
    ],
    isLast,
  };

  const cells: EventCellSpec[] = [
    {
      kind: "stat",
      key: "sold",
      label: "Sold",
      changed: true,
      figure: "cow-sold",
      value: {
        after: {
          text: `${amountText(trade.sellAmount, sell)} ${tokenText(sell)}`,
          info: sellProv,
          value: sold != null && soldExact != null ? chainTruthDeltaValue(sold, true, soldExact) : trade.sellAmount,
          symbol: sell.symbol ?? "",
        },
        chip: <TokenIconPopover token={sell} />,
      },
    },
    {
      kind: "stat",
      key: "bought",
      label: "Bought",
      changed: true,
      figure: "cow-bought",
      value: {
        after: {
          text: `${amountText(trade.buyAmount, buy)} ${tokenText(buy)}`,
          info: buyProv,
          value:
            bought != null && boughtExact != null ? chainTruthDeltaValue(bought, true, boughtExact) : trade.buyAmount,
          symbol: buy.symbol ?? "",
        },
        chip: <TokenIconPopover token={buy} />,
      },
    },
    {
      kind: "stat",
      key: "price",
      label: "Executed price",
      changed: false,
      inputs: fee ? ["sold", "fee", "bought"] : ["sold", "bought"],
      figure: "cow-price",
      value: price
        ? { after: { text: price.text, info: executedPriceProv(trade, sell, buy, price), value: price.value } }
        : { none: executedPriceNone(trade, sell.decimals, buy.decimals) ?? "Decimals not read" },
    },
    ...(fee
      ? [
          {
            kind: "stat" as const,
            key: "fee",
            label: "Fee",
            changed: true,
            figure: "cow-fee",
            value: {
              after: {
                text: `${amountText(fee, sell)} ${tokenText(sell)}`,
                info: tradeAmountProv(trade, "fee", sell),
                value: exactAmount(fee, sell.decimals) ?? fee,
              },
            },
          },
        ]
      : []),
    // The Aave position swap the trade served (ui-jobs 1020): the position's wallet and market, as the swap
    // card's Position cell (cow-aave-swap-card.tsx), linked to the swap's event as the Explanation's phrase is.
    ...(aave
      ? [
          {
            kind: "stat" as const,
            key: "position",
            label: "Position",
            changed: false,
            data: { "data-cow-trade-position": aave.family },
            value: {
              lines: [
                <LinkedValue
                  key="w"
                  href={cowSwapEventHref(aave.family, aave)}
                  tip={`${COW_AAVE_SWAP_WORDS.title} →`}
                  label={shortAddress(aave.wallet)}
                  className={`font-mono text-xs ${INLINE_LINK}`}
                >
                  {shortAddress(aave.wallet)}
                </LinkedValue>,
                <span key="m" className="text-xs capitalize text-rb-500">
                  {aave.market}
                </span>,
              ],
            },
          },
        ]
      : []),
    txCell({
      key: "settlement",
      label: "Settlement",
      txHash: trade.txHash,
      block: trade.blockNumber,
      info: settlementBlockProv(trade),
      chainId: COW_CHAIN_ID,
      sub: [{ content: settlementWords(trade) }],
    }),
  ];

  const soldWords = `${amountText(trade.sellAmount, sell)} ${tokenText(sell)}`;
  const boughtWords = `${amountText(trade.buyAmount, buy)} ${tokenText(buy)}`;
  const others = (trade.settlementTrades ?? 1) - 1;
  const adapter = trade.placedBy === "aave-v3-adapter";
  const ethflow = trade.placedBy === "ethflow";
  const receiver = ethflow && trade.receiver && trade.receiver !== trade.owner ? trade.receiver : null;

  const slots: EventCardSlots = {
    event: {
      id: trade.id,
      family: "cow",
      txHash: trade.txHash,
      blockNumber: trade.blockNumber,
      timestamp: trade.timestamp,
      number: eventNumber,
    },
    spine,
    // The head is words (rails-ops decision 0045); the amounts stand on the
    // spine's flanks beside their tokens.
    // Below `sm`, where the spine draws no flanks, the head carries the two
    // amounts under the spine's words, unsigned: the order's proceeds can go
    // to a receiver other than this wallet.
    head: {
      sameBlock: {
        off: "No same-block place is stated for this family's events yet.",
        standard: "S104",
      },
      label: cowTradeHeadWords(trade.placedBy, tokenText(sell), tokenText(buy), trade.orderKind),
      // A settlement that carried other trades says so on the closed card, from the row's count.
      ...(settlementTag(trade) ? { tag: { text: settlementTag(trade)!, hook: "cow-settlement" } } : {}),
      deltas:
        sold != null && bought != null
          ? [
              {
                label: "Sold",
                value: sold,
                raw: soldExact ?? undefined,
                symbol: sell.symbol ?? "",
                address: sell.address,
                prov: sellProv,
              },
              {
                label: "Bought",
                value: bought,
                raw: boughtExact ?? undefined,
                symbol: buy.symbol ?? "",
                address: buy.address,
                prov: buyProv,
              },
            ]
          : [],
    },
    caption: cowPhoneCaption(trade),
    cells,
    ledgers: { off: `A trade holds no balance in ${COW_TERMS.name}.`, standard: "S129" },
    explainer: {
      body: (
        <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
          <li>
            {adapter ? (
              <>
                <AaveMark family="aave-v3" />
                {COW_ADAPTER_WORDS.placed} {COW_ADAPTER_WORDS.lead}
              </>
            ) : ethflow ? (
              <>
                {COW_ETHFLOW_WORDS.placed} {COW_ETHFLOW_WORDS.lead}
              </>
            ) : (
              "This wallet\u2019s order"
            )}{" "}
            sold {soldWords} and bought {boughtWords} through {COW_TERMS.settlement.replace(/'/g, "’")}.
            {aave && (
              <>
                {" "}
                {COW_AAVE_SWAP_WORDS.lead}
                <LinkedValue
                  href={cowSwapEventHref(aave.family, aave)}
                  tip={`${COW_AAVE_SWAP_WORDS.title} →`}
                  label={COW_AAVE_SWAP_WORDS.phrase(aave.kind, aave.family)}
                  className={INLINE_LINK}
                  dataAttrs={{ "data-cow-aave-swap": "true" }}
                >
                  {COW_AAVE_SWAP_WORDS.phrase(aave.kind, aave.family)}
                </LinkedValue>
                <AaveMark family={aave.family} after />.
              </>
            )}
          </li>
          {receiver && (
            <li>
              {COW_ETHFLOW_WORDS.receiver}{" "}
              <span className="font-mono text-xs" title={receiver} data-cow-receiver="">
                {shortAddress(receiver)}
              </span>
              .
            </li>
          )}
          {price && (
            <li>
              One {tokenText(price.base)} cost {price.text.split(" = ")[1]} in this trade
              {fee ? ", on the sold amount less the fee" : ""}.
            </li>
          )}
          {fee && <li>{cowFeeSentence(`${amountText(fee, sell)} ${tokenText(sell)}`)}</li>}
          <li>Fees are part of the trade&rsquo;s execution, so Sold and Bought are amounts after fees.</li>
          <li>
            A solver sent the settlement transaction
            {others > 0
              ? `; this trade is ${settlementWords(trade).charAt(0).toLowerCase()}${settlementWords(trade).slice(1)}`
              : ""}
            .
          </li>
        </ul>
      ),
    },
    learnMore: <LearnMore inline content={COW_TRADE_CONTENT} />,
    // The surplus and fee lines (ui-jobs 712) and the settlement panel (ui-jobs 711): read when the card opens.
    useOpened: () => useCowSettlementOpened(trade, sell, buy),
  };
  return <EventCard slots={slots} avatar={null} />;
}

/** The Aave family's mark beside its name in the explanation (ui-jobs 988): beside the name, never in its place. */
function AaveMark({ family, after = false }: { family: "aave-v3" | "aave-v4"; after?: boolean }) {
  return (
    <span
      className={`inline-flex align-[-2px] ${after ? "ml-1" : "mr-1"}`}
      data-cow-aave-mark={family}
      aria-hidden="true"
    >
      <ProtocolIcon id={family} className="h-3.5 w-3.5 text-foreground" />
    </span>
  );
}
