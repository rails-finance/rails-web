// A Lido Lend position → its share card's model: the position page's own
// read (loadLidoLendPosition, the index's rows) and no other. Token amounts
// only: Lido Lend states no USD.

import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { shortSubject } from "@/lib/shared/page-metadata";
import { formatCompact } from "@/lib/shared/format-compact";
import type { PositionCardModel } from "@/lib/share/position-card";
import type { LidoLendPositionSummary } from "./rows";
import type { LidoLendMarket } from "./deployment";

const STATUS_WORD: Record<LidoLendPositionSummary["status"], string> = {
  open: "Open",
  closed: "Closed",
  liquidated: "Liquidated",
  settled: "Settled",
};

export function lidoLendShareCardModel(p: LidoLendPositionSummary | null, m: LidoLendMarket): PositionCardModel | null {
  if (!p) return null;
  const stats: PositionCardModel["stats"] = [];
  const b = p.borrow;
  if (b && b.collateral.n > 0)
    stats.push({ label: CARD_VOCAB.collateral, value: `${formatCompact(b.collateral.n)} ${m.collateral.symbol}` });
  if (b?.debt && b.debt.n > 0)
    stats.push({ label: CARD_VOCAB.debt, value: `${formatCompact(b.debt.n)} ${m.loan.symbol}` });
  if (p.lend?.supplied && p.lend.supplied.n > 0)
    stats.push({ label: "Supplied", value: `${formatCompact(p.lend.supplied.n)} ${m.loan.symbol}` });
  if (p.vault && p.vault.shares.n > 0 && stats.length < 3)
    stats.push({ label: "Vault shares", value: formatCompact(p.vault.shares.n) });
  return {
    session: "lido-lend",
    subject: shortSubject(p.account),
    market: m.label,
    status: STATUS_WORD[p.status],
    stats: stats.slice(0, 3),
    asOf: new Date(),
  };
}
