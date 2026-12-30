// The browser entry compound-v2-after.test.mjs bundles: the Chart tab's read
// after an event, on a Compound V2 page that opened on its days.
import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useCompoundV2ReadAfter } from "@/components/protocol/compound-v2/read-after";
import type { ReadAfter } from "@/components/shared/chart-after";
import { EventPaneRoot, useEventPane, type EventPane } from "@/components/shared/event-pane";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { CompoundV2Stretches } from "@/hooks/useCompoundV2Stretches";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

const focus = { model: null, events: [], read: "done" } as unknown as FlowFocusValue;
const events = new Map(["e1", "e2"].map((id) => [id, { id } as BaseActivityEvent]));
const asked: string[] = [];
let pane: EventPane | null = null;
let show: (id: string | null) => void = () => {};
let failAll: () => void = () => {};

const Chart = ({ after, id }: { after: ReadAfter; id: string | null }) => {
  const got = after.useRead(id ? events.get(id)! : null);
  return h("p", null, got ? ("why" in got ? got.why : got.status) : "waiting");
};

function Page() {
  const [id, setId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [pressed, setPressed] = useState<readonly string[]>([]);
  const [read] = useState(() => (e: BaseActivityEvent) => {
    asked.push(e.id);
    setPressed((was) => [...was, e.id]);
  });
  pane = useEventPane();
  show = setId;
  failAll = () => setFailed(true);
  const stretches: CompoundV2Stretches = {
    read,
    waitOf: () => undefined,
    asked: (e) => pressed.includes(e),
    at: () => (failed ? "failed" : "reading"),
  };
  return h(Chart, { after: useCompoundV2ReadAfter(null, focus, stretches), id });
}

(window as unknown as { t: unknown }).t = {
  mount: (at: string | null) => {
    if (at) window.history.replaceState(null, "", `?at=${at}`);
    flushSync(() => createRoot(document.getElementById("root")!).render(h(EventPaneRoot, null, h(Page))));
    // As the timeline does once it has landed.
    if (at) window.history.replaceState(null, "", window.location.pathname);
  },
  sync: (synced: boolean) => flushSync(() => pane?.set({ synced })),
  show: (id: string | null) => flushSync(() => show(id)),
  fail: () => flushSync(() => failAll()),
  asked: () => asked,
  said: () => document.querySelector("p")?.textContent,
};
