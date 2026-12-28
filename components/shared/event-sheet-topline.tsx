"use client";

// Figures' Overview in the position page's pane: the position after the event,
// drawn with the parts of the page's overview (first-view/first-view.tsx) from
// the event's sheet: each side's total, and the figures the family leads with (`EventSheet.topline`).

import {
  SheetFig,
  StatPending,
  type EventSheet,
  type SheetFigure,
  type SheetRow,
  type SheetSide,
} from "@/components/shared/event-sheet";
import { ChangeSwapValue } from "@/components/shared/change-swap-value";
import { Figure, Headline, Tipped } from "@/components/shared/first-view/first-view";
import { useFlowMark } from "@/components/shared/flow-focus-context";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import { tipWithout } from "@/components/shared/partial-total";
import { OldPriceLabel } from "@/components/shared/flow-old-price";
import { Prov } from "@/components/shared/provenance";
import { NO_FIGURE } from "@/lib/shared/flows-sum";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import { INK } from "@/lib/shared/ui-grammar";

const NAME = { collateral: "Collateral", debt: "Debt" };
const MAX_FIGURES = 2;
const MAX_ASSETS = 4;

/** The assets a side holds, each with its amount: what stands in a side's
 *  total's place where the total is not read. */
function AssetAmounts({ s, held }: { s: SheetSide; held: SheetRow[] }) {
  const markOf = useFlowMark();
  const more = held.length - MAX_ASSETS;
  return (
    <span className="mt-1 flex flex-col gap-1.5" data-topline-assets="">
      {held.slice(0, MAX_ASSETS).map((r) => {
        const { symbol, address } = r.amount!;
        const at = address ?? (symbol ? s.iconAddresses?.[symbol] : undefined);
        return (
          <span key={r.key} className="flex items-center gap-x-2 text-lg font-semibold tabular-nums text-foreground">
            <SheetFig f={r.amount!} />
            {symbol && <InlineAssetCluster assets={[at ? { symbol, address: at } : markOf(symbol)]} size={18} />}
          </span>
        );
      })}
      {more > 0 && (
        <span className="text-xs text-rb-500" data-prov-exempt="">
          {more} more under {NAME[s.side]}
        </span>
      )}
    </span>
  );
}

/** A side's total: its one asset's amount over its dollars, or its dollars
 *  alone where it holds several. Where the dollars are not read, its amounts,
 *  and the sheet's words for that. */
function SideHeadline({ s }: { s: SheetSide }) {
  const markOf = useFlowMark();
  const usd = "none" in s.total ? null : s.total;
  const none = "none" in s.total ? s.total.none : "";
  // A group's list holds each event's move too, and a balance not known is
  // what the total's "—" says.
  const held =
    s.totalAmount || usd || s.movedOnly
      ? []
      : (s.assets ?? []).filter((r) => r.amount && !r.moved && r.amount.text !== NO_FIGURE);
  if (held.length > 0)
    return (
      <div data-topline-headline={s.id ?? s.side}>
        <div className={`text-sm ${INK.body}`}>
          <Tipped tip={s.totalTip} label={s.name ?? NAME[s.side]}>
            {s.name ?? NAME[s.side]}
          </Tipped>
        </div>
        <AssetAmounts s={s} held={held} />
        {none && <div className="mt-1.5 text-xs text-rb-500">{none}</div>}
      </div>
    );
  const icons = s.totalAmount?.symbol ? [s.totalAmount.symbol] : s.icons;
  return (
    <Headline
      small
      headline={{
        hook: s.id ?? s.side,
        label: s.name ?? NAME[s.side],
        tip: tipWithout(s.totalTip, s.total),
        value: s.totalAmount ? (
          <SheetFig f={s.totalAmount} />
        ) : usd ? (
          <SheetFig f={usd} />
        ) : (
          <span className="text-base font-normal text-rb-500">{none || "—"}</span>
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
        usd: s.totalAmount && usd ? <SheetFig f={usd} /> : null,
        below: s.oldPrice ? <OldPriceLabel note={s.oldPrice} /> : s.totalAmount && none ? none : undefined,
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
          <div key={s.id ?? s.side} className="max-w-full grow basis-[calc(50%-0.75rem)]">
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
                tip: ("why" in r.value && r.value.why) || r.tip,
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
