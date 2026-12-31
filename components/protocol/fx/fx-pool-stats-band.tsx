"use client";

// f(x) listing header band — one quiet tile per pool with the pool-wide
// SETTLED aggregates: open/ever position counts, total collateral (normalized
// units + oracle USD) and total fxUSD debt, footnoted with the blocks the
// numbers were read at. These are the sweep's pool-level getTotalRawColls /
// getTotalRawDebts views — the same settled lane as every per-position value,
// never event arithmetic. Values stay in the muted foreground tone (no
// opinionated color); the band renders nothing when stats haven't arrived
// (pre-sweep or fetch failure) so the listing never blocks on it.

import { Stat } from "@/components/shared/stat";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { fxCollateralUsd } from "@/lib/fx/usd-receipt";
import { FX_POOL_NOTES } from "@/lib/fx/receipt-notes";
import { poolReadProv } from "@/lib/fx/system-provenance";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { formatUsd } from "@/lib/shared/format-event";
import { priceText } from "@/lib/shared/shown-usd";
import type { FxPoolStatsSummary } from "@/lib/sources/api/fx-stats";
import { formatCompactTitled } from "@/lib/shared/format-compact";
import { printCount } from "@/lib/shared/plural";

export function FxPoolStatsBand({ pools }: { pools: FxPoolStatsSummary[] }) {
  const registry = useReceiptRegistry();
  if (pools.length === 0) return null;
  return (
    <ProvReceiptsScope registry={registry}>
      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        {pools.map((p) => {
          const coll = p.totalColls != null ? formatCompactTitled(p.totalColls) : null;
          const debt = p.totalDebts != null ? formatCompactTitled(p.totalDebts) : null;
          const price = p.oraclePriceUsd;
          // At the same stored price as the rows'.
          const collUsd =
            price != null && p.oraclePriceBlock != null
              ? fxCollateralUsd({
                  what: `The ${p.poolSymbol} pool's collateral in USD`,
                  words: FX_POOL_NOTES.collateralUsdRead,
                  pool: p.pool,
                  colls: p.totalColls,
                  amountNote: `the pool's getTotalRawColls, in ${p.normalizedSymbol}${p.settledBlock != null ? ` at block ${Number(p.settledBlock).toLocaleString("en-US")}` : ""}`,
                  collsBlock: p.settledBlock != null ? Number(p.settledBlock) : null,
                  price,
                  priceNote: `the pool oracle's price in the pool's last position event, at block ${Number(p.oraclePriceBlock).toLocaleString("en-US")}`,
                  priceBlock: Number(p.oraclePriceBlock),
                })
              : null;
          return (
            <div key={p.pool} className="rounded-xl bg-raised px-4 py-3">
              <div className="flex items-center gap-2">
                <TokenChipIcon symbol={p.poolSymbol} size={20} filterable={false} />
                <span className="text-sm font-semibold">{p.poolSymbol} pool</span>
                {price != null && (
                  <span
                    className="ml-auto text-xs tabular-nums text-rb-500"
                    data-anatomy="N4.1·fx"
                    title={
                      p.oraclePriceBlock != null
                        ? `The pool oracle's price per ${p.normalizedSymbol} in the pool's last position event, at block ${Number(p.oraclePriceBlock).toLocaleString("en-US")}`
                        : `Not complete: the pool oracle's price per ${p.normalizedSymbol}, at a block this read does not name`
                    }
                  >
                    {p.normalizedSymbol} <Prov info={poolReadProv("price", p)}>{priceText(price)}</Prov>
                    {p.oraclePriceBlock != null ? ` @ ${Number(p.oraclePriceBlock).toLocaleString("en-US")}` : "*"}
                  </span>
                )}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3">
                <Stat
                  size="prominent"
                  label="Open positions"
                  note={p.positionsEver != null ? `of ${printCount(p.positionsEver)} ever` : undefined}
                >
                  {p.positionsOpen != null ? (
                    <Prov info={poolReadProv("open", p)}>{printCount(p.positionsOpen)}</Prov>
                  ) : (
                    "—"
                  )}
                </Stat>
                <Stat
                  size="prominent"
                  label="Collateral"
                  note={collUsd != null ? <Prov info={collUsd.prov}>{formatUsd(collUsd.usd)}</Prov> : undefined}
                >
                  {coll ? (
                    <Prov info={poolReadProv("collateral", p)}>
                      <span title={coll.title}>{`${coll.display} ${p.normalizedSymbol}`}</span>
                    </Prov>
                  ) : (
                    "—"
                  )}
                </Stat>
                <Stat
                  size="prominent"
                  label="Debt"
                  note={
                    p.settledBlock != null ? (
                      <span title="Pool totals are the contract's settled views, read at this block">
                        settled @ {p.settledBlock}
                      </span>
                    ) : undefined
                  }
                >
                  {debt ? (
                    <Prov info={poolReadProv("debt", p)}>
                      <span title={debt.title}>{`${debt.display} fxUSD`}</span>
                    </Prov>
                  ) : (
                    "—"
                  )}
                </Stat>
              </div>
            </div>
          );
        })}
      </div>
    </ProvReceiptsScope>
  );
}
