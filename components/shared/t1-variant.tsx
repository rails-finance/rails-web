"use client";

import { useLayoutEffect } from "react";

// DESIGN-ROUND COMPARISON SWITCH (ui-jobs 1061): `?t1=lines` draws the
// timeline rows' T1 plainly with hairline dividers between events in place
// of the speech bubble, so Miles can flip between the two on one page.
// Remove this file, its mount in chain-truth-timeline.tsx and the
// `html[data-t1-variant="lines"]` rules in app/globals.css once he picks.
export const T1_VARIANT_PARAM = "t1";

const MARK = `(function(){var r=document.documentElement;if(new URLSearchParams(location.search).get("${T1_VARIANT_PARAM}")==="lines"){r.dataset.t1Variant="lines"}else{delete r.dataset.t1Variant}})();`;

/** Marks the document with the variant the URL asks for: the inline script
 *  before the timeline's first paint (as ThemeScript does), the effect on a
 *  client navigation. */
export function T1VariantSwitch() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (new URLSearchParams(window.location.search).get(T1_VARIANT_PARAM) === "lines") root.dataset.t1Variant = "lines";
    else delete root.dataset.t1Variant;
  });
  return <script dangerouslySetInnerHTML={{ __html: MARK }} suppressHydrationWarning />;
}
