// The browser entry event-view-history.test.mjs bundles: the event view, open
// or shut, on the page or off it.
import { createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { EventView } from "@/components/shared/event-view";

let root: Root | null = null;
let open = false;
const draw = () => {
  root ??= createRoot(document.getElementById("root")!);
  root.render(
    h(
      EventView,
      {
        open,
        onOpen: () => t.set(true),
        onClose: () => t.set(false),
        onStep: () => {},
        can: { back: false, on: false },
        event: "1",
        label: "Event",
        title: "Borrowed",
        steps: null,
        data: { "data-event-pane": "figures", "data-event-view": open ? "open" : "shut" },
      } as unknown as Parameters<typeof EventView>[0],
      { fixed: null, figures: null } as never,
    ),
  );
};
const t = {
  set: (to: boolean) => {
    open = to;
    draw();
  },
  /** Off the page in one update, as when the window grows past the split. */
  remove: () => root!.render(null),
};
(window as unknown as { t: typeof t }).t = t;
