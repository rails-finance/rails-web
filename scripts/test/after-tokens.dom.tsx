// The browser entry after-tokens-late.test.mjs bundles: Morpho's read after an
// event chosen before the page's flows, and so the chart's unit, are in.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useMorphoReadAfter } from "@/components/protocol/morpho/read-after";
import type { AfterRead } from "@/lib/shared/after-event";
import type { FlowUnit } from "@/lib/shared/flows-timeline";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import sample from "../fixtures/morpho-position-page/sample.json";

// The withdrawal that empties the position: it needs no price.
const event = (sample.timeline.events as unknown as BaseActivityEvent[]).findLast((e) => e.blockNumber === 25122785)!;
let read: AfterRead | null = null;
let arrive: (u: FlowUnit) => void;

function Page() {
  const [unit, setUnit] = useState<FlowUnit>();
  arrive = setUnit;
  read = useMorphoReadAfter(unit).useRead(event);
  return null;
}

(window as unknown as { t: unknown }).t = {
  mount: () => flushSync(() => createRoot(document.body.appendChild(document.createElement("div"))).render(<Page />)),
  arrive: () => flushSync(() => arrive({ symbol: "USDC", scale: 2 })),
  status: () => read?.status ?? null,
};
