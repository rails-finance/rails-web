// The browser entry position-tail.test.mjs bundles: a page that states what
// usePositionTail holds, each read answered by hand from the test.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { usePositionTail } from "@/hooks/usePositionTail";

interface Asked {
  position: string | null;
  events?: string[] | null;
  positionsFailed?: boolean;
  grouped?: boolean;
}
type Answer = { ok?: unknown; fail?: boolean };

const reads: { name: string; settle: (a: Answer) => void }[] = [];
const seen: string[] = [];
let last = "";
let set: (a: Asked) => void;
let retry: () => void;

const read = (name: string) => () =>
  new Promise<never>((resolve, reject) => {
    reads.push({ name, settle: (a) => (a.fail ? reject(new Error(name)) : resolve(a.ok as never)) });
  });

function Page({ first }: { first: Asked }) {
  const [asked, setAsked] = useState(first);
  const [row, setRow] = useState("-");
  set = setAsked;
  const { events, cutoffBlock, groupedTail, loading, positionsLeg, settled, tailFailed, retryTail } = usePositionTail<
    string,
    never
  >({
    name: "test",
    position: asked.position,
    seeded: {
      events: (asked.events ?? null) as never,
      cutoffBlock: null,
      positionsFailed: asked.positionsFailed ?? false,
    },
    positions: read(`row ${asked.position}`),
    onPositions: setRow,
    flat: read(`events ${asked.position}`),
    grouped: asked.grouped ? read(`rows ${asked.position}`) : null,
  });
  retry = retryTail;
  const line = [
    `row ${row}`,
    `events ${events.join("") || "-"}`,
    cutoffBlock != null && `from ${cutoffBlock}`,
    groupedTail && "grouped",
    loading && "loading",
    positionsLeg !== "ready" && `card ${positionsLeg}`,
    !settled && "unsettled",
    tailFailed && "failed",
  ]
    .filter(Boolean)
    .join(", ");
  if (last !== line) seen.push((last = line));
  return null;
}

(window as unknown as { t: unknown }).t = {
  mount: (first: Asked) => flushSync(() => createRoot(document.getElementById("root")!).render(<Page first={first} />)),
  ask: (a: Asked) => flushSync(() => set(a)),
  retry: () => flushSync(() => retry()),
  answer: (name: string, a: Answer) => {
    const i = reads.findIndex((r) => r.name === name);
    if (i < 0) throw new Error(`no read of ${name}`);
    reads.splice(i, 1)[0].settle(a);
  },
  /** The reads out, and every state the page has shown since last asked. */
  state: () => ({ out: reads.map((r) => r.name), seen: seen.splice(0) }),
};
