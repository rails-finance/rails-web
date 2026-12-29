// The browser entry filter-count.test.mjs bundles: a listing's filter row with two
// filters set, on one line and on two, and a timeline's with one.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ListToolbar } from "@/components/shared/filter-bar/list-toolbar";
import { TimelineToolbar } from "@/components/shared/timeline-toolbar";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { FLUID_LIST_DEFAULTS, FLUID_SORT_OPTIONS, fluidListDimensions } from "@/lib/fluid/list-filter-dimensions";

const EVENTS = Array.from({ length: 40 }, (_, i) => ({
  id: `e${i}`,
  timestamp: 1_700_000_000 + i * 36_000,
  blockNumber: i,
  txHash: `0x${i}`,
  wallet: "0x1",
  actionType: i % 2 ? "borrow" : "supply",
  actionLabel: i % 2 ? "Borrow" : "Supply",
  flows: [],
}));

function Listing({ oneLine }: { oneLine: boolean }) {
  const [filters, setFilters] = useState({ ...FLUID_LIST_DEFAULTS, supplying: ["WETH"], vaultKind: ["t1"] });
  return (
    <ListToolbar
      dimensions={fluidListDimensions(filters)}
      filters={filters}
      onChange={setFilters}
      sortOptions={FLUID_SORT_OPTIONS}
      oneLine={oneLine}
    />
  );
}

function Timeline() {
  const tl = useTimelineEvents(EVENTS as never, { storageKey: "t", protocolKey: "spark" } as never);
  const { toggleHiddenAction } = tl;
  useEffect(() => toggleHiddenAction("borrow"), [toggleHiddenAction]);
  return <TimelineToolbar tl={tl} displayItems={[]} />;
}

createRoot(document.getElementById("root")!).render(
  <main className="flex flex-col gap-6 px-4 pt-6">
    <section data-case="one line">
      <Listing oneLine />
    </section>
    <section data-case="two lines">
      <Listing oneLine={false} />
    </section>
    <section data-case="timeline">
      <Timeline />
    </section>
  </main>,
);
