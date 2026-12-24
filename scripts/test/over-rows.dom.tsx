// The browser entry over-rows.test.mjs bundles: a list beside its pane, whose
// late read fails, is asked for again, and answers.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { OverRows } from "@/components/shared/over-rows";
import { EmodeReadLine } from "@/components/protocol/aave-v3/emode-read-line";

function Page() {
  const [read, setRead] = useState<"none" | "reading" | "failed" | "done">("none");
  Object.assign(window, { set: setRead });
  return (
    <div data-pane-list="">
      <div id="card" style={{ height: 300 }}>
        The card
      </div>
      <div className="relative flex flex-col" data-spine-list="">
        {read !== "none" && (
          <OverRows>
            <EmodeReadLine read={read} rows={3} ask={() => setRead("reading")} />
          </OverRows>
        )}
        {Array.from({ length: 60 }, (_, i) => (
          <div key={i} id={`r${i}`} style={{ height: 60 }}>
            Row {i}
          </div>
        ))}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
