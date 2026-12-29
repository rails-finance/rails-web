"use client";

// What a Compound V2 account's page states above its strip: a live read that
// failed, a shortfall, with who may liquidate for what in Learn more, a borrow
// in a deprecated market, collateral that backs nothing, what each supply
// counts for and earns, and an asset with no price. The words are
// content/compound-v2/event-prose.yaml's `position_words`.

import { PositionNotice, type NoticeSentence } from "@/components/shared/position-page/position-notice";
import type { CompoundV2PositionView } from "@/components/protocol/compound-v2/compound-v2-position-card";
import { compoundV2LiveAnswer, type CompoundV2LiveRead } from "@/components/protocol/compound-v2/compound-v2-risk-slot";
import { TipLabel } from "@/components/shared/tip-label";
import type { CompoundV2ChainResponse } from "@/lib/api/fetch-compound-v2-position";
import { DEPRECATED_TIP, isCompoundV2Deprecated } from "@/lib/compound-v2/deprecated-markets";
import { positionWords } from "@/lib/compound-v2/event-templates";
import { positionNodes } from "@/lib/compound-v2/position-nodes";
import { listWords } from "@/lib/shared/flows-sum";
import { formatUsd } from "@/lib/shared/format-event";
import { liquidationNext, sayKey } from "@/lib/shared/liquidation-next";

/** The borrows, and the ones in deprecated markets. */
function borrows(chain: CompoundV2ChainResponse) {
  const borrowed = chain.markets.filter((m) => (m.borrowUnderlying ?? 0) > 0);
  return {
    borrowed,
    unread: chain.markets.some((m) => m.borrowUnderlying == null),
    deprecated: borrowed.filter((m) => isCompoundV2Deprecated(m.market)),
  };
}

/** The sentences on a liquidation that can happen now: the shortfall, and a
 *  borrow in a deprecated market, which goes in full whatever the account's
 *  health. */
export function compoundV2PastLine(chain: CompoundV2ChainResponse): NoticeSentence[] {
  const { borrowed, unread, deprecated } = borrows(chain);
  if (borrowed.length === 0 && !unread) return [];
  const deprecated_syms = <TipLabel text={listWords(deprecated.map((m) => m.symbol))} tip={DEPRECATED_TIP} />;
  return [
    ...(chain.shortfallUsd > 0
      ? [{ id: "shortfall", node: positionNodes("shortfall", { shortfall: formatUsd(chain.shortfallUsd) }) }]
      : []),
    ...(deprecated.length > 0
      ? [
          {
            id: "deprecated",
            node:
              deprecated.length === 1
                ? positionNodes("deprecated_one", { deprecated_syms })
                : positionNodes("deprecated_many", { deprecated_syms }),
          },
        ]
      : []),
  ];
}

/** Learn more's words on a shortfall: who may repay how much for what, and the
 *  pause Rails does not read. Without the close factor, the incentive or a
 *  debt, nothing is stated: which rule holds rests on every debt's market. */
export function compoundV2PastText(chain: CompoundV2ChainResponse): string | null {
  const { borrowed, unread, deprecated } = borrows(chain);
  const { closeFactor, liquidationIncentive } = chain;
  if (!(chain.shortfallUsd > 0) || unread || borrowed.length === 0) return null;
  if (!((closeFactor ?? 0) > 0 && (liquidationIncentive ?? 0) > 1)) return null;
  const next = liquidationNext({
    who: "not_borrower",
    repay:
      deprecated.length === 0
        ? "close_factor"
        : deprecated.length < borrowed.length
          ? "close_factor_and_deprecated"
          : "deprecated",
    closeFactor: closeFactor!,
    bonus: { kind: "figure", value: liquidationIncentive! - 1 },
    pause: { state: "unread" },
  });
  // Several deprecated borrows take the plural sentence.
  const id =
    next.key === "next_not_borrower_deprecated_figure" && deprecated.length > 1
      ? "next_not_borrower_deprecated_many_figure"
      : next.key;
  return [
    positionWords(
      sayKey(id, [
        "next_not_borrower_close_factor_figure",
        "next_not_borrower_deprecated_figure",
        "next_not_borrower_deprecated_many_figure",
        "next_not_borrower_close_factor_and_deprecated_figure",
      ]),
      {
        close_factor: next.vars.close_factor,
        bonus: next.vars.bonus,
        deprecated_syms: listWords(deprecated.map((m) => m.symbol)),
      },
    ),
    positionWords("pause_unread"),
  ].join(" ");
}

/** The sentences on what the account supplies: whether it backs a debt, and
 *  what it earns. A debt that was not read is not "owes nothing", and a
 *  supply that was not read leaves out what is said of them all. */
function supplyLines(chain: CompoundV2ChainResponse): NoticeSentence[] {
  const supplied = chain.markets.filter((m) => (m.supplyUnderlying ?? 0) > 0);
  if (supplied.length === 0) return [];
  const supplyUnread = chain.markets.some((m) => m.supplyUnderlying == null);
  const owes = chain.markets.some((m) => m.borrowUnderlying !== 0);
  const syms = (ms: typeof supplied) => listWords(ms.map((m) => m.symbol));
  const backing = supplied.filter((m) => m.entered && !m.collateralDisabled && !m.factorUnread);
  const disabled = supplied.filter((m) => m.entered && m.collateralDisabled);
  const unentered = supplied.filter((m) => !m.entered);
  const out: NoticeSentence[] = [];
  if (!owes && !supplyUnread && unentered.length === supplied.length)
    out.push({ id: "supply-only", node: positionNodes("supply_only") });
  else {
    if (!owes) out.push({ id: "idle-risk", node: positionNodes("idle_risk") });
    if (!owes && chain.liquidityUsd > 0)
      out.push({ id: "idle-room", node: positionNodes("idle_room", { liquidity: formatUsd(chain.liquidityUsd) }) });
    if (backing.length > 0)
      out.push({
        id: "entered",
        node: positionNodes(backing.length === 1 ? "entered_one" : "entered", { entered_syms: syms(backing) }),
      });
  }
  // A market whose collateral factor is zero answers the sentence before it
  // ("The USDT, COMP and FEI don't: …") where that sentence names the
  // collateral (ui-jobs 1199).
  if (disabled.length > 0)
    out.push({
      id: "disabled",
      node: positionNodes(
        out.at(-1)?.id === "entered"
          ? disabled.length === 1
            ? "disabled_after_one"
            : "disabled_after"
          : disabled.length === 1
            ? "disabled_one"
            : "disabled",
        {
          disabled_syms: syms(disabled),
        },
      ),
    });
  if (unentered.length > 0 && !(!owes && !supplyUnread && unentered.length === supplied.length))
    out.push({
      id: "unentered",
      node: positionNodes(unentered.length === 1 ? "unentered_one" : "unentered", { unentered_syms: syms(unentered) }),
    });
  if (supplyUnread) return out;
  // "Up to" is the highest rate only where every rate was read.
  const top = Math.max(...supplied.map((m) => m.supplyApr ?? 0));
  if (top > 0 && supplied.every((m) => m.supplyApr != null))
    out.push({
      id: "earns",
      node: positionNodes(supplied.length === 1 ? "earns_rate_one" : "earns_rate", {
        supply_apr: `${(top * 100).toFixed(2)}%`,
      }),
    });
  else if (supplied.every((m) => m.supplyApr === 0))
    // A deprecated market's reserve factor is 100%; elsewhere the read gives
    // the rate and no reason for it. A rate not read says nothing.
    out.push({
      id: "earns",
      node: positionNodes(
        supplied.every((m) => isCompoundV2Deprecated(m.market))
          ? supplied.length === 1
            ? "earns_nothing_deprecated_one"
            : "earns_nothing_deprecated"
          : supplied.length === 1
            ? "earns_nothing_one"
            : "earns_nothing",
      ),
    });
  return out;
}

export function CompoundV2AccountNotice({ view, live }: { view: CompoundV2PositionView; live: CompoundV2LiveRead }) {
  if (view.status !== "open") return null;
  const chain = compoundV2LiveAnswer(live);
  const failed = live !== null && !chain;
  // A supply takes the index row's price; a debt the live read's.
  const unpriced = [
    ...view.supplies.filter((r) => !r.unread && !((view.priceByMarket?.[r.market] ?? 0) > 0)),
    ...view.borrows.filter((r) => {
      const m = chain?.markets.find((x) => x.market === r.market);
      return m != null && !m.priceUnread && !((m.priceUsd ?? 0) > 0);
    }),
  ].map((r) => r.symbol);
  const syms = listWords([...new Set(unpriced)]);
  const missing = (chain?.markets ?? []).filter(
    (m) => m.supplyUnderlying == null || m.borrowUnderlying == null || m.priceUnread || m.factorUnread,
  );
  const missing_syms = listWords([
    ...new Set([...missing, ...(chain ? view.supplies.filter((r) => r.unread) : [])].map((m) => m.symbol)),
  ]);
  const lines: NoticeSentence[] = [
    ...(failed ? [{ id: "unread", node: positionNodes("unread") }] : []),
    ...(failed && view.borrows.length > 0 ? [{ id: "unread-debt", node: positionNodes("unread_debt") }] : []),
    ...(missing_syms ? [{ id: "unread-part", node: positionNodes("unread_part", { missing_syms }) }] : []),
    ...(chain ? supplyLines(chain) : []),
    ...(syms
      ? [
          {
            id: "no-price",
            node:
              new Set(unpriced).size === 1
                ? positionNodes("no_price_one", { syms })
                : positionNodes("no_price_many", { syms }),
          },
        ]
      : []),
  ];
  return (
    <PositionNotice
      caution={chain ? compoundV2PastLine(chain) : []}
      lines={lines}
      pastLine={chain ? compoundV2PastText(chain) : null}
      pastLineAfter="shortfall"
    />
  );
}
