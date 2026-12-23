// The browser entry opening-balance.test.mjs bundles: a page that states the
// window useOpeningBalance answers.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useOpeningBalance } from "@/hooks/useOpeningBalance";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";

interface Asked {
  cutoffBlock: number | null;
  initial: TimelineOpeningBalance | null;
  path: string | null;
  params?: Record<string, string>;
}

let set: (a: Asked) => void;
const seen: string[] = [];

function Page({ first }: { first: Asked }) {
  const [asked, setAsked] = useState(first);
  set = setAsked;
  const { opening, window } = useOpeningBalance(asked);
  const line = `${window.state}/${window.cutoffBlock}/${opening ? (opening as unknown as { n: number }).n : "-"}`;
  if (seen.at(-1) !== line) seen.push(line);
  return null;
}

(window as unknown as { t: unknown }).t = {
  mount: (first: Asked) => flushSync(() => createRoot(document.getElementById("root")!).render(<Page first={first} />)),
  ask: (a: Asked) => flushSync(() => set(a)),
  seen: () => seen,
};
