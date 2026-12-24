// The browser entry count-note.test.mjs bundles: the timeline's filter row as
// a docked strip holds it, over its list, whose late read fails, is asked for
// again, and answers.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { TimelineToolbar } from "@/components/shared/timeline-toolbar";
import { EmodeReadLine } from "@/components/protocol/aave-v3/emode-read-line";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";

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
function Page() {
  const [read, setRead] = useState<"none" | "reading" | "failed" | "done">("none");
  Object.assign(window, { set: setRead });
  const tl = useTimelineEvents(EVENTS as never, { storageKey: "t", protocolKey: "spark" } as never);
  return (
    <main className="px-4">
      <div id="strip" style={{ height: 56 }} className="flex flex-col justify-center">
        <TimelineToolbar
          tl={tl}
          displayItems={[{ key: "syncTimeline", label: "Sync timeline" }]}
          oneRow
          countNote={read !== "none" && <EmodeReadLine read={read} rows={Number(3)} ask={() => setRead("reading")} />}
        />
      </div>
      <div id="list">The list</div>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
