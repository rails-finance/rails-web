// The browser entry page-shown.test.mjs bundles: what a page shown without its
// life keeps, and what Compound V2's flows say of a life nothing asked for.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { PageWaitingContext, useUnreadAtShow } from "@/components/shared/position-page/page-shown";
import { useCompoundV2Flows } from "@/hooks/useCompoundV2Flows";

interface Asked {
  waiting: boolean;
  life: string | null;
}
let set: (a: Asked) => void;
let release: () => void;
let shown = "";
const drawn: string[] = [];

function Life({ life }: { life: string | null }) {
  const got = useUnreadAtShow(life == null, "unread");
  release = got.release;
  shown = got.kept ?? life ?? "reading";
  drawn.push(shown);
  return null;
}
function Page({ first }: { first: Asked }) {
  const [a, setA] = useState(first);
  set = setA;
  return (
    <PageWaitingContext.Provider value={a.waiting}>
      <Life life={a.life} />
    </PageWaitingContext.Provider>
  );
}

let histories = 0;
const fetchAll = () => {
  histories++;
  return new Promise<never>(() => {});
};
let told = "";
let ask: () => void;
/** `placed`: an event page's, opened on the rows round its event. */
function V2({ placed }: { placed: boolean }) {
  const f = useCompoundV2Flows({
    wholeEvents: null,
    fetchAll,
    days: null,
    life: placed ? { from: 18_000, markets: [] } : null,
    open: false,
    tells: true,
    chain: null,
    todayPrices: undefined,
    fixedPrices: undefined,
    wallet: "0x0000000000000000000000000000000000000001",
    fixturePrices: { atBlock: {}, daily: {} },
  } as unknown as Parameters<typeof useCompoundV2Flows>[0]);
  ask = f.told.ask;
  told = `${f.told.read} ${f.told.asked ? "asked" : "not asked"} ${f.told.waited ? "waited" : "not waited"}`;
  return null;
}

const root = () => createRoot(document.getElementById("root")!);
(window as unknown as { t: unknown }).t = {
  mount: (first: Asked) => flushSync(() => root().render(<Page first={first} />)),
  move: (a: Asked) => flushSync(() => set(a)),
  release: () => flushSync(() => release()),
  flows: (placed: boolean) => flushSync(() => root().render(<V2 placed={placed} />)),
  ask: () => flushSync(() => ask()),
  state: () => ({ shown, drawn, told, histories }),
};
