// The browser entry spine-long-figure.test.mjs bundles: a timeline row's
// drawing (SpineColumn) beside its word, in event-card.tsx's row markup, full
// width or beside a pane.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { SpineRowContext } from "@/components/shared/mobile-spine";
import { SpineColumn, type SpineTokenRow } from "@/components/shared/spine-column";

const root = createRoot(document.getElementById("root")!);
(window as unknown as { row: unknown }).row = (tokens: SpineTokenRow[], pane: boolean) =>
  flushSync(() =>
    root.render(
      h(
        "div",
        { id: "page" },
        h(
          "div",
          { className: `spine-row evt-row spine-seg relative${pane ? " pane-row" : ""}` },
          h(
            "div",
            { className: "spine-cell" },
            h(
              SpineRowContext.Provider,
              { value: { legsId: "row-legs", target: false, byOwner: true } },
              h(SpineColumn, { tokens, isLast: false, pill: { words: "Withdrew", tone: "owner" } }),
            ),
          ),
          pane && h("div", { className: "pane-row-title" }, h("span", { id: "word" }, "Withdrew")),
          h(
            "div",
            { className: "spine-content" },
            h("div", { className: "spine-t1" }, pane ? null : h("span", { id: "word" }, "Withdrew")),
          ),
        ),
      ),
    ),
  );
