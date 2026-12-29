"use client";

// Cold-load placeholder for the chain-state listing column, in the loading
// grammar (skeleton-card.tsx): a stack of framed row placeholders, each with
// the lozenge (C20) and the card's frame, matching the real column's flex/gap
// at chain-truth-listing.tsx and sized from the measured `listing-row` height
// (remembered per route by useSkeletonSizes). Inside each frame the bars stand
// on the listing card's lines (position-card.tsx): the heading line (status
// tag, name, address; below md the address takes a second line and the chain
// glyph a third), then two headlines on the open grid's columns, each a label,
// a figure and its USD line, and the counters at the bottom right. Offsets
// measured on settled Compound V3, Aave V3 and Liquity V2 listings, 24 Nov
// 2026, at 1440 and 390. No filter row: the shell above draws that.
// `table`: the rows of a listing drawn as one table (`table`), a hairline
// under each. Heights measured on the settled Aave V3 table, 22 Dec 2026: 48px
// from xl, 61px from lg, 88px as a card below it. `table="scroll"`: under
// sm the 36px heading row and 44px rows of the table that scrolls sideways there.

import { SkeletonBar, SkeletonBlock } from "@/components/shared/skeleton-card";
import { LozengeRow } from "@/components/shared/detail-body-skeleton";
import { useSkeletonSizes } from "@/hooks/useSkeletonSizes";

const ROWS = 4;

/** One headline: the label (16px line), the figure (32px below sm, 36px
 *  from sm) and its USD line, as PositionCardRow draws them. */
const HEAD = (
  <div className="flex flex-col">
    <SkeletonBar width={56} height={16} wait={false} />
    <SkeletonBar width="40%" figure height={36} wait={false} className="mt-2 max-sm:!h-8" />
    <SkeletonBar width="28%" height={16} wait={false} className="mt-0.5" />
  </div>
);

const ROW_BARS = (
  <div className="relative h-full">
    <div className="flex flex-col gap-1.5 max-md:h-[66px]">
      <div className="flex h-5 items-center gap-2">
        <SkeletonBar width={51} wait={false} />
        <SkeletonBar width={56} wait={false} />
        <SkeletonBar width={80} height={20} wait={false} className="max-md:hidden" />
      </div>
      <SkeletonBar width={80} height={16} wait={false} className="md:hidden" />
    </div>
    {/* The open grid's columns (OPEN_GRID): two cells of four from lg. */}
    <div className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-4">
      {HEAD}
      {HEAD}
    </div>
    <div className="absolute bottom-0 right-0 flex h-4 items-center gap-2">
      <SkeletonBar width={52} wait={false} />
      <SkeletonBar width={20} wait={false} />
    </div>
  </div>
);

const TABLE_ROWS = 12;

/** The columns of the positions table at 1280 (components/shared/positions-table.tsx). */
const TABLE_COLUMNS = "lg:grid lg:grid-cols-[22%_26%_25%_1fr] lg:items-center lg:px-3";

const TABLE_HEAD = (
  <div className={`hidden h-9 ${TABLE_COLUMNS}`}>
    {[52, 50, 32].map((w) => (
      <SkeletonBar key={w} width={w} wait={false} />
    ))}
    <span className="flex justify-between">
      <SkeletonBar width={38} wait={false} />
      <SkeletonBar width={68} wait={false} />
    </span>
  </div>
);

const TABLE_ROW = (
  <div className={`h-[88px] border-b border-[var(--edge-row-line)] lg:h-[61px] xl:h-12 ${TABLE_COLUMNS}`}>
    <span className="flex items-center justify-between max-lg:h-10">
      <SkeletonBar width={150} wait={false} />
      <span className="lg:hidden">
        <SkeletonBar width={48} wait={false} />
      </span>
    </span>
    <span className="grid grid-cols-2 items-center max-lg:h-10 lg:contents">
      <SkeletonBar width={120} wait={false} />
      <SkeletonBar width={90} wait={false} />
    </span>
    <span className="flex justify-between max-lg:hidden">
      <SkeletonBar width={48} wait={false} />
      <SkeletonBar width={72} wait={false} />
    </span>
  </div>
);

/** The table that scrolls sideways, under sm (positions-table-phone.tsx). */
const PHONE_COLUMNS =
  "-mx-4 grid h-11 grid-cols-[140px_58px_100px_76px_84px] items-center overflow-hidden border-b border-[var(--timeline-row)] pl-4";
const PHONE_CELL = (icon: number, width: number) => (
  <span className="flex items-center gap-1.5">
    <SkeletonBar width={icon} height={icon} wait={false} />
    {width > 0 && <SkeletonBar width={width} wait={false} />}
  </span>
);
const PHONE_TABLE = (
  <div className="sm:hidden">
    <div className={`${PHONE_COLUMNS} h-9! border-[var(--edge-row-line)]!`}>
      {[52, 34, 50, 26, 32].map((w) => (
        <SkeletonBar key={w} width={w} wait={false} />
      ))}
    </div>
    {Array.from({ length: TABLE_ROWS }, (_, i) => (
      <div key={i} className={PHONE_COLUMNS}>
        {PHONE_CELL(20, 84)}
        {PHONE_CELL(10, 0)}
        {PHONE_CELL(20, 40)}
        <SkeletonBar width={52} wait={false} />
        {PHONE_CELL(20, 40)}
      </div>
    ))}
  </div>
);

export function ChainTruthListLoadingSkeleton({ table = false }: { table?: boolean | "scroll" }) {
  const { sizes } = useSkeletonSizes();
  if (table)
    return (
      <div aria-busy="true" data-skel-placeholder="">
        {table === "scroll" && PHONE_TABLE}
        <div className={table === "scroll" ? "max-sm:hidden" : undefined}>
          {TABLE_HEAD}
          {Array.from({ length: TABLE_ROWS }, (_, i) => (
            <div key={i}>{TABLE_ROW}</div>
          ))}
        </div>
      </div>
    );
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      {Array.from({ length: ROWS }, (_, i) => (
        <LozengeRow key={i}>
          {/* The real body carries a 1px transparent border inside its frame. */}
          <SkeletonBlock height={sizes["listing-row"]} bars={ROW_BARS} className="border border-transparent" />
        </LozengeRow>
      ))}
    </div>
  );
}
