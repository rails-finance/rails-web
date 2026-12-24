// The browser entry event-steps.test.mjs bundles: the scrubber's two steps over
// a cursor of five stops, saying what each press did.
import { useState } from "react";
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { EventSteps } from "@/components/shared/event-steps";

const LAST = 4;
const did: string[] = [];
(window as unknown as { did: string[] }).did = did;

function Page() {
  const [at, setAt] = useState(2);
  const go = (what: string, i: number) => () => {
    did.push(what);
    setAt(i);
  };
  const far = location.hash === "#far";
  return h(EventSteps, {
    back: {
      name: "Previous event",
      end: "the opening",
      more: at > 0 && !far,
      moreEnd: at > 0,
      step: go("back", at - 1),
      toEnd: go("start", 0),
    },
    on: { name: "Next event", end: "today", more: at < LAST, step: go("on", at + 1), toEnd: go("end", LAST) },
  });
}
createRoot(document.getElementById("root")!).render(h(Page));
