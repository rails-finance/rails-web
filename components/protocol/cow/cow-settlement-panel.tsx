"use client";

// The CoW trade card's opened notes, read when the card opens
// (`useCowSettlementOpened`), through the settlement proxy: the trade's surplus
// and fee lines (cow-surplus-lines.tsx, ui-jobs 712) where settle()'s calldata
// was decoded and matched, then, where the settlement carried other trades,
// the settlement panel (ui-jobs 711): the trades on the card's directed pair
// with their prices, the settlement's clearing price and each trade's fees in
// its price, then the settlement's other pairs, counted and named.

import { Fragment, createContext, useCallback, useContext, useEffect, useState } from "react";
import { LinkedValue } from "@/components/shared/linked-value";
import { IndexNotice } from "@/components/shared/index-notice";
import { Prov } from "@/components/shared/provenance";
import type { EventCardOpened } from "@/components/shared/event-card";
import { SECTION_HEADING } from "@/lib/shared/ui-grammar";
import type { CowTrade } from "@/lib/cow/types";
import { COW_FEE_CHARGE_WORDS, COW_ORDER_KIND_WORDS } from "@/lib/cow/terms";
import { shortAddress, tokenText, type CowTokenLabel } from "@/lib/cow/trade";
import {
  cowTradeView,
  pairFeeCharges,
  findTrade,
  isCowSettlement,
  pairView,
  type CowSettlement,
  type CowSettlementTrade,
} from "@/lib/cow/settlement";
import { BP_TITLE, COW_FEE_WORDS, feeBpText } from "@/lib/cow/surplus";
import { cowFeeProv } from "@/lib/cow/surplus-provenance";
import { CowSurplusLines } from "@/components/protocol/cow/cow-surplus-lines";
import {
  clearingPrice,
  clearingPriceProv,
  feeChargeProv,
  otherPairsProv,
  pairCountProv,
  pairPricing,
  pairFeeNoneProv,
  pairPriceNoneProv,
  pairTradePriceProv,
  priceNumber,
  tradePrice,
} from "@/lib/cow/settlement-provenance";
import { printCount } from "@/lib/shared/plural";

/** The settlement a fixture's page holds (lib/cow/page-fixture.ts): the card takes it and makes no request. */
export const CowSettlementFixtureContext = createContext<CowSettlement | null>(null);

type Read = { key: string; value: CowSettlement | null };

/** The settlement, once read; null while it is read or where the read failed (`failed`), with the read again. */
function useCowSettlement(trade: CowTrade): {
  value: CowSettlement | null;
  pending: boolean;
  failed: boolean;
  retry: () => void;
} {
  const key = `${trade.blockNumber}/${trade.txHash}`;
  const [read, setRead] = useState<Read | null>(null);
  const [attempt, setAttempt] = useState(0);
  const saved = useContext(CowSettlementFixtureContext);
  useEffect(() => {
    if (saved) return;
    let live = true;
    fetch(`/api/cow/ethereum/settlement/${key}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: unknown) => (isCowSettlement(d) ? d : null))
      .catch(() => null)
      .then((value) => {
        if (live) setRead({ key, value });
      });
    return () => {
      live = false;
    };
  }, [key, attempt, saved]);
  const retry = useCallback(() => {
    setRead(null);
    setAttempt((a) => a + 1);
  }, []);
  if (saved) return { value: saved, pending: false, failed: false, retry };
  const settled = read?.key === key;
  return { value: settled ? read.value : null, pending: !settled, failed: settled && read.value == null, retry };
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export function CowSettlementPanel({
  settlement: s,
  trade,
  sell,
  buy,
}: {
  settlement: CowSettlement;
  trade: CowTrade;
  sell: CowTokenLabel;
  buy: CowTokenLabel;
}) {
  const view = pairView(s, trade);
  if (!view) return null;
  const coords = { block: s.blockNumber, txHash: s.txHash };
  const pricing = pairPricing(view.self, sell, buy);
  const charges = pairFeeCharges(view.pair, s.blockNumber);
  const name = (a: string) => s.tokens[a]?.symbol ?? shortAddress(a);
  const pairWords = `sold ${tokenText(sell)} for ${tokenText(buy)}`;
  const others =
    view.otherPairs > 0 ? (
      <>
        {" "}
        Also settled:{" "}
        <Prov info={otherPairsProv(s, view.otherPairs)} value={String(view.otherPairs)}>
          <span>{plural(view.otherPairs, "other pair", "other pairs")}</span>
        </Prov>
        , {view.otherPairTokens.map((p) => `${name(p.sellToken)} \u2192 ${name(p.buyToken)}`).join(", ")}.
      </>
    ) : null;
  const priceTag = (n: number | null) =>
    n == null || !pricing ? "—" : `1 ${tokenText(pricing.base)} = ${priceNumber(n)} ${tokenText(pricing.quote)}`;

  return (
    <div
      className="px-5 py-3 text-xs text-rb-500 space-y-2"
      data-anatomy="T2.2"
      data-cow-settlement-panel={view.pair.length >= 2 ? "pair" : "alone"}
    >
      <div className={`${SECTION_HEADING} text-foreground`}>Settlement</div>
      {view.pair.length < 2 ? (
        <p>
          No other trade in this settlement {pairWords}.{others}
        </p>
      ) : view.onePrice ? (
        <p>
          Cleared at one price:{" "}
          <Prov info={pairCountProv(s, view.pair.length, sell, buy)} value={printCount(view.pair.length)}>
            <span>{plural(view.pair.length, "trade", "trades")}</span>
          </Prov>{" "}
          {pairWords} at{" "}
          {pricing ? (
            <Prov
              info={pairTradePriceProv(s, view.self, pricing, sell)}
              value={String(tradePrice(view.self, pricing, sell, buy))}
            >
              <span>{priceTag(tradePrice(view.self, pricing, sell, buy))}</span>
            </Prov>
          ) : (
            "one price"
          )}
          .{others}
        </p>
      ) : (
        <>
          <p>
            <Prov info={pairCountProv(s, view.pair.length, sell, buy)} value={printCount(view.pair.length)}>
              <span>{plural(view.pair.length, "trade", "trades")}</span>
            </Prov>{" "}
            in this settlement {pairWords}.{others}
          </p>
          {view.decoded && pricing && (
            <p>
              Solver&rsquo;s clearing price:{" "}
              <Prov
                info={clearingPriceProv(s, view.self, pricing, sell)}
                value={String(clearingPrice(view.self, pricing, sell, buy))}
              >
                <span className="text-foreground">{priceTag(clearingPrice(view.self, pricing, sell, buy))}</span>
              </Prov>
            </p>
          )}
          {/* The table scrolls inside its box on a narrow screen; the box reaches past the receipts' 4px pills. */}
          <div className="-mx-1 overflow-x-auto px-1" data-cow-settlement-scroll="">
            <table className="w-full text-left tabular-nums">
              <thead>
                <tr className="text-rb-400">
                  <th className="font-normal py-0.5">Owner</th>
                  <th className="font-normal py-0.5">Price</th>
                  {view.decoded && (
                    <th className="font-normal py-0.5 text-right">
                      <span className="sm:hidden">{COW_FEE_WORDS.lead}</span>
                      <span className="max-sm:hidden">
                        {COW_FEE_WORDS.lead}
                        {COW_FEE_WORDS.tail}
                      </span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {view.pair.map((t) => {
                  const cv = cowTradeView(s, t, sell, buy);
                  const fv = cv?.fee ? cv.view : null;
                  const p = pricing ? tradePrice(t, pricing, sell, buy) : null;
                  return (
                    <tr
                      key={t.logIndex}
                      className="align-top"
                      data-cow-settlement-trade={t === view.self ? "self" : "other"}
                    >
                      <td className="py-0.5 pr-2 whitespace-nowrap sm:pr-3">
                        {t === view.self ? (
                          <span className="text-foreground">This trade</span>
                        ) : (
                          <LinkedValue
                            href={`/ethereum/cow/${t.owner}`}
                            tip={`CoW trades of ${shortAddress(t.owner)} →`}
                            label={shortAddress(t.owner)}
                            className="link-muted font-mono"
                          >
                            {shortAddress(t.owner)}
                          </LinkedValue>
                        )}
                      </td>
                      <td className="py-0.5 pr-2 whitespace-nowrap sm:pr-3">
                        {pricing && p != null ? (
                          <Prov info={pairTradePriceProv(s, t, pricing, sell)} value={String(p)}>
                            <span className="text-foreground">{priceTag(p)}</span>
                          </Prov>
                        ) : (
                          <Prov info={pairPriceNoneProv(s, t, view.self, sell, buy)}>—</Prov>
                        )}
                      </td>
                      {view.decoded && (
                        <td className="py-0.5 text-right whitespace-nowrap">
                          {fv ? (
                            <Prov info={cowFeeProv(fv, rawOf(t), coords)} value={String(fv.feeBp)}>
                              <span className="text-foreground" title={BP_TITLE}>
                                {feeBpText(fv.feeBp)}
                              </span>
                            </Prov>
                          ) : (
                            <Prov info={pairFeeNoneProv(s, t)}>—</Prov>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {charges.length > 0 && <FeeChargeSentence settlement={s} charges={charges} sell={sell} buy={buy} />}
        </>
      )}
    </div>
  );
}

/** The fee sentence, once under the table, with its receipt: one token, or each order kind's. */
function FeeChargeSentence({
  settlement: s,
  charges,
  sell,
  buy,
}: {
  settlement: CowSettlement;
  charges: ReturnType<typeof pairFeeCharges>;
  sell: CowTokenLabel;
  buy: CowTokenLabel;
}) {
  const label = (address: string) => (address === sell.address.toLowerCase() ? sell : buy);
  const receipt = (c: (typeof charges)[number], text: string) => (
    <Prov info={feeChargeProv(s, c.trade, label(c.token))} value={tokenText(label(c.token))}>
      <span>{text}</span>
    </Prov>
  );
  return (
    <p data-cow-fee-charge="">
      {charges.length === 1 ? (
        receipt(charges[0], COW_FEE_CHARGE_WORDS.one(tokenText(label(charges[0].token))))
      ) : (
        <>
          {COW_FEE_CHARGE_WORDS.lead}
          {charges.map((c, i) => (
            <Fragment key={c.kind}>
              {i > 0 && ", "}
              {receipt(c, COW_FEE_CHARGE_WORDS[c.kind](tokenText(label(c.token))))}
            </Fragment>
          ))}
          .
        </>
      )}
    </p>
  );
}

const rawOf = (t: CowSettlementTrade) => ({ sell: t.sellAmount, buy: t.buyAmount, fee: t.feeAmount });

/** The opened card's notes, read when the card opens: the trade's surplus and fee lines where settle() was decoded
 *  and matched (none where it is unread, refused or does not match), then the settlement panel where the settlement
 *  carried other trades. */
export function useCowSettlementOpened(trade: CowTrade, sell: CowTokenLabel, buy: CowTokenLabel): EventCardOpened {
  const { value, pending, failed, retry } = useCowSettlement(trade);
  if (pending) return { notes: <div className="px-3 py-3 text-xs text-rb-500 sm:px-5">Reading the settlement…</div> };
  if (failed)
    return {
      notes: (
        <div className="px-3 py-3 sm:px-5" data-cow-settlement-failed="">
          <IndexNotice onRetry={retry} className="text-xs text-rb-500" />
        </div>
      ),
    };
  if (!value) return {};
  return { notes: <CowTradeNotes settlement={value} trade={trade} sell={sell} buy={buy} /> };
}

/** The lines and the panel of one read settlement. */
export function CowTradeNotes({
  settlement: s,
  trade,
  sell,
  buy,
}: {
  settlement: CowSettlement;
  trade: CowTrade;
  sell: CowTokenLabel;
  buy: CowTokenLabel;
}) {
  const self = findTrade(s, trade);
  const cv = self ? cowTradeView(s, self, sell, buy) : null;
  const view = cv?.view ?? null;
  const panel = trade.settlementTrades == null ? s.trades.length > 1 : trade.settlementTrades > 1;
  if (!view && !panel) return null;
  return (
    <>
      {view && (
        <div className="px-5 pt-1 text-sm text-rb-500" data-cow-order-kind={view.kind}>
          {COW_ORDER_KIND_WORDS[view.kind]}
        </div>
      )}
      {view && self && (
        <CowSurplusLines
          view={view}
          trade={rawOf(self)}
          coords={{ block: s.blockNumber, txHash: s.txHash }}
          noFee={!cv?.fee}
        />
      )}
      {panel && <CowSettlementPanel settlement={s} trade={trade} sell={sell} buy={buy} />}
    </>
  );
}
