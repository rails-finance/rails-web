"use client";

// A CoW swap's lines under the grid (lib/cow/surplus.ts): the surplus against
// the order's limit, both in tokens, and the fees in the trade's price, in
// tokens and in bp. On an Aave V4 buy order the refund sentence of the
// explanation states the surplus with its receipt, so the fee line stands
// alone (`feeOnly`). Each figure carries its receipt
// (lib/cow/surplus-provenance.ts). Drawn as the Aave V3 card draws the
// amounts behind a swap (`data-event-row-lines`). In these sentences each
// amount is followed by its icon and its symbol in words; item 248's
// icon-only rule covers figure cells. The fee's unit is written out, "basis
// points", its title explaining it.

import { Prov } from "@/components/shared/provenance";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { ExactTip } from "@/components/shared/amount-text";
import { fmtPositionAmount } from "@/components/shared/position-row";
import { BP_TITLE, COW_FEE_WORDS, cowSurplusWords, feeBpWords, shiftRaw, type CowSwapView } from "@/lib/cow/surplus";
import {
  cowFeeProv,
  cowLimitProv,
  cowSurplusProv,
  type CowCoords,
  type CowTradeRaw,
} from "@/lib/cow/surplus-provenance";

export function CowSurplusLines({
  view,
  trade,
  coords,
  symbol,
  feeOnly = false,
  noFee = false,
}: {
  view: CowSwapView;
  trade: CowTradeRaw;
  coords: CowCoords;
  /** The surplus token's name on the card, where it differs from the token's symbol. */
  symbol?: string;
  /** Draw the fee line alone: the surplus is stated elsewhere on the card, with its receipt. */
  feeOnly?: boolean;
  /** Draw no fee line: the CoW trade card states no fee for this trade (lib/cow/settlement.ts `cardFee`). */
  noFee?: boolean;
}) {
  const sym = symbol ?? view.token.symbol ?? undefined;
  const d = view.token.decimals;
  const figure = (raw: string) => {
    const exact = d == null ? raw : shiftRaw(raw, d);
    return { exact, text: d == null ? `${raw} (raw)` : fmtPositionAmount(Number(exact)) };
  };
  const icon = sym ? <TokenChipIcon symbol={sym} address={view.token.address} size={14} /> : undefined;
  const amount = (raw: string, info: ReturnType<typeof cowFeeProv>, attr: Record<string, string>) => {
    const f = figure(raw);
    return (
      <>
        <Prov info={info} value={f.exact} icon={icon}>
          <span className="font-semibold tabular-nums text-foreground" {...attr}>
            <ExactTip always text={f.text} exact={f.exact} symbol={sym} />
          </span>
        </Prov>
        {sym && (
          <span aria-hidden="true" data-cow-line-symbol="">
            {" "}
            {sym}
          </span>
        )}
      </>
    );
  };
  // A gap below zero states no fee: the trade executed above its settlement's clearing price (as the swap
  // listings' card). With the surplus stated elsewhere (`feeOnly`), nothing is drawn.
  const fee = !noFee && !view.feeGap.startsWith("-");
  if (feeOnly && !fee) return null;
  const words = cowSurplusWords(view.kind, view.route);
  return (
    <div className="space-y-1 px-5 pb-2 text-sm" data-event-row-lines="" data-anatomy="T2.3">
      {!feeOnly && (
        <div className="text-rb-500" data-event-row-line="" data-cow-surplus={view.kind}>
          {words.lead} {amount(view.surplus, cowSurplusProv(view, trade, coords), { "data-cow-surplus-amount": "" })}{" "}
          {words.tail} {amount(view.limit.amount, cowLimitProv(view, trade, coords), { "data-cow-limit-amount": "" })}
        </div>
      )}
      {fee && (
        <div className="text-rb-500" data-event-row-line="" data-cow-fee="">
          {COW_FEE_WORDS.lead} {amount(view.feeGap, cowFeeProv(view, trade, coords), { "data-cow-fee-amount": "" })}
          {COW_FEE_WORDS.tail} ·{" "}
          <Prov info={cowFeeProv(view, trade, coords)} value={String(view.feeBp)}>
            <span className="tabular-nums" title={BP_TITLE} data-cow-fee-bp="">
              {feeBpWords(view.feeBp)}
            </span>
          </Prov>
        </div>
      )}
    </div>
  );
}
