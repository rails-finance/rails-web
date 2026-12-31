"use client";

// The browser tab of a missing page. The page renders in the browser with the
// title its address would have had ("Aave V3 · Core · Position nope"), so the
// 404 body names the tab. Reached by a link, that title can land after the body
// does: the tab is named again when it changes, for as long as the address is
// this one. The page's title goes back when the body does, as the address can
// come to hold a page.

import { useLayoutEffect } from "react";
import { NOT_FOUND_TITLE } from "@/lib/shared/not-found-metadata";

export function NotFoundTitle() {
  useLayoutEffect(() => {
    const at = window.location.pathname;
    let page: string | null = null;
    const name = () => {
      if (window.location.pathname !== at || document.title === NOT_FOUND_TITLE) return;
      page = document.title;
      document.title = NOT_FOUND_TITLE;
    };
    name();
    const titles = new MutationObserver(name);
    titles.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      titles.disconnect();
      if (page != null && document.title === NOT_FOUND_TITLE) document.title = page;
    };
  }, []);
  return null;
}
