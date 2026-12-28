// The browser entry near-rows-count.test.mjs bundles: 300 rows drawn near the
// window, with the count the timeline's root is given.
import { createElement as h, useCallback, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { NearRows, type NearRow, type NearRowsHandle } from "@/components/shared/near-rows";

function Page() {
  const root = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(true);
  const [upTo, setUpTo] = useState(300);
  const near = useRef<NearRowsHandle>(null);
  (window as unknown as { first: () => number }).first = () => near.current!.first();
  const row = useCallback(
    (i: number): NearRow => ({
      key: `r${i}`,
      at: 1000 - i,
      kind: "event",
      words: `row ${i}`,
      over: null,
      under: null,
      draw: () => h("div", { id: `r${i}`, "data-event-number": 300 - i, style: { height: 64 } }, `row ${i}`),
      find: () => document.getElementById(`r${i}`),
    }),
    [],
  );
  const onCount = useCallback((n: number) => root.current?.setAttribute("data-timeline-rows-drawn", String(n)), []);
  return h(
    "div",
    { ref: root, id: "list", "data-timeline-rows-drawn": on ? undefined : 300 },
    h("button", { onClick: () => setOn(false) }, "all"),
    h("button", { onClick: () => (setOn(false), setUpTo(50)) }, "fifty"),
    h("div", { "data-spine-list": "" }, h(NearRows, { count: 300, row, on, upTo, handle: near, onCount })),
  );
}

createRoot(document.getElementById("root")!).render(h(Page));
