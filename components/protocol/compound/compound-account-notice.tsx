"use client";

// What a Compound V3 account's page states above its strip: a Comet read that
// failed, an account past the liquidation point, with what absorb does to it in Learn more, a borrow
// balance over the borrowing capacity, collateral that backs nothing, and an
// asset with no borrow factor or no price. The words are
// content/compound/event-prose.yaml's `position_words`.

import type { ReactNode } from "react";
import { AmountText } from "@/components/shared/amount-text";
import { cardSideReceipts, type CompoundPositionView } from "@/components/protocol/compound/compound-position-card";
import { PositionNotice, type NoticeSentence } from "@/components/shared/position-page/position-notice";
import { compoundLiveAnswer, type CompoundLiveRead } from "@/components/protocol/compound/compound-risk-slot";
import { COMPOUND_WORDS, positionWords } from "@/lib/compound/event-templates";
import { positionNodes } from "@/lib/compound/position-nodes";
import { scaleCompoundChainBalance, type CompoundMarketChainResponse } from "@/lib/api/fetch-compound-position";
import { liquidationNext, sayKey } from "@/lib/shared/liquidation-next";

export const joinCompoundSymbols = (syms: string[]): string =>
  syms.length <= 1 ? (syms[0] ?? "") : `${syms.slice(0, -1).join(", ")} ${COMPOUND_WORDS.and} ${syms[syms.length - 1]}`;

/** The sentences on a borrower at or past a limit, in order: past the
 *  liquidation point, that anyone may call absorb, what it takes (the penalty
 *  is 1 − liquidationFactor, a range where the collaterals' differ) and the
 *  pause Rails does not read; over the borrowing capacity alone, that. */
export function compoundPastLine(chain: CompoundMarketChainResponse): NoticeSentence[] {
  if (!chain.isLiquidatable)
    return chain.isBorrowCollateralized ? [] : [{ id: "verdict", node: positionNodes("over_limit") }];
  const { penaltyId, vars } = absorbTerms(chain);
  return [
    { id: "verdict", node: positionNodes("absorbable") },
    ...(penaltyId
      ? [
          {
            id: "next",
            node: positionNodes(sayKey(penaltyId, ["next_anyone_all_figure", "next_anyone_all_range"]), {
              bonus: vars.bonus,
              bonus_min: vars.bonus_min,
              bonus_max: vars.bonus_max,
            }),
          },
        ]
      : []),
    { id: "pause", node: positionNodes("pause_unread") },
  ];
}

/** Which sentence says what absorb takes, with its figures; no sentence
 *  without collateral. */
function absorbTerms(chain: CompoundMarketChainResponse) {
  const penalties = chain.collateral.map((c) => 1 - c.liquidationFactor);
  const next = liquidationNext({
    who: "anyone",
    repay: "all",
    bonus: penalties.length ? { kind: "range", min: Math.min(...penalties), max: Math.max(...penalties) } : null,
    pause: { state: "unread" },
  });
  return {
    penaltyId: penalties.length ? next.key : null,
    vars: next.vars,
  };
}

/** The sentences on collateral with nothing borrowed against it. */
export function compoundIdle(chain: CompoundMarketChainResponse): NoticeSentence[] {
  const room = chain.basePrice > 0 ? chain.borrowCapacity / chain.basePrice : chain.borrowCapacity;
  return [
    { id: "idle-risk", node: positionNodes("idle_safe") },
    ...(chain.borrowCapacity > 0
      ? [
          {
            id: "idle-capacity",
            node: positionNodes("idle_capacity", {
              room: (
                <>
                  <AmountText value={room} /> {chain.baseSymbol}
                </>
              ),
            }),
          },
        ]
      : []),
  ];
}

/** Held collateral the Comet gives no borrowing capacity. */
export function compoundDeprecated(chain: CompoundMarketChainResponse): ReactNode {
  const syms = chain.collateral.filter((c) => c.borrowCollateralFactor === 0).map((c) => c.symbol);
  if (syms.length === 0) return null;
  const deprecated_syms = joinCompoundSymbols(syms);
  return syms.length === 1
    ? positionNodes("deprecated_one", { deprecated_syms })
    : positionNodes("deprecated_many", { deprecated_syms });
}

/** Learn more's words on an account past the liquidation point, as text. */
function pastText(chain: CompoundMarketChainResponse): string {
  const { penaltyId, vars } = absorbTerms(chain);
  return [
    positionWords("absorbable"),
    ...(penaltyId
      ? [
          positionWords(sayKey(penaltyId, ["next_anyone_all_figure", "next_anyone_all_range"]), {
            bonus: vars.bonus,
            bonus_min: vars.bonus_min,
            bonus_max: vars.bonus_max,
          }),
        ]
      : []),
    positionWords("pause_unread"),
  ].join(" ");
}

export function CompoundAccountNotice({ view, live }: { view: CompoundPositionView; live: CompoundLiveRead }) {
  if (view.status !== "open") return null;
  const chain = compoundLiveAnswer(live);
  const owes = chain != null && scaleCompoundChainBalance(chain.borrowBalanceRaw, chain.baseDecimals) > 0;
  const past = chain && owes ? compoundPastLine(chain) : [];
  const sides = cardSideReceipts(view);
  const unpriced = [...new Set([sides.supply, sides.borrow].flatMap((s) => (s && "missing" in s ? s.missing : [])))];
  const lines: NoticeSentence[] = [
    ...(live !== null && !chain ? [{ id: "unread", node: positionNodes("unread") }] : []),
    ...(chain?.isLiquidatable ? [] : past),
    ...(chain && !owes && chain.collateral.length > 0 ? compoundIdle(chain) : []),
  ];
  const deprecated = chain && compoundDeprecated(chain);
  if (deprecated) lines.push({ id: "deprecated", node: deprecated });
  if (unpriced.length > 0)
    lines.push({
      id: "no-price",
      node:
        unpriced.length === 1
          ? positionNodes("no_price_one", { syms: unpriced[0] })
          : positionNodes("no_price_many", { syms: joinCompoundSymbols(unpriced) }),
    });
  const liquidatable = chain?.isLiquidatable && past.length > 0;
  return (
    <PositionNotice
      caution={liquidatable ? [{ id: "verdict", node: positionNodes("liquidatable") }] : []}
      lines={lines}
      pastLine={liquidatable ? pastText(chain) : null}
    />
  );
}
