// The browser entry not-found-title.test.mjs bundles: a page's title, drawn by
// React as Next draws it, beside the 404 bodies.
import { createElement as h } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { RouteNotFound } from "@/components/shared/route-not-found";
import { PageNotFound } from "@/components/site/page-not-found";

type Body = "missing" | "unread" | "general" | null;

const router = { push() {}, replace() {}, back() {}, forward() {}, refresh() {}, prefetch() {} };
const route = (unread: boolean) =>
  h(RouteNotFound, {
    session: "aave-v3",
    heading: "A heading",
    backHref: "/",
    backLabel: "Back",
    unread,
    children: "",
  });
const root = createRoot(document.getElementById("root")!);

(window as unknown as { t: unknown }).t = {
  /** The page at `path`, with `title` in its head (null: not there yet) and `body` under it. */
  draw: (path: string, title: string | null, body: Body) => {
    if (window.location.pathname !== path) window.history.pushState(null, "", path);
    flushSync(() =>
      root.render(
        h(
          AppRouterContext.Provider,
          { value: router as unknown as AppRouterInstance },
          title != null && h("title", null, title),
          body === "general" ? h(PageNotFound) : body && route(body === "unread"),
        ),
      ),
    );
  },
  heading: () => document.querySelector("h1")?.textContent ?? null,
};
