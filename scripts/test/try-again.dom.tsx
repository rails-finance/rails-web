// The browser entry try-again.test.mjs bundles: a failed read in a section, and
// the one line that takes its place once it is asked for again.
import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { TryAgain } from "@/components/shared/try-again";

function Part() {
  const [failed, setFailed] = useState(true);
  return h(
    "section",
    { id: "part" },
    failed ? h(TryAgain, { ask: () => setFailed(false), children: "It was not read." }) : "Reading it…",
  );
}
const said: string[] = [];
(window as unknown as { said: string[] }).said = said;
new MutationObserver((list) => {
  for (const m of list)
    if ((m.target as HTMLElement).getAttribute?.("role") === "status") said.push(m.target.textContent ?? "");
}).observe(document.body, { subtree: true, childList: true });
createRoot(document.getElementById("root")!).render(h(Part));
