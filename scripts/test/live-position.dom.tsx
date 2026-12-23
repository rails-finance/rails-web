// The browser entry live-position.test.mjs bundles: a page that states what
// useLivePosition and usePriceLevels hold, each read answered by hand.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useLivePosition } from "@/hooks/useLivePosition";
import { useLevelsAsked, usePriceLevels } from "@/hooks/usePriceLevels";

interface Chain {
  hf: number;
  chainStale?: boolean;
}
interface Asked {
  position: string | null;
  fixture?: Chain | null;
}

const reads: Record<string, (a: Chain | "throws") => void> = {};
let set: (a: Asked) => void;
let shown = "";
let levels: ReturnType<typeof usePriceLevels>;

function Page({ first }: { first: Asked }) {
  const [asked, setAsked] = useState(first);
  set = setAsked;
  const { chain, settled } = useLivePosition<Chain>({
    position: asked.position,
    fixture: asked.fixture,
    read: () =>
      new Promise((ok, no) => {
        reads[asked.position!] = (a) => (a === "throws" ? no(new Error(a)) : ok(a));
      }),
  });
  shown = `${chain?.hf ?? "-"} ${settled ? "settled" : "waiting"}`;
  const asking = useLevelsAsked();
  levels = usePriceLevels(asking, settled, "Bands");
  return null;
}

(window as unknown as { t: unknown }).t = {
  mount: (first: Asked) => flushSync(() => createRoot(document.getElementById("root")!).render(<Page first={first} />)),
  move: (a: Asked) => flushSync(() => set(a)),
  answer: (position: string, a: Chain | "throws") => reads[position](a),
  ask: () => flushSync(() => levels.ask()),
  state: () => ({ shown, reads: Object.keys(reads), levels: `${levels.asked} ${levels.settled} ${levels.word}` }),
};
