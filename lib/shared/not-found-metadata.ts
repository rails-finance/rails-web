// The title and description of a missing page. Every not-found.tsx exports
// `notFoundMetadata`: Next writes the HTML head of a 404 from the deepest one
// and leaves the page's metadata out, so a file without it answers with the
// home page's title (scripts/test/not-found-metadata.test.mjs lists them).
// The tab is NotFoundTitle's (components/shared/not-found-title.tsx).

import type { Metadata } from "next";

export const NOT_FOUND_TITLE = "Rails | Page not found";
export const NOT_FOUND_WORDS = "There is no page at this address.";

export const notFoundMetadata: Metadata = {
  title: { absolute: NOT_FOUND_TITLE },
  description: NOT_FOUND_WORDS,
  openGraph: { type: "website", siteName: "Rails", title: NOT_FOUND_TITLE, description: NOT_FOUND_WORDS },
  twitter: { card: "summary", title: NOT_FOUND_TITLE, description: NOT_FOUND_WORDS },
};
