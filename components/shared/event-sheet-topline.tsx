"use client";

// Figures' Overview in the position page's pane: the position after the event,
// drawn with the parts of the page's overview (first-view/first-view.tsx) from
// the event's sheet: each side's total, and the figures the family leads with (`EventSheet.topline`).

import { StatPending, type EventSheet, type SheetFigure, type SheetSide } from "@/components/shared/event-sheet";
import { ChangeSwapValue } from "@/components/shared/change-swap-value";
import { Figure, Headline } from "@/components/shared/first-view/first-view";
import { useFlowMark } from "@/components/shared/flow-focus-context";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import { OldPriceLabel } from "@/components/shared/flow-old-price";
import { Prov } from "@/components/shared/provenance";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import { signedCents } from "@/lib/shared/sheet-usd-rows";

const NAME = { collateral: "Collateral", debt: "Debt" };
const MAX_FIGURES = 2;

const Fig = ({ f }: { f: SheetFigure }) =>
  f.info ? (
    <Prov info={f.info} value={f.value ?? (f.cents != null ? signedCents(f.cents) : undefined)} symbol={f.symbol}>
      {f.text}
    </Prov>
  ) : (
    <>{f.text}</>
  );

/** A side's total: its one asset's amount over its dollars, or its dollars
 *  alone where it holds several. */
function SideHeadline({ s }: { s: SheetSide }) {
  const markOf = useFlowMark();
  const usd = "none" in s.total ? null : s.total;
  const icons = s.totalAmount?.symbol ? [s.totalAmount.symbol] : s.icons;
  return (
    <Headline
      small
      headline={{
        hook: s.id ?? s.side,
        label: s.name ?? NAME[s.side],
        tip: s.totalTip,
        value: s.totalAmount ? (
          <Fig f={s.totalAmount} />
        ) : usd ? (
          <Fig f={usd} />
        ) : (
          <span className="text-base font-normal text-rb-500">{("none" in s.total && s.total.none) || "—"}</span>
        ),
        assets:
          icons.length > 0 ? (
            <InlineAssetCluster
              assets={icons.map((symbol) => {
                const address = s.totalAmount?.address ?? s.iconAddresses?.[symbol];
                return address ? { symbol, address } : markOf(symbol);
              })}
              size={22}
              overlap={7}
              max={4}
            />
          ) : undefined,
        usd: s.totalAmount && usd ? <Fig f={usd} /> : null,
        below: s.oldPrice ? <OldPriceLabel note={s.oldPrice} /> : undefined,
      }}
    />
  );
}

export function SheetTopline({ sheet }: { sheet: EventSheet }) {
  const figures = (
    sheet.topline?.figures ?? sheet.panels.flatMap((p) => p.rows.filter((r) => r.key !== "collateral-can-fall"))
  ).slice(0, MAX_FIGURES);
  // A side's second panel (Liquity V1's reserve, held in the debt) is on its tab.
  const sides = sheet.sides.filter((s, i) => sheet.sides.findIndex((o) => o.side === s.side) === i);
  return (
    <div className="space-y-6 pt-1" data-sheet-topline="">
      {/* Two to a line; a side whose amount is wider than half takes its own. */}
      <div className="flex flex-wrap items-start gap-x-6 gap-y-6">
        {sides.map((s) => (
          <div key={s.id ?? s.side} className="grow basis-[calc(50%-0.75rem)]">
            <SideHeadline s={s} />
          </div>
        ))}
      </div>
      {figures.length > 0 && (
        <div className="grid grid-cols-2 gap-x-6 gap-y-6">
          {figures.map((r) => (
            <Figure
              topline
              key={r.key}
              figure={{
                label: typeof r.label === "string" ? r.label : r.key,
                tip: r.tip,
                value:
                  "pending" in r.value ? (
                    <StatPending />
                  ) : "none" in r.value ? (
                    <span className="text-rb-500">{r.value.none}</span>
                  ) : (
                    <ChangeSwapValue
                      level={r.value}
                      change={r.change}
                      name={typeof r.label === "string" ? r.label : r.key}
                      className={r.tone}
                    />
                  ),
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** The overview before its figures land, each line at the loaded line's height. */
export function ToplineSkeleton() {
  const bar = (w: string) => <SkeletonBar width={w} wait={false} />;
  const cell = (key: number, head: string, line: string) => (
    <div key={key}>
      <div className="flex h-5 items-center">{bar("4rem")}</div>
      <div className={`flex items-center ${head}`}>{bar(line)}</div>
    </div>
  );
  return (
    <div className="skel-wait space-y-6 px-5 py-3" aria-busy="true" data-sheet-skeleton="">
      <div className="grid grid-cols-2 gap-x-6">{[0, 1].map((i) => cell(i, "h-14", "7rem"))}</div>
      <div className="grid grid-cols-2 gap-6">{[0, 1].map((i) => cell(i, "h-7", "4rem"))}</div>
      <span className="sr-only">Reading the position at this block</span>
    </div>
  );
}
