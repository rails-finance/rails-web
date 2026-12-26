// The browser entry count-strip.test.mjs bundles: the timeline's filter row in the
// page's docked strip, its count with words after it (`detail`) or a filter set.
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { EventPaneRoot, PaneStrip, useEventPaneState } from "@/components/shared/event-pane";
import { TimelineToolbar } from "@/components/shared/timeline-toolbar";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { Case, createFlowFocusStore } from "./lifetime-flows-panel.cases";

const how = (
  window as unknown as {
    how: {
      count?: number;
      chart?: boolean;
      detail?: string;
      set?: boolean;
      loaded?: boolean;
      part?: boolean;
      read?: boolean;
    };
  }
).how;
const store = createFlowFocusStore();
const EVENTS = Array.from({ length: how.count ?? 1200 }, (_, i) => ({
  id: `e${i}`,
  timestamp: 1_700_000_000 + i * 36_000,
  blockNumber: i,
  txHash: `0x${i}`,
  wallet: "0x1",
  actionType: i % 2 ? "borrow" : "supply",
  actionLabel: i % 2 ? "Borrow" : "Supply",
  flows: [],
  ...(how.read ? { context: { protocol: "spark", data: { reserveSymbol: i % 2 ? "USDC" : "WETH" } } } : {}),
}));

const OPENING = {
  cutoffBlock: 1,
  totalEvents: 2200,
  firstTimestamp: 1_600_000_000,
  lastTimestamp: 1_699_000_000,
  firstBlock: 0,
  lastBlock: 0,
  byAction: [],
  byDay: [],
  byAsset: null,
  flows: [],
};

function InStrip({ children }: { children: ReactNode }) {
  const slot = useEventPaneState((s) => s.slots.filters);
  return slot ? createPortal(children, slot) : null;
}

function Page() {
  const opts = {
    storageKey: "t",
    protocolKey: "spark",
    ...(how.loaded ? { olderCount: 2200 } : {}),
    // The page holds the newest events and the opening balance the 2,200 before.
    ...(how.part ? { window: { state: "ready", cutoffBlock: 1, opening: OPENING } } : {}),
  };
  const all = useTimelineEvents(EVENTS as never, opts as never);
  // A history read in parts: its menus cover the events held.
  const tl = how.read ? { ...all, optionsHeldOnly: true } : all;
  const { setDateRange, setTimelineDates } = tl;
  useEffect(() => {
    if (how.chart) setTimelineDates("chart");
    if (how.set) setDateRange([1_700_000_000, 1_700_400_000]);
  }, [setDateRange, setTimelineDates]);
  return (
    <main className="px-4">
      <EventPaneRoot>
        <PaneStrip>
          <Case name="chart, keyed" store={store} />
        </PaneStrip>
        <InStrip>
          <TimelineToolbar
            tl={tl}
            oneRow
            displayItems={[{ key: "syncTimeline", label: "Sync timeline" }]}
            countDetail={how.detail}
          />
        </InStrip>
      </EventPaneRoot>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
