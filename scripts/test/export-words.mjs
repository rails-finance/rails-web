// The lending families' *-export-words.render.mjs share this: an explanation as
// a card draws it, read as text, against the copy's sentences. Run through tsx.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
export const h = React.createElement;
const { InSentence } = await import("@/components/shared/in-sentence");
const { tidyLine } = await import("@/lib/shared/sentence-words");

const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'" };
/** The exact figure a small one keeps for a screen reader ("<0.000001") is not drawn. */
const SPOKEN = /<span class="sr-only" data-prov-hidden="">[^<]*<\/span>/g;
export const text = (html) =>
  tidyLine(
    html
      .replace(SPOKEN, "")
      .replace(/<[^>]+>/g, "")
      .replace(/&(amp|lt|gt|quot|#x27);/g, (_, k) => ENTITY[k]),
  );

/** What a drawn node says, on one line. */
export const drawnText = (el) => text(renderToStaticMarkup(h(InSentence, null, el)));

/** The bullets a pane draws, one string each: the teaser's, then the body's, as the card stacks them. */
export const drawnBullets = (body, teaser = null) =>
  [
    ...(teaser ? [drawnText(teaser)] : []),
    ...renderToStaticMarkup(h(InSentence, null, body))
      .split(/<span[^>]*>•<\/span>/)
      .slice(1)
      .map((s) => text(s.replace(/<h4[\s\S]*$/, ""))),
  ].filter(Boolean);

/** Whether a drawn card names all a copied title does; the card spaces its parts by layout. */
export const headSays = (card, title) => {
  const bare = (s) => s.replace(/\s/g, "");
  const drawn = bare(drawnText(card));
  return title.split(" · ").every((part) => drawn.includes(bare(part)));
};

/** The event with other data. */
export const as = (e, data) => ({ ...e, context: { ...e.context, data: { ...e.context.data, ...data } } });

/** What the test reads of the rows ({ id, kind, page, words }). */
export const report = (rows, more = {}) =>
  process.stdout.write(
    JSON.stringify({
      count: rows.length,
      kinds: [...new Set(rows.map((r) => r.kind))],
      empty: rows.filter((r) => r.page.length === 0).map((r) => r.id),
      differ: rows.filter((r) => JSON.stringify(r.page) !== JSON.stringify(r.words)).slice(0, 3),
      ...more,
    }),
  );
