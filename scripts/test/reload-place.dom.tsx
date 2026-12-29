// The browser entry reload-place.test.mjs bundles: a page held back by
// `usePageWait`, drawn from the server's HTML or on its own, whose foot goes in
// after its first drawing in the browser.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { renderToString } from "react-dom/server.browser";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { EventPaneRoot } from "@/components/shared/event-pane";
import { usePageWait } from "@/components/shared/position-page/position-wait";

function Page() {
  const page = useRef<HTMLDivElement>(null);
  const { waiting } = usePageWait(page, { still: false, bare: true });
  const [foot, setFoot] = useState(false);
  useLayoutEffect(() => document.getElementById("served")?.remove(), []);
  // Long enough for a frame of the short page: the browser moves the scroll up.
  useEffect(() => {
    const t = setTimeout(() => setFoot(true), 100);
    return () => clearTimeout(t);
  }, []);
  return (
    <div ref={page} data-waiting={waiting || undefined}>
      <div style={{ height: 2000 }} />
      {foot ? <div style={{ height: 300 }} /> : <i data-first-view-pending="" />}
    </div>
  );
}
const tree = (
  <PathnameContext.Provider value="/ethereum/x/1">
    <SearchParamsContext.Provider value={new URLSearchParams() as never}>
      <PathParamsContext.Provider value={{}}>
        <EventPaneRoot>
          <Page />
        </EventPaneRoot>
      </PathParamsContext.Provider>
    </SearchParamsContext.Provider>
  </PathnameContext.Provider>
);

const root = document.getElementById("root")!;
const served = document.createElement("div");
served.id = "served";
served.style.height = "300px";
(window as unknown as { probe: unknown }).probe = {
  /** The server's page, the foot in it. */
  serve() {
    root.innerHTML = renderToString(tree);
    root.after(served);
  },
  takeOver: () => void hydrateRoot(root, tree),
  /** The same page reached by a link, over one as tall. */
  draw() {
    root.after(served);
    flushSync(() => createRoot(root).render(tree));
  },
};
