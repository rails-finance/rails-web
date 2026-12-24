// The browser entry state-read-missing.test.mjs bundles: the hook that reads
// the account at an event, over a page's flows that hold nothing yet.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { useCompoundV2Stretches, useNumberedEvents } from "@/hooks/useCompoundV2Stretches";
import type { useCompoundV2Flows } from "@/hooks/useCompoundV2Flows";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

const asked = { history: 0, daily: 0 };
const flows = {
  basis: { opts: null, settled: false, borrower: false, askDaily: () => void asked.daily++ },
  askHistory: () => void asked.history++,
  focus: { store: {}, model: null, events: [] },
} as unknown as ReturnType<typeof useCompoundV2Flows>;
const event = { id: "e1" } as BaseActivityEvent;

function Page() {
  const { held } = useNumberedEvents(null);
  const at = useCompoundV2Stretches({ wallet: "0x1", on: true, readsPrices: false, held, flows });
  return h(
    "button",
    { onClick: () => at?.read(event) },
    // Null: the cards read the history's replay.
    at ? String(at.at("e1")) : "history",
  );
}

createRoot(document.getElementById("root")!).render(h(Page));
(window as unknown as { asked: typeof asked }).asked = asked;
