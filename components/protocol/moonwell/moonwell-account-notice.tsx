"use client";

// What an Ethereum Moonwell account's page states above its strip: a live
// read that failed, a shortfall, with who may liquidate for what in Learn more, what each
// supply counts for and earns, and an asset with no price. The words are
// content/moonwell/event-prose.yaml's `position_words`.

import { PositionNotice, type NoticeSentence } from "@/components/shared/position-page/position-notice";
import type { MoonwellPositionView } from "@/components/protocol/moonwell/moonwell-position-card";
import { moonwellLiveAnswer, type MoonwellLiveRead } from "@/components/protocol/moonwell/moonwell-risk-slot";
import type { MoonwellChainResponse, MoonwellGap } from "@/lib/api/fetch-moonwell-position";
import { positionWords } from "@/lib/moonwell/event-templates";
import { positionNodes } from "@/lib/moonwell/position-nodes";
import { listWords } from "@/lib/shared/flows-sum";
import { formatUsd } from "@/lib/shared/format-event";
import { liquidationNext, sayKey } from "@/lib/shared/liquidation-next";

/** That the account can be liquidated now. */
const shortfall = (chain: MoonwellChainResponse): NoticeSentence[] =>
  chain.shortfallUsd != null && chain.shortfallUsd > 0
    ? [{ id: "shortfall", node: positionNodes("past_line", { shortfall_usd: formatUsd(chain.shortfallUsd) }) }]
    : [];

/** Learn more's words on it: who may repay how much for what, and the pause
 *  Rails does not read. A close factor or an incentive of 0 is a read that did
 *  not answer, and states nothing. */
function pastLine(chain: MoonwellChainResponse): string | null {
  if (!((chain.shortfallUsd ?? 0) > 0 && chain.closeFactor > 0 && chain.liquidationIncentive > 1)) return null;
  const next = liquidationNext({
    who: "not_borrower",
    repay: "close_factor",
    closeFactor: chain.closeFactor,
    bonus: { kind: "figure", value: chain.liquidationIncentive - 1 },
    pause: { state: "unread" },
  });
  return [
    positionWords(sayKey(next.key, ["next_not_borrower_close_factor_figure"]), {
      close_factor: next.vars.close_factor,
      bonus: next.vars.bonus,
    }),
    positionWords("pause_unread"),
  ].join(" ");
}

/** The sentences on what the account supplies: whether it backs a debt, and
 *  what it earns. */
function supplyLines(chain: MoonwellChainResponse): NoticeSentence[] {
  const supplied = chain.markets.filter((m) => m.supplyUnderlying > 0);
  if (supplied.length === 0) return [];
  const owes = chain.markets.some((m) => m.borrowUnderlying > 0);
  const syms = (ms: typeof supplied) => listWords(ms.map((m) => m.symbol));
  const backing = supplied.filter((m) => m.entered && m.collateralFactor > 0);
  const noFactor = supplied.filter((m) => m.entered && !(m.collateralFactor > 0));
  const unentered = supplied.filter((m) => !m.entered);
  const out: NoticeSentence[] = [];
  if (!owes && unentered.length === supplied.length)
    out.push({ id: "supply-only", node: positionNodes("supply_only") });
  else {
    if (!owes) out.push({ id: "idle-risk", node: positionNodes("idle_risk") });
    if (!owes && chain.liquidityUsd != null && chain.liquidityUsd > 0)
      out.push({ id: "idle-room", node: positionNodes("idle_room", { liquidity_usd: formatUsd(chain.liquidityUsd) }) });
    if (backing.length > 0)
      out.push({
        id: "entered",
        node: positionNodes(backing.length === 1 ? "entered_one" : "entered", { syms: syms(backing) }),
      });
  }
  // A zero collateral factor answers the sentence naming the collateral
  // where it stands just before (ui-jobs 1199).
  if (noFactor.length > 0)
    out.push({
      id: "no-factor",
      node: positionNodes(
        out.at(-1)?.id === "entered"
          ? noFactor.length === 1
            ? "no_factor_after_one"
            : "no_factor_after"
          : noFactor.length === 1
            ? "no_factor_one"
            : "no_factor",
        {
          syms: syms(noFactor),
        },
      ),
    });
  if (unentered.length > 0 && !(!owes && unentered.length === supplied.length))
    out.push({
      id: "unentered",
      node: positionNodes(unentered.length === 1 ? "unentered_notice_one" : "unentered_notice", {
        syms: syms(unentered),
      }),
    });
  // "Up to" is the highest rate only where every rate was read.
  const top = Math.max(...supplied.map((m) => m.supplyApr ?? 0));
  if (top > 0 && supplied.every((m) => m.supplyApr != null))
    out.push({
      id: "earns",
      node: positionNodes(supplied.length === 1 ? "earns_rate_one" : "earns_rate", {
        supply_apy: `${(top * 100).toFixed(2)}%`,
      }),
    });
  else if (supplied.every((m) => m.supplyApr === 0))
    out.push({ id: "earns", node: positionNodes(supplied.length === 1 ? "earns_nothing_one" : "earns_nothing") });
  return out;
}

/** The sentence on an account with no credit limit (`MoonwellGap`). */
export function moonwellGapNodes(gap: MoonwellGap) {
  if (gap.kind === "prices-unread") return positionNodes("gap_unread", {});
  if (gap.kind === "error") return positionNodes("gap_error", {});
  const syms = listWords(gap.symbols);
  return gap.symbols.length === 1
    ? positionNodes("gap_price_one", { syms })
    : positionNodes("gap_price_many", { syms });
}

export function MoonwellAccountNotice({ view, live }: { view: MoonwellPositionView; live: MoonwellLiveRead }) {
  if (view.status !== "open") return null;
  const chain = moonwellLiveAnswer(live);
  const failed = live !== null && !chain;
  // Both sides take the index row's price, as the overview's totals do.
  const unpriced = [...view.supplies, ...view.borrows].filter(
    (r) => !((view.priceByAddress?.[r.address.toLowerCase()] ?? 0) > 0),
  );
  // Those prices are a read of their own: one that did not answer says nothing
  // of the oracle, and nor does a price the account's read has.
  const unread = (r: (typeof unpriced)[number]) =>
    !view.marketRead ||
    view.marketRead.pricesUnread ||
    chain?.markets.some((m) => m.market === r.market && (m.priceUsd != null || m.priceUnread));
  const symsOf = (rs: typeof unpriced) => [...new Set(rs.map((r) => r.symbol))];
  const noPrice = symsOf(unpriced.filter((r) => !unread(r)));
  const notRead = symsOf(unpriced.filter(unread));
  const lines: NoticeSentence[] = [
    ...(failed ? [{ id: "unread", node: positionNodes("unread") }] : []),
    ...(failed && view.borrows.length > 0 ? [{ id: "unread-debt", node: positionNodes("unread_debt") }] : []),
    ...(chain ? supplyLines(chain) : []),
    ...(noPrice.length > 0
      ? [
          {
            id: "no-price",
            node: positionNodes(noPrice.length === 1 ? "no_price_one" : "no_price_many", { syms: listWords(noPrice) }),
          },
        ]
      : []),
    ...(notRead.length > 0
      ? [
          {
            id: "price-unread",
            node: positionNodes(notRead.length === 1 ? "price_unread_one" : "price_unread_many", {
              syms: listWords(notRead),
            }),
          },
        ]
      : []),
    ...(chain?.gap ? [{ id: "gap", node: moonwellGapNodes(chain.gap) }] : []),
  ];
  return (
    <PositionNotice caution={chain ? shortfall(chain) : []} lines={lines} pastLine={chain ? pastLine(chain) : null} />
  );
}
