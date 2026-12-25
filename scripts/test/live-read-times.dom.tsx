// The browser entry live-read-times.test.mjs bundles: an Aave family page's
// notes over a live read, and a position card's stamp over one.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { PositionReadProvider, PositionReadStamp, useReportPositionRead } from "@/components/shared/position-read";
import { useAaveFamilyNotes } from "@/hooks/useAaveFamilyNotes";
import type { PositionRead } from "@/lib/shared/position-read";

const NO_EVENTS: never[] = [];
const history = { got: null, read: "idle", ask() {}, retry() {} };
const read = {
  events: NO_EVENTS,
  cutoffBlock: null,
  partial: false,
  seedEvents: NO_EVENTS,
  seedStart: 0,
  told: null,
  later: null,
  history,
};
const noteOptions = {};

function Notes({ chain }: { chain: unknown }) {
  useAaveFamilyNotes({
    read,
    earlier: null,
    chainId: 1,
    route: "/api/spark/reserve-rates",
    noteOptions,
    chain,
    chainSettled: true,
    open: true,
    fixture: false,
  } as never);
  return null;
}

function Live({ read }: { read: PositionRead }) {
  useReportPositionRead(read);
  return h(PositionReadStamp);
}

let root: ReturnType<typeof createRoot> | null = null;
const draw = (el: Parameters<ReturnType<typeof createRoot>["render"]>[0]) => {
  root ??= createRoot(document.getElementById("root")!);
  flushSync(() => root!.render(el));
};
(window as unknown as { t: unknown }).t = {
  notes: (chain: unknown) => draw(h(Notes, { chain })),
  stamp: (served: PositionRead, live: PositionRead) =>
    draw(h(PositionReadProvider, { read: served, children: h(Live, { read: live }) })),
};
