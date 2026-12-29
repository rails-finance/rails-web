// The browser entry filter-panel-escape.test.mjs bundles: a listing's filter
// panel with one filter long enough to have a search box.
import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { FilterSheet } from "@/components/shared/filter-bar/filter-sheet";
import type { FilterDimension } from "@/components/shared/filter-bar/types";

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

const w = window as unknown as { applied: F[] };
w.applied = [];

function Page() {
  const [filters, set] = useState<F>({ asset: [], owner: [] });
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return h(
    "div",
    null,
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
createRoot(document.getElementById("root")!).render(h(Page));
