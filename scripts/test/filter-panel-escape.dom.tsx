// The browser entry filter-panel-escape.test.mjs bundles: a listing's filter
// panel with one filter long enough to have a search box, on the page or in a
// layer over it that Escape closes, beside a field with an Escape of its own.
import { createElement as h, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { FilterSheet } from "@/components/shared/filter-bar/filter-sheet";
import type { FilterDimension } from "@/components/shared/filter-bar/types";
import { otherLayerOpen } from "@/components/shared/use-escape-close";

interface F {
  asset: string[];
  owner: string[];
}
const dim = (id: keyof F, label: string, n: number): FilterDimension<F> => ({
  id,
  label,
  cardinality: "multi",
  options: Array.from({ length: n }, (_, i) => ({ value: `${id}-${i}`, label: `${label} ${i}` })),
  get: (f) => f[id],
  set: (f, values) => ({ ...f, [id]: values }),
});
const DIMENSIONS = [dim("asset", "Asset", 20), dim("owner", "Owner", 4)];

const w = window as unknown as { applied: F[]; mount: (inLayer: boolean) => void };
w.applied = [];

function Page({ inLayer }: { inLayer: boolean }) {
  const layer = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(true);
  const [typed, setTyped] = useState("typed");
  // As the pane filling the window does (pane-full.tsx).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!inLayer || e.key !== "Escape" || e.defaultPrevented || otherLayerOpen(layer.current!)) return;
      setShown(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [inLayer]);
  const [filters, set] = useState<F>({ asset: [], owner: [] });
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  if (!shown) return h("p", null, "The layer is closed.");
  return h(
    "div",
    { ref: layer, ...(inLayer ? { role: "dialog", "aria-modal": true } : {}) },
    h("input", {
      "aria-label": "Elsewhere",
      value: typed,
      onChange: (e) => setTyped(e.target.value),
      onKeyDown: (e) => e.key === "Escape" && (e.preventDefault(), setTyped("")),
    }),
    h(FilterSheet<F>, {
      dimensions: DIMENSIONS,
      filters,
      onChange: (f) => {
        w.applied.push(f);
        set(f);
      },
      slot,
    }),
    h("div", { ref: setSlot }),
  );
}
w.mount = (inLayer) => createRoot(document.getElementById("root")!).render(h(Page, { inLayer }));
