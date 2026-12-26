// The browser entry event-reads.test.mjs bundles: a list beside a pane, each
// row's body mounted as the event card mounts it, with the families' reads.
import { createElement as h, useCallback, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import {
  EventPaneRoot,
  paneShowsBody,
  useEventPane,
  useEventPaneState,
  type EventPane,
} from "@/components/shared/event-pane";
import { usePaneScroll, useRowsAhead, type RowAnchor } from "@/components/shared/pane-scroll";
import { CompoundRateNote } from "@/components/protocol/compound/compound-rate-note";
import { useAaveV3PositionState } from "@/hooks/useAaveV3PositionState";
import { SheetTopline } from "@/components/shared/event-sheet-topline";
import { GroupSheetCollector, mergeGroupPrice } from "@/components/shared/group-sheet";
import { AaveV4EventCard } from "@/components/protocol/aave-v4/aave-v4-event-card";
import type { AaveV4Event } from "@/lib/aave-v4/event-prose";
import type { EventSheet } from "@/components/shared/event-sheet";
import HUBS from "../fixtures/aave-v4-position-page/two-hubs.json";
import { aaveV4Sheet } from "@/components/protocol/aave-v4/aave-v4-event-sheet";
import type { AaveV4Context } from "@/lib/shared/types/protocols/aave-v4";
import { useCardActive } from "@/hooks/useCardActive";
import { useMorphoAtBlock } from "@/hooks/useMorphoAtBlock";
import { useHealthFactorAround } from "@/lib/aave-v4/use-health-factor-around";
import { useLidoLendAtBlock } from "@/lib/lido-lend/use-at-block";

type Family = "aave-v4" | "morpho" | "lido-lend" | "compound" | "aave-v3";
const DAY = 86_400;
const NEWEST = 1_700_000_000;
const ALL = Array.from({ length: 12 }, (_, i) => `e${i}`);
const blockOf = (id: string) => 1000 - Number(id.slice(1));
const find = (id: string) => document.querySelector<HTMLElement>(`[data-event-id="${id}"]`);
const anchor = (id: string): RowAnchor => {
  const ts = NEWEST - Number(id.slice(1)) * 5 * DAY;
  return {
    top: ts,
    bottom: ts,
    ids: [id],
    place: { lo: 0, hi: 0, from: ts, to: ts, tx: id } as unknown as RowAnchor["place"],
    find: () => find(id),
  };
};

const State = ({ id, state }: { id: string; state: string }) => h("i", { "data-read": id }, state);
/** The figures and the explanation each ask, as a card's two halves do. */
const BODIES: Record<Exclude<Family, "aave-v4" | "aave-v3">, (p: { id: string }) => React.ReactNode> = {
  morpho: ({ id }) => {
    useMorphoAtBlock("m", blockOf(id), 1);
    return h(State, { id, state: useMorphoAtBlock("m", blockOf(id), 1).status });
  },
  "lido-lend": ({ id }) => h(State, { id, state: useLidoLendAtBlock("m", blockOf(id)).status }),
  compound: ({ id }) =>
    h(CompoundRateNote, { marketKey: "usdc", prevBlock: 10, block: blockOf(id), hasAverage: false }),
};

/** A card that reads from its row, whether or not its body is drawn. */
function RowRead({ id, family }: { id: string; family: Family }) {
  const { active, onOpen } = useCardActive(`x:${id}`);
  const shown = useEventPaneState((s) => s.card === `x:${id}` && paneShowsBody(s));
  useEffect(() => {
    if (shown) onOpen();
  }, [shown, onOpen]);
  const hf = useHealthFactorAround(family === "aave-v4" && active, "0xs", "0xw", blockOf(id), "WETH");
  const v3 = useAaveV3PositionState({
    wallet: "0xw",
    market: family === "aave-v3" && active ? "core" : undefined,
    block: blockOf(id),
    txHash: `0x${id}`,
  });
  return h(State, { id, state: family === "aave-v4" ? hf.status : (v3?.status ?? "none") });
}

function Row({ id, family }: { id: string; family: Family }) {
  const pane = useEventPane();
  const shown = useEventPaneState((s) => s.card === `x:${id}` && paneShowsBody(s));
  const body =
    family === "aave-v4" || family === "aave-v3"
      ? h(RowRead, { id, family })
      : shown
        ? h(BODIES[family], { id })
        : null;
  return h(
    "div",
    { "data-event-id": id },
    h(
      "div",
      { className: "spine-row pane-row", "data-pane-card": `x:${id}` },
      h("button", { onClick: () => pane?.seekCard(`x:${id}`) }, id),
      body,
    ),
  );
}

/** One card's place for the events shown in turn, and all it drew. */
const drawn: string[] = [];
let turnTo: (id: string) => void = () => {};
function InTurn() {
  const [id, setId] = useState("e1");
  turnTo = setId;
  const state = useAaveV3PositionState({ wallet: "0xw", market: "core", block: blockOf(id), txHash: `0x${id}` });
  drawn.push(`${id} ${state?.status}`);
  return null;
}

let root: Root | null = null;
let pane: EventPane | null = null;
function List({ family }: { family: Family }) {
  const [drawn, setDrawn] = useState(ALL.length);
  pane = useEventPane();
  useRowsAhead(ALL.length, drawn, setDrawn);
  usePaneScroll({ rows: ALL, rowAnchor: anchor, drawn, draw: setDrawn });
  return h(
    "div",
    { "data-pane-list": "" },
    ALL.map((id) => h(Row, { key: id, id, family })),
  );
}

(window as unknown as { t: unknown }).t = {
  mount: (family: Family) => {
    root = createRoot(document.getElementById("root")!);
    flushSync(() =>
      root?.render(
        h(
          EventPaneRoot,
          null,
          h("div", { style: { height: 300 } }),
          h("div", { "data-pane-dock": "" }),
          h("div", { "data-pane-strip": "" }, h("input")),
          h("div", null, h("div", { "data-event-pane": "chart" }), h(List, { family })),
        ),
      ),
    );
    // Figures is in view, as once its tab is pressed.
    flushSync(() => pane?.set({ tab: "figures", eventSeen: true }));
  },
  /** An Aave V4 borrow's overview with its chain read under way. */
  overview: () => {
    const item = (symbol: string, amount: string, price: number) => ({
      symbol,
      amount,
      price: { usd: price, source: "iaave-oracle" },
    });
    const ctx = {
      eventType: "borrow",
      reserveSymbol: "USDC",
      allSupplies: [item("WETH", "2", 3000)],
      allDebts: [item("USDC", "1500", 1)],
    } as unknown as AaveV4Context;
    const sheet = aaveV4Sheet({ ctx, coord: { blockNumber: 1 } as never, label: "Borrow", hf: { status: "loading" } });
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(sheet ? h(SheetTopline, { sheet }) : "no sheet"),
    );
  },
  /** The overview of an account with these totals, five assets a side, in a
   *  box `width` wide. */
  wide: (width: number, totals: [string, string]) => {
    const icons = ["WETH", "WBTC", "USDC", "DAI", "UNI"];
    const sides = (["collateral", "debt"] as const).map((side, i) => ({
      side,
      icons,
      rows: [],
      total: { text: totals[i] },
    }));
    const root = document.getElementById("root")!;
    root.style.width = `${width}px`;
    const sheet = { sides, panels: [] } as unknown as EventSheet;
    flushSync(() => createRoot(root).render(h(SheetTopline, { sheet })));
  },
  /** The sheet of a group of `n` Aave V4 supplies, as its card draws it. */
  group: (n: number) => {
    const one = (HUBS.timeline.events as unknown as AaveV4Event[]).find((e) => e.context.data.eventType === "supply")!;
    const events = Array.from({ length: n }, (_, i) => ({ ...one, id: `g${i}`, blockNumber: 1000 + i }));
    function Group() {
      const [sheet, setSheet] = useState<EventSheet | null>(null);
      return h(
        "div",
        null,
        h(GroupSheetCollector, {
          count: n,
          label: "Supplies",
          members: events.map((event, i) => h(AaveV4EventCard, { key: event.id, event, eventNumber: i + 1 })),
          onSheet: useCallback((m: { sheet: EventSheet } | null | undefined) => setSheet(m?.sheet ?? null), []),
        }),
        sheet && h(SheetTopline, { sheet }),
      );
    }
    flushSync(() => createRoot(document.getElementById("root")!).render(h(Group)));
  },
  /** A group's profit or loss from its members' `[usd, block]`. */
  groupPl: (members: [number, number][]) =>
    mergeGroupPrice(
      members.map(([usd, block]) => ({
        price: {
          prices: [],
          outcome: {
            pl: { usd, word: "P/L", value: String(usd), info: { kind: "derived", summary: "", source: { block } } },
          },
        },
      })) as unknown as Parameters<typeof mergeGroupPrice>[0],
    )?.outcome?.pl ?? null,
  inTurn: () => createRoot(document.getElementById("root")!).render(h(InTurn)),
  turnTo: (id: string) => turnTo(id),
  drawn: () => drawn,
  press: (id: string) => find(id)?.querySelector("button")?.click(),
  card: () => pane?.get().card ?? null,
  /** The row the pane draws, set without a scroll. */
  show: (id: string | null) => flushSync(() => pane?.set({ card: id == null ? null : `x:${id}` })),
  seen: (eventSeen: boolean) => flushSync(() => pane?.set({ eventSeen })),
  read: (id: string) => document.querySelector(`[data-read="${id}"]`)?.textContent ?? null,
};
