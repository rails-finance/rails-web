"use client";

// Figures' Overview in the position page's pane: the position after the event,
// drawn with the parts of the page's overview (first-view/first-view.tsx) from
// the event's sheet: each side's total, the two sides on one scale, and the
// figures the family leads with (`EventSheet.topline`).

import type { EventSheet, SheetFigure, SheetSide } from "@/components/shared/event-sheet";
import { ChangeSwapValue } from "@/components/shared/change-swap-value";
import { Figure, Glance, Headline } from "@/components/shared/first-view/first-view";
import { glanceShare } from "@/components/shared/first-view/slots";
import { useFlowMark } from "@/components/shared/flow-focus-context";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import { Prov } from "@/components/shared/provenance";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import { signedCents } from "@/lib/shared/sheet-usd-rows";

const NAME = { collateral: "Collateral", debt: "Debt" };
const MAX_FIGURES = 4;

const Fig = ({ f }: { f: SheetFigure }) =>
  f.info ? (
    <Prov info={f.info} value={f.value ?? (f.cents != null ? signedCents(f.cents) : undefined)} symbol={f.symbol}>
      {f.text}
    </Prov>
  ) : (
    <>{f.text}</>
  );

const centsOf = (s: SheetSide) => ("none" in s.total ? null : (s.total.cents ?? null));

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
      }}
    />
  );
}

export function SheetTopline({ sheet }: { sheet: EventSheet }) {
  const main = (side: SheetSide["side"]) => sheet.sides.find((s) => s.side === side && !s.id);
  const [coll, debt] = [main("collateral"), main("debt")];
  // With neither side worth a figure there is no scale to draw.
  const scaled = coll && debt && (centsOf(coll) != null || centsOf(debt) != null);
  const figures = (sheet.topline?.figures ?? sheet.panels.flatMap((p) => p.rows)).slice(0, MAX_FIGURES);
  return (
    <div className="space-y-8 pt-1" data-sheet-topline="">
      <div className="grid grid-cols-2 items-start gap-x-6 gap-y-6">
        {sheet.sides.map((s) => (
          <SideHeadline key={s.id ?? s.side} s={s} />
        ))}
      </div>
      {scaled && (
        <Glance
          glance={{
            label: "At a glance",
            ...glanceShare(centsOf(coll), centsOf(debt)),
            mark: sheet.topline?.mark ?? null,
          }}
        />
      )}
      {figures.length > 0 && (
        <div className="grid grid-cols-2 gap-x-6 gap-y-6">
          {figures.map((r) => (
            <Figure
              key={r.key}
              figure={{
                label: typeof r.label === "string" ? r.label : r.key,
                tip: r.tip,
                value:
                  "none" in r.value ? (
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
    <div className="skel-wait space-y-8 px-5 py-3" aria-busy="true" data-sheet-skeleton="">
      <div className="grid grid-cols-2 gap-x-6">{[0, 1].map((i) => cell(i, "h-14", "7rem"))}</div>
      <div>
        <div className="flex h-5 items-center">{bar("5rem")}</div>
        <div className="mt-3 h-[1.875rem] rounded-sm bg-rb-100 dark:bg-rb-800/60" />
      </div>
      <div className="grid grid-cols-2 gap-6">{[0, 1, 2, 3].map((i) => cell(i, "h-7", "4rem"))}</div>
      <span className="sr-only">Reading the position at this block</span>
    </div>
  );
}
