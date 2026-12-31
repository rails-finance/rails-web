"use client";

// What a Maker vault's page says beside its overview's figures: where a
// figure comes from, what the holder's terms are and an earlier liquidation,
// under the summary (`makerVaultNote`); and what has changed the vault's risk
// or waits for its owner, under the overview (`makerVaultNotice`). The words are content/makerdao/event-prose.yaml's
// `position_words`; the figures are the live chain overlay's.

import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { AmountText } from "@/components/shared/amount-text";
import { LinkedAddress } from "@/components/shared/linked-address";
import { Prov } from "@/components/shared/provenance";
import type { MakerVaultView } from "@/components/protocol/makerdao/makerdao-vault-card";
import { makerVaultCeiling } from "@/components/protocol/makerdao/makerdao-risk-slot";
import { ilkDebtSymbol } from "@/lib/makerdao/asset-catalog";
import { auctionsOffSteps, auctionsSwitchedOff } from "@/lib/makerdao/auctions-off";
import { collateralRatioProv } from "@/lib/makerdao/event-provenance";
import { positionNodes } from "@/lib/makerdao/position-nodes";
import type { MakerGrab } from "@/lib/makerdao/life";
import { usdPrice } from "@/lib/makerdao/price-format";
import { makerVaultCollateralUsd } from "@/lib/makerdao/usd-receipt";
import { formatDate } from "@/lib/date";
import { formatUsd } from "@/lib/shared/format-event";
import { formatNumber, numberText, orTiny } from "@/lib/utils/format";

const dai2 = (n: number): string => orTiny(n, numberText(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const matPct = (m: number): string => `${Number((m * 100).toFixed(2))}%`;

/** The vault as the chain read states it: the index row alone has none of the
 *  collateral type's terms. */
const isLive = (v: MakerVaultView) => v.source === "chain" && v.status === "open";
const owes = (v: MakerVaultView) => v.debtDai != null && v.debtDai > 0;
/** A capped feed (LockStake) whose oracle reads above the cap. */
const capBinds = (v: MakerVaultView) => v.priceCap?.oracleUsd != null && v.priceCap.oracleUsd > v.priceCap.capUsd;

function sentences(parts: ReactNode[]): ReactNode {
  return parts.map((p, i) => (
    <span key={i}>
      {i > 0 && " "}
      {p}
    </span>
  ));
}

/** No debt, the price cap, the debt ceiling where it sets the room to borrow,
 *  the fee in the debt, a LockStake urn's farm and delegate, and its exit fee,
 *  on an open vault the chain read states; then the liquidations before what
 *  the overview tells. Null where none applies. */
export function makerVaultNote(v: MakerVaultView, liquidatedBefore: readonly MakerGrab[] = []): ReactNode | null {
  const lines: ReactNode[] = isLive(v) ? termLines(v) : [];
  const last = liquidatedBefore[liquidatedBefore.length - 1];
  if (last)
    lines.push(
      positionNodes(liquidatedBefore.length > 1 ? "liq_before_many" : "liq_before", {
        liquidated: formatDate(last.at),
        seizures: String(liquidatedBefore.length),
      }),
    );
  return lines.length > 0 ? (
    <p className="text-sm leading-relaxed text-ink-body" data-maker-vault-note="">
      {sentences(lines)}
    </p>
  ) : null;
}

function termLines(v: MakerVaultView): ReactNode[] {
  const lines: ReactNode[] = [];
  if (v.debtDai != null && v.debtDai <= 0) lines.push(positionNodes("no_debt"));
  const cap = v.priceCap;
  if (cap?.oracleUsd != null)
    lines.push(
      positionNodes(capBinds(v) ? "cap_binds" : "cap_under", {
        coll_symbol: v.collateralSymbol,
        cap_usd: usdPrice(cap.capUsd),
        oracle_usd: usdPrice(cap.oracleUsd),
      }),
    );
  const ceiling = makerVaultCeiling(v);
  if (ceiling) lines.push(positionNodes("ceiling_bound", { ceiling }));
  // The debt less what was drawn since the vault last owed nothing
  // (lib/makerdao/vault-history.tsx).
  const fee = owes(v) && v.drawnDai != null ? (v.debtDai as number) - v.drawnDai : 0;
  if (fee > 0.005) lines.push(positionNodes("fee_split", { fee: dai2(fee), debt_symbol: ilkDebtSymbol(v.ilk) }));
  const ls = v.lockstake;
  if (v.lse && ls?.farm && ls.voteDelegate)
    lines.push(
      positionNodes("lockstake", {
        farm: <LinkedAddress address={ls.farm} />,
        delegate: <LinkedAddress address={ls.voteDelegate} />,
      }),
    );
  if (v.lse && ls && ls.exitFee > 0)
    lines.push(positionNodes("exit_fee", { exit_fee: `${(ls.exitFee * 100).toFixed(2)}%` }));
  return lines;
}

/** The vault under its minimum, the minimum moved since its newest event
 *  (`matThen`, the ratio then; null where unread) and its collateral type's
 *  auctions switched off, on an open vault the chain read states; and
 *  collateral an auction returned that no row put back into the vault
 *  (`waiting`, an amount). Null where none holds. A vault that owes nothing has
 *  the last two alone. */
export function makerVaultNotice(v: MakerVaultView, matThen: number | null, waiting = 0): ReactNode | null {
  const lines: ReactNode[] = isLive(v) ? riskLines(v, matThen) : [];
  if (waiting > 0)
    lines.push(
      positionNodes("returned_waiting", {
        returned: <AmountText value={waiting} />,
        coll_symbol: v.collateralSymbol,
      }),
    );
  return lines.length > 0 ? (
    <div
      className="notice-caution flex items-start gap-2 p-3 text-caution-700 dark:text-caution-400"
      data-maker-vault-notice=""
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 text-sm leading-relaxed">{sentences(lines)}</p>
    </div>
  ) : null;
}

function riskLines(v: MakerVaultView, matThen: number | null): ReactNode[] {
  const lines: ReactNode[] = [];
  const off = auctionsSwitchedOff(v.auction);
  const coll = makerVaultCollateralUsd(v);
  const ratio = coll && owes(v) ? coll.usd / (v.debtDai as number) : null;
  const mat = v.matRatio ?? null;
  const below = ratio != null && mat != null && ratio < mat;
  if (below) {
    const debt = `${formatNumber(v.debtDai as number)} ${ilkDebtSymbol(v.ilk)}`;
    const shown = <Prov info={collateralRatioProv(formatUsd(coll?.usd ?? 0), debt)}>{(ratio * 100).toFixed(0)}%</Prov>;
    lines.push(
      off
        ? positionNodes("ratio_below_off", { ratio: shown, mat: matPct(mat), ilk: v.ilk })
        : positionNodes("ratio_below", { ratio: shown, mat: matPct(mat) }),
    );
  }
  if (owes(v) && matThen != null && mat != null && v.atBlock != null && Math.abs(matThen - mat) > 1e-9)
    lines.push(positionNodes("mat_moved", { mat_then: matPct(matThen), mat: matPct(mat) }));
  if (off && !below) lines.push(positionNodes("auctions_off", { ilk: v.ilk }));
  // Under the minimum with auctions off: what a sale would need.
  if (off && below) lines.push(...auctionsOffSteps(v.ilk, v.collateralSymbol, capBinds(v)));
  return lines;
}
