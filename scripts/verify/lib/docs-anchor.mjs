// A docs link's #anchor against the page it points at (ui-jobs 1023): a page
// can answer 200 after the section a link names has been renamed, so a
// verifier that checks the status also checks the fragment is an element id
// in the served HTML.

/** The decoded fragment of `url`, or null when it carries none. */
export function urlAnchor(url) {
  const hash = new URL(url).hash.slice(1);
  if (hash === "") return null;
  try {
    return decodeURIComponent(hash);
  } catch {
    return hash;
  }
}

/** Every `id="…"` and `id='…'` value in `html`. */
export function htmlIds(html) {
  const ids = new Set();
  for (const m of html.matchAll(/\sid\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) ids.add(m[1] ?? m[2]);
  return ids;
}

/** Whether `html` holds the element `url`'s fragment names; a URL with no
 *  fragment passes. */
export function anchorPresent(url, html) {
  const anchor = urlAnchor(url);
  return anchor === null || htmlIds(html).has(anchor);
}
