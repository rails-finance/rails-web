// The browser entry fx-export.test.mjs bundles: an f(x) position's page over a
// recorded answer, its reads answered from the same recording, and what its
// two copies put on the clipboard.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import FxPositionView from "@/app/(app)/ethereum/fx/[position]/position-view";
import { PositionCardStripProvider } from "@/components/shared/position-card-strip";
import { Term } from "@/components/shared/term";
import type { FxStateAt } from "@/lib/fx/use-event-state";
import { notesMarkdown } from "@/lib/shared/export-sentences";
import { overviewNotes } from "@/lib/shared/overview-markdown";
import { sentenceWords } from "@/lib/shared/sentence-words";
import { TERM_NOTES, type TermKey } from "@/lib/shared/term-notes";
import { buildFxTimeline, type RawFxTimelineResponse } from "@/lib/sources/api/fx-timeline";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const asked: string[] = [];
const copied: string[] = [];
Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => void copied.push(t) } });

interface Recorded {
  slug: string;
  resp: RawFxTimelineResponse;
  reads: Record<string, FxStateAt>;
  terms: unknown;
}

(window as unknown as { probe: unknown }).probe = {
  asked,
  copied,
  mount({ slug, resp, reads, terms }: Recorded) {
    window.fetch = async (input) => {
      const url = String(input);
      asked.push(url);
      const [path, q] = url.split("?");
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
      if (path === "/api/chain/fx/terms" && terms) return json(terms);
      if (path === "/api/chain/fx/event-state") {
        const want = new URLSearchParams(q).get("blocks")!.split(",").map(Number);
        const got = Object.fromEntries(
          want.flatMap((b) => [b - 1, b]).flatMap((b) => (reads[b] ? [[b, reads[b]]] : [])),
        );
        return json({ reads: got });
      }
      return new Response("", { status: 404 });
    };
    const { position, events } = buildFxTimeline(resp);
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        h(
          AppRouterContext.Provider,
          { value: router as never },
          h(
            PathnameContext.Provider,
            { value: `/ethereum/fx/${slug}` },
            h(
              SearchParamsContext.Provider,
              { value: new URLSearchParams() as never },
              h(
                PathParamsContext.Provider,
                { value: { position: slug } },
                h(
                  PositionCardStripProvider,
                  null,
                  h(FxPositionView, {
                    slug,
                    initialPosition: position,
                    initialEvents: events,
                    initialCutoffBlock: null,
                    initialOpening: null,
                  }),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  },
  /** Each note of the page's list, marked on a page and in a sentence, and what the export makes of it. */
  notes() {
    const at = document.createElement("div");
    document.body.append(at);
    return (Object.keys(TERM_NOTES) as TermKey[]).map((note) => {
      const marked = h("p", null, "It says ", h(Term, { note, children: "a marked word" }), ".");
      flushSync(() => createRoot(at.appendChild(document.createElement("div"))).render(marked));
      const drawn = overviewNotes(at.lastElementChild);
      const met = new Set<string>();
      const said = sentenceWords(marked, met);
      return {
        note: TERM_NOTES[note],
        key: note,
        drawn,
        met: [...met],
        said,
        md: notesMarkdown(met, TERM_NOTES).join("\n"),
      };
    });
  },
};
