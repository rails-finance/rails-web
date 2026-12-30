"use client";

// The loading placeholders of the explorer tabs that draw sections and tables
// where a listing draws rows (ui-jobs 1306), in the loading grammar
// (skeleton-card.tsx): `TabLoading` takes the tab's path and draws that
// page's headings, cards and rows at the heights they settle to, so the page
// stands where its placeholder stood. A tab with no shape here is a listing of
// cards, whose placeholder is ListingRouteLoading's.
//
// Heights are of the settled pages at 390, 768 and 1440
// (scripts/test/tab-loading.test.mjs draws both and holds them together).

import { Suspense, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { SkeletonBar, SkeletonBlock } from "@/components/shared/skeleton-card";
import { useSkeletonSizes } from "@/hooks/useSkeletonSizes";

const bar = (width: number | string, height?: number) => <SkeletonBar width={width} height={height} wait={false} />;

/** A section's heading. */
const Heading = ({ width, className = "" }: { width: number; className?: string }) => (
  <div aria-hidden className={`skel-wait flex h-5 items-center ${className}`}>
    {bar(width)}
  </div>
);

/** A paragraph: as many 21px lines as `className`'s height holds. */
const Text = ({ className }: { className: string }) => (
  <div aria-hidden className={`skel-wait overflow-hidden ${className}`}>
    {["96%", "91%", "94%", "58%", "95%", "89%", "72%", "40%"].map((w, i) => (
      <div key={i} className="flex h-[21px] items-center">
        {bar(w)}
      </div>
    ))}
  </div>
);

const Card = ({ className }: { className: string }) => (
  <div
    aria-hidden
    data-skel-placeholder=""
    data-tab-card=""
    className={`skel-wait flex flex-col gap-4 overflow-hidden rounded-xl bg-raised px-4 py-4 ${className}`}
  >
    {bar(72)}
    <div className="grid grid-cols-2 gap-4">
      {[56, 64].map((w) => (
        <div key={w} className="flex flex-col gap-3">
          {bar(w)}
          <SkeletonBar width="60%" figure wait={false} />
        </div>
      ))}
    </div>
  </div>
);

const Cards = ({ grid, heights }: { grid: string; heights: string[] }) => (
  <div className={`mt-3 grid gap-3 ${grid}`}>
    {heights.map((h, i) => (
      <Card key={i} className={h} />
    ))}
  </div>
);

const ROWS = 10;

/** One stacked row's figures, each a label over a value, two to a line. */
const pairs = (n: number) => (
  <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-6">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="flex flex-col gap-3">
        {bar(48)}
        {bar(64)}
      </div>
    ))}
  </div>
);

/** A table that stacks below `from`: the heading row, then rows under their
 *  hairlines, `columns` wide of an icon and a name first. */
function Table({
  from,
  group,
  row,
  columns,
  stacked,
}: {
  from: "sm" | "lg";
  /** The height of the first group's row, on a table of groups. */
  group?: string;
  /** A row's heights, stacked and as a table row. */
  row: string;
  columns: string;
  /** A stacked row under its name. */
  stacked: ReactNode;
}) {
  const [grid, flat, tall] =
    from === "sm" ? ["sm:grid", "hidden sm:block", "sm:hidden"] : ["lg:grid", "hidden lg:block", "lg:hidden"];
  const n = columns.split("_").length;
  const line = `border-b border-[var(--edge-row-line)] ${from === "sm" ? "sm:border-[var(--timeline-row)]" : "lg:border-[var(--timeline-row)]"}`;
  return (
    <div aria-hidden data-skel-placeholder="" className="skel-wait">
      <div
        data-tab-head=""
        className={`hidden h-[34px] items-center px-3 ${grid}`}
        style={{ gridTemplateColumns: columns.replaceAll("_", " ") }}
      >
        {Array.from({ length: n }, (_, i) => (
          <span key={i}>{bar(i ? 44 : 64)}</span>
        ))}
      </div>
      {group && <div className={`flex items-center px-3 ${line} ${group}`}>{bar(140)}</div>}
      {Array.from({ length: ROWS }, (_, i) => (
        <div key={i} data-tab-row="" className={`${line} ${row}`}>
          <div className={`h-full items-center px-3 ${flat}`}>
            <div className="grid h-full items-center" style={{ gridTemplateColumns: columns.replaceAll("_", " ") }}>
              {Array.from({ length: n }, (_, c) => (
                <span key={c} className="flex items-center gap-2.5">
                  {c === 0 && <span className="size-7 shrink-0 rounded-full bg-[var(--edge-raised)]" />}
                  {bar(c ? 56 : 84)}
                </span>
              ))}
            </div>
          </div>
          <div className={`pt-4 ${tall}`}>
            <div className="flex items-center gap-2.5">
              <span className="size-7 shrink-0 rounded-full bg-[var(--edge-raised)]" />
              {bar(96)}
            </div>
            {stacked}
          </div>
        </div>
      ))}
    </div>
  );
}

/** An explorer's Assets page under its heading, which the page's Suspense fallback draws too. */
export function AssetsLoading() {
  return (
    <div aria-busy="true" data-protocol-assets-pending="">
      <Text className="mb-4 h-[91px] max-w-3xl sm:h-[46px]" />
      <div aria-hidden className="skel-wait mb-4 h-11 rounded-full bg-[var(--edge-raised)] sm:hidden" />
      <Table
        from="sm"
        row="h-[97px] sm:h-[60px]"
        columns="22%_14%_12%_14%_16%_1fr"
        stacked={
          <div className="mt-5 flex justify-between">
            {[72, 96].map((w) => (
              <span key={w}>{bar(w)}</span>
            ))}
          </div>
        }
      />
    </div>
  );
}

const MakerSystem = () => (
  <>
    <Heading width={76} />
    <Cards
      grid="lg:grid-cols-3"
      heights={[
        "h-[253px] sm:h-[199px] lg:h-[235px]",
        "h-[169px] sm:h-[151px] lg:h-[235px]",
        "h-[180px] sm:h-[144px] lg:h-[235px]",
      ]}
    />
    <Heading width={84} className="mt-8" />
    <Text className="mt-1.5 h-[63px] max-w-3xl sm:h-[42px]" />
    <Card className="mt-3 h-[287px] sm:h-[195px] lg:h-[157px]" />
    <Heading width={118} className="mt-8" />
    <Text className="mt-1.5 h-[106px] max-w-3xl sm:h-[63px]" />
    <Text className="mt-1.5 h-[127px] max-w-3xl sm:h-[63px]" />
    <Heading width={48} className="mt-2" />
    <Text className="mb-2 mt-1.5 h-[72px] max-w-3xl sm:h-9" />
    <Table from="sm" row="h-[258px] sm:h-[76px]" columns="30%_14%_34%_9%_1fr" stacked={pairs(4)} />
  </>
);

const LiquityV1System = () => (
  <>
    <Text className="-mt-4 h-[41px]" />
    <Heading width={76} className="mt-6" />
    <Cards
      grid="lg:grid-cols-3"
      heights={[
        "h-[260px] sm:h-[224px] lg:h-[270px]",
        "h-[288px] sm:h-[217px] lg:h-[270px]",
        "h-[226px] sm:h-[172px] lg:h-[270px]",
      ]}
    />
    <Heading width={82} className="mt-9" />
    <Text className="mt-3 h-[169px] max-w-3xl sm:h-[85px]" />
    <Text className="mt-2 h-[148px] max-w-3xl sm:h-[63px]" />
    <Card className="mt-3 h-[235px] sm:h-[152px] lg:h-[170px] lg:max-w-md" />
  </>
);

const FrankencoinSystem = () => (
  <>
    <Text className="-mt-4 h-[17px]" />
    <Heading width={76} className="mt-6" />
    <Cards
      grid="lg:grid-cols-3"
      heights={[
        "h-[296px] sm:h-[225px] lg:h-[273px]",
        "h-[273px] sm:h-[237px] lg:h-[273px]",
        "h-[244px] sm:h-[172px] lg:h-[273px]",
      ]}
    />
    <Heading width={150} className="mt-8" />
    <Cards grid="lg:grid-cols-2" heights={["h-[362px] sm:h-[230px]", "h-[262px] sm:h-[166px] lg:h-[230px]"]} />
  </>
);

const Branches = () => (
  <>
    <Text className="-mt-4 h-[17px]" />
    <Heading width={63} className="mt-6" />
    <Cards
      grid="sm:grid-cols-2 lg:grid-cols-3"
      // A card's figures wrap where its column is narrow, so its height falls twice as the page widens.
      heights={Array.from(
        { length: 5 },
        () =>
          "h-[284px] min-[26.25rem]:h-[250px] sm:h-[300px] min-[51.25rem]:h-[250px] lg:h-[300px] min-[73.75rem]:h-[250px]",
      )}
    />
    <Heading width={82} className="mt-9" />
    <Text className="mt-3 h-[169px] max-w-3xl sm:h-[85px]" />
    <Text className="mt-2 h-[169px] max-w-3xl sm:h-[106px] lg:h-[85px]" />
  </>
);

/** A roster's head: the read time, the figures and the explanation's button. */
const Head = ({ card }: { card: string }) => (
  <>
    <div aria-hidden className="skel-wait flex h-[46px] items-center justify-end">
      {bar(40)}
    </div>
    <Card className={card} />
    <div aria-hidden className="skel-wait flex h-[76px] pt-4">
      {bar(28)}
    </div>
  </>
);

const FluidVaults = () => (
  <>
    <Head card="h-[143px]" />
    <Heading width={92} />
    <Text className="mt-1 h-[63px] max-w-2xl sm:h-[42px]" />
    <div aria-hidden className="skel-wait mt-3 flex h-[33px] items-center gap-3 sm:h-7 lg:hidden">
      {bar(48)}
      {bar(120)}
    </div>
    <div className="mt-3">
      <Table
        from="lg"
        group="h-[58px] sm:h-[73px] lg:h-[56px]"
        row="h-[317px] lg:h-[68px]"
        columns="22%_10%_10%_10%_10%_30%_1fr"
        stacked={pairs(6)}
      />
    </div>
  </>
);

const MorphoMarkets = () => (
  <>
    <Head card="h-[126px]" />
    <Heading width={146} />
    <Text className="mt-1 h-[42px] max-w-2xl sm:h-[21px]" />
    {/* The first loan asset stands open. */}
    <div aria-hidden className="skel-wait mt-3 flex h-20 flex-col justify-center gap-3 sm:h-[61px]">
      {bar(132)}
      {bar(230)}
    </div>
    <Table from="sm" row="h-[240px] sm:h-[60px]" columns="24%_12%_14%_14%_12%_12%_1fr" stacked={pairs(6)} />
  </>
);

/** Frames of the heights the page holds while the browser reads. */
const Frames = ({ heights }: { heights: number[] }) => (
  <div className="space-y-2">
    {heights.map((h, i) => (
      <SkeletonBlock key={i} height={h} />
    ))}
  </div>
);
const OneMarket = () => {
  const { sizes } = useSkeletonSizes();
  return <SkeletonBlock height={sizes["page-table"]} />;
};

/** Aave V3's markets, or one of them under `?market=`. */
const AaveV3Overview = () => <Frames heights={[260, 260, 260]} />;
const AaveV3Asked = () => (useSearchParams().get("market") ? <OneMarket /> : <AaveV3Overview />);
const AaveV3Markets = () => (
  <Suspense fallback={<AaveV3Overview />}>
    <AaveV3Asked />
  </Suspense>
);

/** Each tab's shape by its path; an Assets tab is one shape on every explorer. */
const SHAPES: Record<string, () => ReactNode> = {
  "/ethereum/makerdao/system": MakerSystem,
  "/ethereum/liquity-v1/system": LiquityV1System,
  "/ethereum/frankencoin/system": FrankencoinSystem,
  "/ethereum/ebisu/branches": Branches,
  "/ethereum/asymmetry/branches": Branches,
  "/ethereum/fluid/vaults": FluidVaults,
  "/ethereum/morpho/markets": MorphoMarkets,
  "/ethereum/aave-v3/markets": AaveV3Markets,
  "/ethereum/aave-v4/markets": () => <Frames heights={[260]} />,
  "/ethereum/aave-v4/hubs": () => <Frames heights={[480]} />,
  "/ethereum/spark/markets": OneMarket,
  "/ethereum/lido-lend/markets": OneMarket,
};

/** The shape of the tab at `pathname`, or null where it lists cards. */
export function tabLoading(pathname: string | null): (() => ReactNode) | null {
  if (!pathname) return null;
  return SHAPES[pathname] ?? (pathname.endsWith("/assets") ? AssetsLoading : null);
}
