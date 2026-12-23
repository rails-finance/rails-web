"use client";

// What a Compound V3 account's page states above its strip: a Comet read that
// failed, what absorb does to an account past the liquidation point, a borrow
// balance over the borrowing capacity, collateral that backs nothing, and an
// asset with no borrow factor or no price. The words are
// content/compound/event-prose.yaml's `position_words`.

import { Fragment, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { AmountText } from "@/components/shared/amount-text";
import { cardSideReceipts, type CompoundPositionView } from "@/components/protocol/compound/compound-position-card";
import { compoundLiveAnswer, type CompoundLiveRead } from "@/components/protocol/compound/compound-risk-slot";
import { COMPOUND_WORDS } from "@/lib/compound/event-templates";
import { positionNodes } from "@/lib/compound/position-nodes";
import { scaleCompoundChainBalance, type CompoundMarketChainResponse } from "@/lib/api/fetch-compound-position";
import { liquidationNext, sayKey } from "@/lib/shared/liquidation-next";

export const joinCompoundSymbols = (syms: string[]): string =>
  syms.length <= 1 ? (syms[0] ?? "") : `${syms.slice(0, -1).join(", ")} ${COMPOUND_WORDS.and} ${syms[syms.length - 1]}`;

/** A sentence with the key a list draws it by. */
export interface CompoundSentence {
  id: string;
  node: ReactNode;
}

/** The sentences on a borrower at or past a limit, in order: past the
 *  liquidation point, that anyone may call absorb, what it takes (the penalty
 *  is 1 − liquidationFactor, a range where the collaterals' differ) and the
 *  pause Rails does not read; over the borrowing capacity alone, that. */
export function compoundPastLine(chain: CompoundMarketChainResponse): CompoundSentence[] {
  if (!chain.isLiquidatable)
    return chain.isBorrowCollateralized ? [] : [{ id: "verdict", node: positionNodes("over_limit") }];
  const penalties = chain.collateral.map((c) => 1 - c.liquidationFactor);
  const next = liquidationNext({
    who: "anyone",
    repay: "all",
    bonus: penalties.length ? { kind: "range", min: Math.min(...penalties), max: Math.max(...penalties) } : null,
    pause: { state: "unread" },
  });
  return [
    { id: "verdict", node: positionNodes("absorbable") },
    ...(penalties.length
      ? [
          {
            id: "next",
            node: positionNodes(sayKey(next.key, ["next_anyone_all_figure", "next_anyone_all_range"]), {
              bonus: next.vars.bonus,
              bonus_min: next.vars.bonus_min,
              bonus_max: next.vars.bonus_max,
            }),
          },
        ]
      : []),
    ...(next.pauseKey ? [{ id: "pause", node: positionNodes(sayKey(next.pauseKey, ["pause_unread"])) }] : []),
  ];
}

/** The sentences on collateral with nothing borrowed against it. */
export function compoundIdle(chain: CompoundMarketChainResponse): CompoundSentence[] {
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

export function CompoundAccountNotice({ view, live }: { view: CompoundPositionView; live: CompoundLiveRead }) {
  if (view.status !== "open") return null;
  const chain = compoundLiveAnswer(live);
  const owes = chain != null && scaleCompoundChainBalance(chain.borrowBalanceRaw, chain.baseDecimals) > 0;
  const past = chain && owes ? compoundPastLine(chain) : [];
  const sides = cardSideReceipts(view);
  const unpriced = [...new Set([sides.supply, sides.borrow].flatMap((s) => (s && "missing" in s ? s.missing : [])))];
  const lines: CompoundSentence[] = [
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
  const caution = chain?.isLiquidatable ? past : [];
  if (caution.length === 0 && lines.length === 0) return null;
  return (
    <div className="space-y-3">
      {caution.length > 0 && (
        <div
          className="notice-caution flex items-start gap-2 p-3 text-caution-700 dark:text-caution-400"
          data-compound-past-line=""
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1 text-sm leading-relaxed">
            {caution.map((s) => (
              <p key={s.id}>{s.node}</p>
            ))}
          </div>
        </div>
      )}
      {lines.length > 0 && (
        <p className="text-sm text-rb-500" data-compound-account-notice="">
          {lines.map((s, i) => (
            <Fragment key={s.id}>
              {i > 0 && " "}
              <span data-compound-notice={s.id}>{s.node}</span>
            </Fragment>
          ))}
        </p>
      )}
    </div>
  );
}
