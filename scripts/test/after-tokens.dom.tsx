// The browser entry after-tokens-late.test.mjs bundles: Morpho's, Fluid's, Alchemix's,
// Lido Lend's, f(x)'s and LlamaLend's read after an event chosen before the page's flows, and so the chart's unit, are in.
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useAlchemixReadAfter } from "@/components/protocol/alchemix/read-after";
import { useFluidReadAfter } from "@/components/protocol/fluid/read-after";
import { useFxReadAfter } from "@/components/protocol/fx/read-after";
import { useLidoLendReadAfter } from "@/components/protocol/lido-lend/read-after";
import { useLlamalendReadAfter } from "@/components/protocol/llamalend/read-after";
import { useMorphoReadAfter } from "@/components/protocol/morpho/read-after";
import { lidoLendPageParts } from "@/lib/lido-lend/rows";
import { buildFxTimeline } from "@/lib/sources/api/fx-timeline";
import type { AfterRead } from "@/lib/shared/after-event";
import type { FlowUnit } from "@/lib/shared/flows-timeline";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import alchemix from "../fixtures/alchemix-position-page/sample.json";
import fluid from "../fixtures/fluid-position-page/sample.json";
import fx from "../fixtures/fx-position-page/sample.json";
import lido from "../fixtures/lido-lend-position-page/closed.json";
import llamalend from "../fixtures/llamalend-position-page/sample.json";
import sample from "../fixtures/morpho-position-page/sample.json";

// The withdrawal that empties the position: it needs no price.
const event = (sample.timeline.events as unknown as BaseActivityEvent[]).findLast((e) => e.blockNumber === 25122785)!;
const nft = (fluid.events as unknown as BaseActivityEvent[]).at(-1)!;
let read: AfterRead | null = null;
let fluidRead: AfterRead | null = null;
let alchemixRead: AfterRead | null = null;
const opened = (alchemix.timeline.events as unknown as BaseActivityEvent[]).findLast(
  (e) => e.actionType === "deposit",
)!;
const LIDO_ROWS: [] = [];
let lidoRead: AfterRead | null = null;
// The liquidation that emptied the position: it needs no price.
const liquidated = lidoLendPageParts(
  lido.positionId.split("-")[1],
  lido.positions as never,
  lido.timeline as never,
).timeline!.events.find((e) => e.actionType === "liquidation")!;
// A repayment, whose row holds its balances and its price.
const fxEvents = buildFxTimeline(fx.timeline as never).events;
const repaid = fxEvents.find((e) => e.blockNumber === 23846336)!;
let fxRead: AfterRead | null = null;
// Without its owner's address there is no read to make: the miss.
const loanEvents = llamalend.timeline.events as unknown as BaseActivityEvent[];
let llamalendRead: AfterRead | null = null;
const AROUND = {
  decimals: 6,
  before: new Map(),
  txsAt: new Map(),
  mytSymbol: "mixUSDC",
  coords: { chainId: 1, lineKey: "eth-alusd", tokenId: "1" } as const,
};
let arrive: (u: FlowUnit) => void;

function Page() {
  const [unit, setUnit] = useState<FlowUnit>();
  arrive = setUnit;
  read = useMorphoReadAfter(unit).useRead(event);
  fluidRead = useFluidReadAfter(unit, unit && true).useRead(nft);
  const around = useMemo(() => (unit ? { ...AROUND, unit } : null), [unit]);
  alchemixRead = useAlchemixReadAfter(around).useRead(opened);
  lidoRead = useLidoLendReadAfter(unit, LIDO_ROWS).useRead(liquidated);
  fxRead = useFxReadAfter(unit, null, fxEvents).useRead(repaid);
  llamalendRead = useLlamalendReadAfter(unit, "", loanEvents).useRead(loanEvents[0]);
  return null;
}

(window as unknown as { t: unknown }).t = {
  mount: () => flushSync(() => createRoot(document.body.appendChild(document.createElement("div"))).render(<Page />)),
  arrive: () => flushSync(() => arrive({ symbol: "USDC", scale: 2 })),
  status: () => [read, fluidRead, alchemixRead, lidoRead, fxRead, llamalendRead].map((r) => r?.status ?? null),
};
