// The browser entry count-note.test.mjs bundles: the timeline's filter row in
// the page's docked strip, over the Lifetime flows panel and the list, or in a
// timeline with no pane (`?free`). Its late read fails, is asked for again, and
// answers. `?set`: a filter is set, so Reset stands before the count.
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { EventPaneRoot, PaneStrip, useEventPaneState } from "@/components/shared/event-pane";
import { TimelineToolbar } from "@/components/shared/timeline-toolbar";
import { EmodeReadLine } from "@/components/protocol/aave-v3/emode-read-line";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { Case, createFlowFocusStore } from "./lifetime-flows-panel.cases";

const how = (window as unknown as { how: { free?: boolean; set?: boolean } }).how;
const store = createFlowFocusStore();
const EVENTS = Array.from({ length: 1200 }, (_, i) => ({
  id: `e${i}`,
  timestamp: 1_700_000_000 + i * 3600,
  blockNumber: i,
  txHash: `0x${i}`,
  wallet: "0x1",
  actionType: "supply",
  actionLabel: "Supply",
  flows: [],
}));

function InStrip({ children }: { children: ReactNode }) {
  const slot = useEventPaneState((s) => s.slots.filters);
  return slot ? createPortal(children, slot) : null;
}

function Page() {
  const [read, setRead] = useState<"none" | "reading" | "failed" | "done">("none");
  const [rows, setRows] = useState(3);
  const tl = useTimelineEvents(EVENTS as never, { storageKey: "t", protocolKey: "spark" } as never);
  const { setDateRange } = tl;
  Object.assign(window, { set: setRead, rows: setRows });
  useEffect(() => {
    if (how.set) setDateRange([1_700_000_000, 1_700_400_000]);
  }, [setDateRange]);
  const toolbar = (
    <TimelineToolbar
      tl={tl}
      displayItems={[{ key: "syncTimeline", label: "Sync timeline" }]}
      oneRow={!how.free}
      countNote={read !== "none" && <EmodeReadLine read={read} rows={rows} ask={() => setRead("reading")} />}
    />
  );
  const list = <div id="list">The list</div>;
  if (how.free)
    return (
      <main className="px-4">
        <div id="strip">{toolbar}</div>
        <div id="under">{list}</div>
      </main>
    );
  return (
    <main className="px-4">
      <EventPaneRoot>
        <PaneStrip>
          <div id="under">
            <Case name="chart, keyed" store={store} />
          </div>
        </PaneStrip>
        <InStrip>{toolbar}</InStrip>
        {list}
      </EventPaneRoot>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
